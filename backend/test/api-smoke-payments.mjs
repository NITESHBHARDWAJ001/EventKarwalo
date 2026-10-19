// API smoke test for phase-wise payments (advance, balance, milestones): what each state means, the order payments must be made in,
// tiered refunds, a dispute on a part-paid booking, overdue payments, and the money figures for the vendor and the platform.
// Needs the backend on :4000 (test payment provider) and the demo seed:  node test/api-smoke-payments.mjs
// Creates its own users and removes them; puts the marketplace rules and payment switch back afterwards.
import { createRequire } from 'node:module';
import { useRules } from './_rules.mjs';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const prisma = new PrismaClient();
const stamp = Date.now();
const names = ['cust', 'vend', 'other'];
const emails = names.map((n) => `pay-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const REAL = { kycRequired: false, bidVisibility: 'off', minAdvancePercent: 10, defaultAdvancePercent: 30, maxInstallments: 4, balanceDaysBeforeEvent: 7, refundTiers: [{ minDaysBefore: 14, percent: 100 }, { minDaysBefore: 7, percent: 50 }, { minDaysBefore: 0, percent: 0 }] };
const restoreRules = await useRules(sa, REAL);
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const settingsBefore = (await call('GET', '/platform/marketplace/settings', sa)).json;
const inDays = (d, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();
const DAY = 86_400_000;

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: true });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Pay@12345', name: `${names[i]} tester` })).json.accessToken;
  const dj = (await call('GET', '/vendors/categories', tok.cust)).json.categories.find((c) => c.slug === 'dj');
  const vendor = (await call('POST', '/vendors', tok.vend, { businessName: `Pay Test ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: '411045' })).json.vendor;
  await call('PATCH', `/platform/marketplace/vendors/${vendor.id}`, sa, { status: 'ACTIVE' });
  const vendorUserId = (await prisma.vendorProfile.findUnique({ where: { id: vendor.id } })).ownerId;
  const custUserId = (await prisma.user.findUnique({ where: { email: emails[0] } })).id;
  const convo = (await call('POST', '/conversations', tok.cust, { vendorSlug: vendor.slug, message: 'Hello, can you do our event?' })).json.id;

  /** An accepted offer worth 40,000 for an event `days` away; returns the booking id. */
  const deal = async (days, extra = {}) => {
    const o = await call('POST', '/bookings/offers', tok.vend, { conversationId: convo, title: `Job in ${days} days`, eventDate: inDays(days), items: [{ name: 'Full service', quantity: 1, unit: 'FIXED', unitPrice: 40000 }], ...extra });
    if (o.status !== 201) throw new Error('offer failed: ' + o.text.slice(0, 200));
    const id = o.json.booking.id;
    await call('POST', `/bookings/${id}/respond`, tok.cust, { accept: true });
    return id;
  };
  const view = async (id, who = 'cust') => (await call('GET', `/bookings/${id}`, tok[who])).json;
  const pay = (id, body) => call('POST', `/bookings/${id}/pay`, tok.cust, body);
  const row = (id) => prisma.booking.findUnique({ where: { id }, include: { installments: { orderBy: { seq: 'asc' } }, payments: true, payout: true } });

  // ---------------------------------------------------------------- advance, then balance
  const b1 = await deal(40);
  let v = (await view(b1)).booking;
  ok(v.status === 'AWAITING_PAYMENT' && v.installments.length === 2 && v.installments[0].amount === 12000 && v.installments[1].amount === 28000, 'an accepted 40,000 offer waits for a 12,000 advance and a 28,000 balance', JSON.stringify(v.installments.map((i) => i.amount)));
  ok(v.nextPayment.amount === 12000 && v.nextPayment.label === 'Advance' && v.paid === 0 && v.balance === 40000, 'the customer is shown the next payment, and what is still owed');
  ok((await call('POST', `/bookings/${b1}/pay`, tok.vend, {})).status === 403, 'only the customer pays');
  ok((await call('POST', `/bookings/${b1}/pay`, tok.other, {})).status === 404, 'a stranger cannot pay');
  const second = (await row(b1)).installments[1].id;
  ok((await pay(b1, { installmentId: second })).status === 409, 'payments are made in order: the balance cannot be paid before the advance');

  let r = await pay(b1);
  ok(r.status === 200 && r.json.booking.status === 'CONFIRMED', 'paying the advance confirms the booking', r.text.slice(0, 160));
  v = r.json.booking;
  ok(v.paid === 12000 && v.balance === 28000 && v.nextPayment.label === 'Balance' && v.nextPayment.amount === 28000, 'it now shows 12,000 paid and the balance due');
  ok(v.installments[0].status === 'PAID' && v.installments[1].status === 'PENDING', 'the first phase is paid, the second pending');
  ok(await prisma.notification.count({ where: { userId: vendorUserId, type: 'BOOKING_CONFIRMED' } }) === 1, 'the vendor is told the booking is confirmed');
  const vv = (await view(b1, 'vend')).booking;
  ok(vv.status === 'CONFIRMED' && vv.receivedSoFar === 10800 && vv.vendorAmount === 36000, 'the vendor sees what they have received so far, after the platform fee (90% of 12,000)', JSON.stringify([vv.receivedSoFar, vv.vendorAmount]));
  const earn = (await call('GET', '/vendors/me/earnings', tok.vend)).json;
  ok(earn.totals.held >= 10800 && earn.held.some((h) => h.id === b1 && h.amount === 10800 && h.balanceDue === true), 'earnings count only what has been paid as held', JSON.stringify(earn.held.find((h) => h.id === b1)));
  ok(earn.totals.awaitingCustomerPayment >= 25200, 'and the rest as still to come from the customer');
  const evDay = new Date(v.eventDate).toISOString().slice(0, 7);
  ok((await call('GET', `/public/vendors/${vendor.slug}/availability?month=${evDay}`)).json.unavailable.length >= 1, 'a booking with its advance paid already makes the vendor busy that day');

  // the work cannot be confirmed while money is outstanding
  await prisma.booking.update({ where: { id: b1 }, data: { eventDate: new Date(Date.now() - DAY) } });
  r = await call('POST', `/bookings/${b1}/complete`, tok.cust);
  ok(r.status === 409 && /balance/i.test(r.text), 'the work cannot be confirmed until the balance is paid', r.text.slice(0, 140));
  await prisma.booking.update({ where: { id: b1 }, data: { eventDate: new Date(Date.now() + 40 * DAY) } });

  const heldBefore = (await call('GET', '/platform/marketplace/finance', sa)).json.heldInEscrow;
  r = await pay(b1);
  ok(r.status === 200 && r.json.booking.status === 'PAID' && r.json.booking.paid === 40000 && r.json.booking.nextPayment === null, 'paying the balance makes it fully paid');
  ok(await prisma.notification.count({ where: { userId: vendorUserId, type: 'BOOKING_PAID' } }) === 1, 'the vendor is told it is paid in full');
  ok((await pay(b1)).status === 409, 'nothing more can be paid');
  const fin = (await call('GET', '/platform/marketplace/finance', sa)).json;
  ok(fin.heldInEscrow - heldBefore === 28000, 'the platform figure for money held grows by exactly what was paid', `${fin.heldInEscrow - heldBefore}`);
  ok((await view(b1, 'cust')).payments.map((p) => p.installment?.label).join() === 'Advance,Balance', 'the customer has a receipt line for each payment');
  const tl = (await view(b1)).timeline.map((t) => t.label);
  ok(tl.some((l) => l.startsWith('Advance received (₹12,000)')) && tl.some((l) => l.startsWith('Balance received (₹28,000)')), 'and the timeline lists each payment', JSON.stringify(tl));

  await prisma.booking.update({ where: { id: b1 }, data: { eventDate: new Date(Date.now() - DAY) } });
  r = await call('POST', `/bookings/${b1}/complete`, tok.cust);
  ok(r.status === 200 && r.json.booking.status === 'COMPLETED', 'once paid in full and the event is over, the customer confirms the work');
  ok((await row(b1)).payout?.amount === 36000, 'and the payout is the vendor share of the whole price: 36,000');

  // ---------------------------------------------------------------- refunds follow the tiers
  const advanceOnly = async (days) => { const id = await deal(days); await pay(id); return id; };

  const c1 = await advanceOnly(30);
  ok((await view(c1)).booking.cancelPreview.percent === 100 && (await view(c1)).booking.cancelPreview.amount === 12000, 'with 30 days to go the customer is told up front that everything comes back');
  r = await call('POST', `/bookings/${c1}/cancel`, tok.cust, { reason: 'Plans changed' });
  ok(r.status === 200 && r.json.refund.percent === 100 && r.json.refund.amount === 12000, 'cancelling more than 14 days out returns 100% of what was paid', r.text.slice(0, 160));
  let c1row = await row(c1);
  ok(c1row.status === 'CANCELLED' && c1row.payments[0].status === 'REFUNDED' && c1row.payments[0].refundedAmount === 12000, 'the payment is marked refunded');
  ok(c1row.installments.map((i) => i.status).join() === 'REFUNDED,CANCELLED', 'the paid phase is refunded and the unpaid one cancelled', c1row.installments.map((i) => i.status).join());

  const c2 = await advanceOnly(10);
  ok((await view(c2)).booking.cancelPreview.percent === 50 && (await view(c2)).booking.cancelPreview.amount === 6000, 'with 10 days to go it says 50% would come back');
  r = await call('POST', `/bookings/${c2}/cancel`, tok.cust, {});
  ok(r.status === 200 && r.json.refund.percent === 50 && r.json.refund.amount === 6000, 'cancelling 7 to 14 days out returns half of what was paid', r.text.slice(0, 160));
  const c2row = await row(c2);
  ok(c2row.payments[0].status === 'PARTIALLY_REFUNDED' && c2row.payments[0].refundedAmount === 6000, 'it is a partial refund');
  ok(c2row.installments[0].status === 'PAID', 'and the phase stays paid, because only part came back');

  const c3 = await advanceOnly(4); // too close for a later payment: one payment of 40,000, folded
  ok((await row(c3)).installments.length === 1 && (await row(c3)).status === 'PAID', 'an event 4 days away is a single payment, paid in full');
  r = await call('POST', `/bookings/${c3}/cancel`, tok.cust, { reason: 'Changed my mind' });
  ok(r.status === 200 && r.json.refund.percent === 0 && r.json.refund.amount === 0, 'cancelling under 7 days out is allowed but returns nothing', r.text.slice(0, 160));
  ok((await row(c3)).payments[0].refundedAmount === 0 && (await row(c3)).status === 'CANCELLED', 'nothing is refunded and the booking is cancelled');

  const c4 = await advanceOnly(30);
  r = await call('POST', `/bookings/${c4}/cancel`, tok.vend, { reason: 'Double booked' });
  ok(r.status === 200 && r.json.refund.percent === 100, 'if the vendor cancels, the customer gets everything back, whenever');
  ok(await prisma.marketplaceStrike.count({ where: { userId: vendorUserId, kind: 'VENDOR_CANCELLED' } }) === 1, 'and the vendor earns a strike');
  const c5 = await advanceOnly(2);
  r = await call('POST', `/bookings/${c5}/cancel`, tok.vend, {});
  ok(r.status === 200 && r.json.refund.amount === 40000, 'a vendor cancelling even 2 days out refunds the full 40,000');

  const c6 = await advanceOnly(30);
  await prisma.booking.update({ where: { id: c6 }, data: { eventDate: new Date(Date.now() - 3600_000) } });
  r = await call('POST', `/bookings/${c6}/cancel`, tok.cust, {});
  ok(r.status === 409 && /dispute/i.test(r.text), 'once the event day has arrived the customer opens a dispute instead of cancelling', r.text.slice(0, 140));

  // ---------------------------------------------------------------- a dispute on a part-paid booking
  r = await call('POST', `/bookings/${c6}/dispute`, tok.cust, { reason: 'The vendor never turned up' });
  ok(r.status === 200 && r.json.booking.status === 'DISPUTED', 'a booking with only its advance paid can be disputed');
  ok((await call('GET', '/platform/marketplace/finance', sa)).json.disputedAmount >= 12000, 'the platform counts the held advance as disputed');
  ok((await call('POST', `/platform/marketplace/bookings/${c6}/resolve`, sa, { action: 'RELEASE' })).status === 204, 'an admin releases it to the vendor');
  ok((await row(c6)).payout?.amount === 10800 && (await row(c6)).status === 'COMPLETED', 'the vendor is owed only their share of what was actually paid (90% of 12,000)', `${(await row(c6)).payout?.amount}`);

  const c7 = await advanceOnly(30);
  await call('POST', `/bookings/${c7}/dispute`, tok.vend, { reason: 'Customer is not responding' });
  ok((await call('POST', `/platform/marketplace/bookings/${c7}/resolve`, sa, { action: 'REFUND', note: 'Refunded' })).status === 204, 'an admin refunds instead');
  const c7row = await row(c7);
  ok(c7row.status === 'CANCELLED' && c7row.payments[0].status === 'REFUNDED' && !c7row.payout, 'the whole advance goes back and no payout is created');

  // ---------------------------------------------------------------- a missed payment
  const d1 = await advanceOnly(20);
  const d1b = (await row(d1)).installments[1];
  await prisma.bookingInstallment.update({ where: { id: d1b.id }, data: { dueAt: new Date(Date.now() + 10 * 3_600_000) } });
  await call('GET', '/bookings?as=customer', tok.cust); // reading bookings runs the housekeeping
  ok(await prisma.notification.count({ where: { userId: custUserId, type: 'PAYMENT_REMINDER', url: `/bookings/${d1}` } }) === 1, 'a payment due within a day triggers one reminder');
  await call('GET', '/bookings?as=customer', tok.cust);
  ok(await prisma.notification.count({ where: { userId: custUserId, type: 'PAYMENT_REMINDER', url: `/bookings/${d1}` } }) === 1, 'and only one');
  await prisma.bookingInstallment.update({ where: { id: d1b.id }, data: { dueAt: new Date(Date.now() - 2 * DAY) } });
  const strikesBefore = await prisma.marketplaceStrike.count({ where: { userId: custUserId, kind: 'UNPAID_BOOKING' } });
  await call('GET', '/bookings?as=customer', tok.cust);
  const d1row = await row(d1);
  ok(d1row.status === 'CANCELLED' && d1row.cancelledBy === 'system', 'a payment more than a day late cancels the booking');
  ok(d1row.payments[0].status === 'REFUNDED', 'with 20 days to go, the policy returns the advance in full');
  ok(await prisma.marketplaceStrike.count({ where: { userId: custUserId, kind: 'UNPAID_BOOKING' } }) === strikesBefore + 1, 'and the customer earns a strike');
  ok(await prisma.notification.count({ where: { userId: vendorUserId, type: 'BOOKING_EXPIRED', title: { contains: 'missed a payment' } } }) >= 1, 'the vendor is told why');

  const d2 = await advanceOnly(12);
  await prisma.bookingInstallment.update({ where: { id: (await row(d2)).installments[1].id }, data: { dueAt: new Date(Date.now() - 2 * DAY) } });
  await call('GET', '/bookings?as=customer', tok.cust);
  const d2row = await row(d2);
  ok(d2row.status === 'CANCELLED' && d2row.payments[0].refundedAmount === 6000, 'with 12 days to go a missed balance cancels it and returns half of the advance', `${d2row.status} ${d2row.payments[0].refundedAmount}`);

  // ---------------------------------------------------------------- payments switched off
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: false });
  const e1 = await deal(40);
  r = await pay(e1);
  ok(r.status === 503 && r.json.error.code === 'PAYMENTS_UNAVAILABLE', 'with payments switched off nothing can be paid');
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: true });
  ok((await pay(e1)).status === 200, 'and switched back on, it works');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: settingsBefore.payments.flagOn }).catch(() => {});
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
