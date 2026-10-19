import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
// env.ts reads the environment on import, so give it what it needs before anything pulls it in.
process.env.DATABASE_URL ??= 'postgresql://x:y@localhost:5432/z';
process.env.JWT_ACCESS_SECRET ??= 'x'.repeat(40);
const { buildDetails, buildInstallments, defaultSchedule, normalizeSchedule, quotationInputSchema, totalOf } = require('../src/modules/requirements/quotation') as typeof import('../src/modules/requirements/quotation');
const { DEFAULT_RULES, refundPercentFor, rulesSchema } = require('../src/modules/marketplace/marketplace-rules') as typeof import('../src/modules/marketplace/marketplace-rules');
const { razorpayProvider } = require('../src/modules/bookings/payments') as typeof import('../src/modules/bookings/payments');

const rules = DEFAULT_RULES;
const item = (name: string, quantity: number, unitPrice: number) => ({ name, quantity, unit: 'EACH' as const, unitPrice });
const input = (over: object = {}) => quotationInputSchema.parse({ items: [item('DJ set', 1, 20000), item('Extra hour', 2, 3000)], ...over });

describe('quotation totals', () => {
  it('adds up the items and takes the discount off', () => {
    const { amount, details } = buildDetails(input({ discount: 1000 }), rules);
    assert.equal(amount, 25000);
    assert.equal(details.subtotal, 26000);
    assert.equal(details.items[1]!.lineTotal, 6000);
    assert.equal(totalOf([{ quantity: 2, unitPrice: 50 }], 10), 90);
  });
  it('refuses a discount bigger than the items, and an empty total', () => {
    assert.throws(() => buildDetails(input({ discount: 99999 }), rules), /discount/);
    assert.throws(() => buildDetails(quotationInputSchema.parse({ items: [item('Free', 1, 0)] }), rules), /at least/);
  });
  it('rejects contact details hidden in any text field', () => {
    assert.equal(quotationInputSchema.safeParse({ items: [item('Call me on 9876543210', 1, 100)] }).success, false);
    assert.equal(quotationInputSchema.safeParse({ items: [item('DJ', 1, 100)], terms: 'pay me at raj@okaxis' }).success, false);
    assert.equal(quotationInputSchema.safeParse({ items: [item('DJ', 1, 100)], inclusions: ['visit www.mysite.in'] }).success, false);
  });
  it('limits items, quantity and validity', () => {
    assert.equal(quotationInputSchema.safeParse({ items: [] }).success, false);
    assert.equal(quotationInputSchema.safeParse({ items: Array.from({ length: 16 }, (_, i) => item(`Item ${i}`, 1, 1)) }).success, false);
    assert.equal(quotationInputSchema.safeParse({ items: [item('DJ', 0, 100)] }).success, false);
    const now = new Date();
    assert.throws(() => buildDetails(input({ validUntil: new Date(now.getTime() + 60_000) }), rules, now), /hour/);
    assert.throws(() => buildDetails(input({ validUntil: new Date(now.getTime() + 120 * 86_400_000) }), rules, now), /90 days/);
  });
});

describe('payment schedules', () => {
  const steps = (...s: [string, number, number?][]) => s.map(([label, percent, daysBeforeEvent]) => ({ label, percent, daysBeforeEvent }));
  it('falls back to the platform default (30% now, 70% a week before)', () => {
    assert.deepEqual(normalizeSchedule(null, rules), defaultSchedule(rules));
    assert.deepEqual(defaultSchedule(rules).map((s) => [s.percent, s.daysBeforeEvent]), [[30, null], [70, 7]]);
    assert.equal(defaultSchedule({ defaultAdvancePercent: 100, balanceDaysBeforeEvent: 7 }).length, 1);
  });
  it('accepts a vendor proposal that follows the rules', () => {
    const out = normalizeSchedule(steps(['Advance', 20], ['Second', 30, 20], ['Balance', 50, 7]), rules);
    assert.deepEqual(out.map((s) => s.daysBeforeEvent), [null, 20, 7]);
  });
  it('refuses proposals that break the rules, with a message the vendor can act on', () => {
    assert.throws(() => normalizeSchedule(steps(['A', 40], ['B', 50, 7]), rules), /100%/);
    assert.throws(() => normalizeSchedule(steps(['A', 5], ['B', 95, 7]), rules), /at least 10%/);
    assert.throws(() => normalizeSchedule(steps(['A', 20], ['B', 20, 7], ['C', 20, 14], ['D', 20, 20], ['E', 20, 30]), rules), /at most 4/);
    assert.throws(() => normalizeSchedule(steps(['A', 30], ['B', 30, 7], ['C', 40, 14]), rules), /closer to the event/);
    assert.throws(() => normalizeSchedule(steps(['A', 30], ['B', 70]), rules), /how many days/);
  });
  it('turns a schedule into amounts that add up exactly, with due dates from the event', () => {
    const event = new Date('2026-12-20T12:00:00Z'), first = new Date('2026-11-01T12:00:00Z');
    const rows = buildInstallments(10001, normalizeSchedule(steps(['Advance', 33], ['Second', 33, 14], ['Balance', 34, 3]), rules), event, first);
    assert.equal(rows.reduce((n, r) => n + r.amount, 0), 10001);
    assert.deepEqual(rows.map((r) => r.seq), [1, 2, 3]);
    assert.equal(rows[1]!.dueAt.toISOString(), '2026-12-06T12:00:00.000Z');
    assert.equal(rows[0]!.daysBeforeEvent, null);
  });
  it('folds a later payment that would already be due into the first one', () => {
    const event = new Date('2026-11-05T12:00:00Z'), first = new Date('2026-11-02T12:00:00Z'); // the balance (7 days before) is already past
    const rows = buildInstallments(20000, defaultSchedule(rules), event, first);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.amount, 20000);
    assert.equal(rows[0]!.label, 'Full payment');
  });
});

describe('marketplace rules', () => {
  const ok = (v: object) => rulesSchema.safeParse({ ...rules, ...v });
  it('accepts the defaults', () => assert.equal(ok({}).success, true));
  it('keeps the advance limits consistent', () => {
    assert.equal(ok({ minAdvancePercent: 50, defaultAdvancePercent: 30 }).success, false);
    assert.equal(ok({ maxInstallments: 7 }).success, false);
  });
  it('needs refund tiers that make sense', () => {
    assert.equal(ok({ refundTiers: [{ minDaysBefore: 14, percent: 100 }] }).success, false, 'a tier for 0 days is required');
    assert.equal(ok({ refundTiers: [{ minDaysBefore: 7, percent: 50 }, { minDaysBefore: 0, percent: 80 }] }).success, false, 'refunds cannot grow closer to the event');
    assert.equal(ok({ refundTiers: [{ minDaysBefore: 7, percent: 50 }, { minDaysBefore: 7, percent: 20 }, { minDaysBefore: 0, percent: 0 }] }).success, false, 'duplicate days');
  });
  it('looks up the refund for how many days are left', () => {
    assert.equal(refundPercentFor(rules, 30), 100);
    assert.equal(refundPercentFor(rules, 14), 100);
    assert.equal(refundPercentFor(rules, 13), 50);
    assert.equal(refundPercentFor(rules, 7), 50);
    assert.equal(refundPercentFor(rules, 6), 0);
    assert.equal(refundPercentFor(rules, 0), 0);
  });
});

describe('Razorpay provider', () => {
  const secret = 'test_secret_value', hook = 'hook_secret';
  const sign = (key: string, data: string) => crypto.createHmac('sha256', key).update(data).digest('hex');

  it('creates an order in paise with the booking in its notes', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ id: 'order_ABC' }), { status: 200 }); }) as unknown as typeof fetch;
    const p = razorpayProvider('rzp_test_key', secret, hook, fake);
    const order = await p.createOrder!({ bookingId: 'b1', installmentId: 'i1', amount: 7500, receipt: 'ek_i1' });
    assert.equal(order.orderId, 'order_ABC');
    assert.equal(order.amountPaise, 750000);
    assert.equal(order.publicKey, 'rzp_test_key');
    assert.equal(calls[0]!.url, 'https://api.razorpay.com/v1/orders');
    const body = JSON.parse(String(calls[0]!.init.body));
    assert.deepEqual([body.amount, body.currency, body.receipt, body.notes.bookingId], [750000, 'INR', 'ek_i1', 'b1']);
    assert.match(String((calls[0]!.init.headers as Record<string, string>).Authorization), /^Basic /);
    assert.equal(p.test, true, 'rzp_test_ keys are test mode');
    assert.equal(razorpayProvider('rzp_live_key', secret).test, false);
  });
  it('turns a gateway error into a message, not a crash', async () => {
    const fake = (async () => new Response(JSON.stringify({ error: { description: 'Amount too low' } }), { status: 400 })) as unknown as typeof fetch;
    await assert.rejects(razorpayProvider('rzp_test_key', secret, hook, fake).createOrder!({ bookingId: 'b', installmentId: 'i', amount: 1, receipt: 'r' }), /Amount too low/);
  });
  it('refunds in paise', async () => {
    let sent: { url: string; body: { amount: number } } | null = null;
    const fake = (async (url: string, init: RequestInit) => { sent = { url, body: JSON.parse(String(init.body)) }; return new Response(JSON.stringify({ id: 'rfnd_1' }), { status: 200 }); }) as unknown as typeof fetch;
    const r = await razorpayProvider('rzp_test_key', secret, hook, fake).refund({ providerRef: 'pay_XYZ', amount: 1500 });
    assert.equal(r.providerRef, 'rfnd_1');
    assert.equal(sent!.url, 'https://api.razorpay.com/v1/payments/pay_XYZ/refund');
    assert.equal(sent!.body.amount, 150000);
  });
  it('trusts a payment only when its signature is right', () => {
    const p = razorpayProvider('rzp_test_key', secret, hook);
    const good = sign(secret, 'order_1|pay_1');
    assert.equal(p.verifyPayment!({ orderId: 'order_1', paymentId: 'pay_1', signature: good }), true);
    assert.equal(p.verifyPayment!({ orderId: 'order_1', paymentId: 'pay_2', signature: good }), false, 'a different payment');
    assert.equal(p.verifyPayment!({ orderId: 'order_1', paymentId: 'pay_1', signature: 'nope' }), false);
    assert.equal(p.verifyPayment!({ orderId: 'order_1', paymentId: 'pay_1', signature: sign('wrong', 'order_1|pay_1') }), false);
  });
  it('trusts a webhook only when its signature matches the exact body', () => {
    const p = razorpayProvider('rzp_test_key', secret, hook);
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1' } } } });
    assert.equal(p.verifyWebhook!(body, sign(hook, body)), true);
    assert.equal(p.verifyWebhook!(body + ' ', sign(hook, body)), false, 'a changed body');
    assert.equal(razorpayProvider('rzp_test_key', secret).verifyWebhook!(body, sign(hook, body)), false, 'no webhook secret configured');
  });
});
