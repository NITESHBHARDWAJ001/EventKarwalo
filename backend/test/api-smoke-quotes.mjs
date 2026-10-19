// API smoke test for quotations: itemised quotes with inclusions, terms, validity and a proposed payment schedule; validation; revisions
// with history; the admin switch for what other vendors may see; the data a customer compares; and how a quote becomes a booking with
// payment phases. Needs the backend on :4000 and the demo seed:  node test/api-smoke-quotes.mjs
// Creates its own users and removes them; puts the marketplace rules back afterwards.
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
const names = ['poster', 'va', 'vb', 'vc', 'other'];
const emails = names.map((n) => `quotes-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
// real rules for payments and visibility; only KYC is off, because it has its own suite
const REAL = { kycRequired: false, bidVisibility: 'off', minAdvancePercent: 10, defaultAdvancePercent: 30, maxInstallments: 4, balanceDaysBeforeEvent: 7, refundTiers: [{ minDaysBefore: 14, percent: 100 }, { minDaysBefore: 7, percent: 50 }, { minDaysBefore: 0, percent: 0 }] };
const restoreRules = await useRules(sa, REAL);
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const setRules = (rules) => call('PUT', '/platform/marketplace/settings', sa, { rules });
const inDays = (d, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Quote@12345', name: `${names[i]} tester` })).json.accessToken;
  const cats = (await call('GET', '/vendors/categories', tok.poster)).json.categories;
  const dj = cats.find((c) => c.slug === 'dj');
  const mk = async (who, label, pin, area) => {
    const v = (await call('POST', '/vendors', tok[who], { businessName: `Quote Test ${label} ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: pin })).json.vendor;
    await call('PUT', '/vendors/me/areas', tok[who], { areas: [area] });
    await call('PATCH', `/platform/marketplace/vendors/${v.id}`, sa, { status: 'ACTIVE' });
    return v;
  };
  const vA = await mk('va', 'A', '411045', '411'), vB = await mk('vb', 'B', '411001', '411'), vC = await mk('vc', 'C', '400001', '400');
  const post = async (over = {}) => (await call('POST', '/requirements', tok.poster, { categoryId: dj.id, title: 'DJ for a wedding sangeet', details: 'Evening sangeet for 250 guests.', eventDate: inDays(40), pinCode: '411045', city: 'Pune', guestCount: 250, budgetMin: 20000, budgetMax: 60000, biddingEndsAt: inDays(5), ...over })).json.id;
  const reqId = await post();
  const until = inDays(3);

  // ---------------------------------------------------------------- the rules a vendor builds a quotation against
  let r = await call('GET', '/requirements/quote-rules', tok.va);
  ok(r.status === 200 && r.json.minAdvancePercent === 10 && r.json.defaultAdvancePercent === 30 && r.json.maxInstallments === 4 && r.json.bidVisibility === 'off', 'quote rules tell the form the limits', r.text.slice(0, 200));
  ok(Array.isArray(r.json.refundTiers) && r.json.refundTiers[0].minDaysBefore === 14, 'and the cancellation tiers');

  // ---------------------------------------------------------------- validation
  const items = [{ name: 'DJ and MC, 5 hours', quantity: 1, unit: 'FIXED', unitPrice: 28000 }, { name: 'Extra hour', description: 'Beyond the five hours', quantity: 2, unit: 'PER_HOUR', unitPrice: 2500 }];
  const good = { items, discount: 1000, inclusions: ['Line-array sound', 'Dance-floor lights'], exclusions: ['Travel outside Pune'], terms: 'Setup starts 3 hours before. Extra hours are billed as above.', note: 'Happy to play your sangeet.' };
  const bad = [
    ['no items', { items: [] }], ['zero quantity', { items: [{ ...items[0], quantity: 0 }] }], ['unnamed item', { items: [{ ...items[0], name: '' }] }],
    ['phone in an item name', { items: [{ ...items[0], name: 'Call 9876543210' }] }], ['payment id in the terms', { ...good, terms: 'pay raj@okaxis' }], ['link in an inclusion', { ...good, inclusions: ['see www.mysite.in'] }],
    ['discount bigger than the items', { ...good, discount: 999999 }], ['valid-until in the past', { ...good, validUntil: inDays(-1) }], ['valid for too long', { ...good, validUntil: inDays(200) }],
    ['schedule not adding to 100', { ...good, schedule: [{ label: 'Advance', percent: 40 }, { label: 'Balance', percent: 50, daysBeforeEvent: 7 }] }],
    ['first payment below the minimum', { ...good, schedule: [{ label: 'Advance', percent: 5 }, { label: 'Balance', percent: 95, daysBeforeEvent: 7 }] }],
    ['too many payments', { ...good, schedule: [20, 20, 20, 20, 20].map((p, i) => ({ label: `P${i + 1}`, percent: p, daysBeforeEvent: i ? 30 - i * 5 : undefined })) }],
    ['later payment with no due day', { ...good, schedule: [{ label: 'Advance', percent: 30 }, { label: 'Balance', percent: 70 }] }],
    ['payments not getting closer to the event', { ...good, schedule: [{ label: 'A', percent: 30 }, { label: 'B', percent: 30, daysBeforeEvent: 7 }, { label: 'C', percent: 40, daysBeforeEvent: 14 }] }],
  ];
  for (const [label, body] of bad) {
    const x = await call('PUT', `/requirements/${reqId}/bid`, tok.va, body);
    ok(x.status === 400, `rejected: ${label}`, `${x.status} ${x.text.slice(0, 120)}`);
  }
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.va, {})).status === 400, 'a bid needs a price or items');

  // ---------------------------------------------------------------- an itemised quotation
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.va, { ...good, amount: 1, validUntil: until });
  ok(r.status === 200 && r.json.bid.amount === 32000, 'the total is worked out from the items (28,000 + 2 x 2,500 - 1,000), whatever amount says', r.text.slice(0, 200));
  const aBid = await prisma.bid.findFirst({ where: { requirementId: reqId, vendorId: vA.id } });
  ok(aBid.details.subtotal === 33000 && aBid.details.discount === 1000 && aBid.details.items[1].lineTotal === 5000, 'line totals and subtotal are stored');
  ok(aBid.details.schedule.length === 2 && aBid.details.schedule[0].percent === 30 && aBid.details.schedule[1].daysBeforeEvent === 7, 'with no schedule proposed, the platform default is stored (30% now, 70% a week before)');

  // a plain price still works
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.vb, { amount: 36000, note: 'Flat price.' });
  ok(r.status === 200 && r.json.bid.amount === 36000, 'a plain price (no items) still works');
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.vc, { ...good });
  ok(r.status === 404, 'a vendor outside the area still cannot bid');

  // ---------------------------------------------------------------- what the customer compares
  r = await call('GET', `/requirements/${reqId}`, tok.poster);
  const bids = r.json.requirement.bids;
  const bA = bids.find((b) => b.vendor.businessName === vA.businessName), bB = bids.find((b) => b.vendor.businessName === vB.businessName);
  ok(bids.length === 2 && bids[0].amount === 32000, 'the poster sees both quotes, cheapest first');
  ok(bA.details.items.length === 2 && bA.details.inclusions.includes('Dance-floor lights') && bA.details.exclusions[0] === 'Travel outside Pune' && bA.details.terms.startsWith('Setup'), 'with every item, inclusion, exclusion and the terms', JSON.stringify(bA.details).slice(0, 200));
  ok(bA.details.validUntil && bA.expired === false, 'and when it is valid until');
  ok(bB.details === null && bB.amount === 36000, 'a plain-price quote has no details');
  ok(bA.nearness.score === 3 && bA.nearness.label === 'Same pin code' && bB.nearness.score === 2 && bB.nearness.label === 'Nearby', 'each shows how near the vendor is to the event', JSON.stringify([bA.nearness, bB.nearness]));
  ok(typeof bA.vendor.verified === 'boolean' && 'ratingAvg' in bA.vendor && 'ratingCount' in bA.vendor, 'and their rating and verified badge');
  ok(Array.isArray(bA.history) && bA.history.length === 1 && bA.history[0].amount === 32000, 'and the history of prices');

  // ---------------------------------------------------------------- revisions
  const notifs = () => prisma.notification.findMany({ where: { user: { email: emails[0] }, type: 'BID_REVISED' }, orderBy: { createdAt: 'desc' } });
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.va, { ...good, discount: 3000, validUntil: until });
  ok(r.status === 200 && r.json.bid.amount === 30000, 'the vendor lowers the price by raising the discount');
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.va, { ...good, discount: 3000, validUntil: until });
  ok(r.status === 200, 'sending the same quotation again is accepted');
  let q = (await call('GET', `/requirements/${reqId}`, tok.poster)).json.requirement.bids.find((b) => b.vendor.businessName === vA.businessName);
  ok(q.revisions === 1 && q.history.map((h) => h.amount).join() === '32000,30000', 'history shows 32,000 then 30,000, and the identical re-send added nothing', JSON.stringify(q.history));
  ok((await notifs())[0]?.title.includes('lowered their price') && (await notifs())[0]?.body.includes('was ₹32,000'), 'the customer is told it came down, and from what', JSON.stringify((await notifs())[0]));
  await call('PUT', `/requirements/${reqId}/bid`, tok.va, { ...good, discount: 3000, inclusions: [...good.inclusions, 'Fog machine'], validUntil: until });
  ok((await notifs())[0]?.title.includes('updated their quotation'), 'changing only what is included is told as an update, not a price change');
  q = (await call('GET', `/requirements/${reqId}`, tok.poster)).json.requirement.bids.find((b) => b.vendor.businessName === vA.businessName);
  ok(q.details.inclusions.includes('Fog machine') && q.revisions === 2, 'the new inclusion shows and counts as a revision');

  // ---------------------------------------------------------------- the admin switch: what other vendors may see
  const lead = async (who) => (await call('GET', `/requirements/leads/${reqId}`, tok[who])).json.lead;
  ok((await lead('va')).others === null && (await lead('va')).visibility === 'off', 'by default other vendors see only a count and a price range');
  r = await setRules({ bidVisibility: 'anonymous' });
  ok(r.status === 200 && r.json.rules.bidVisibility === 'anonymous', 'an admin switches visibility to anonymous');
  let other = (await lead('vb')).others;
  ok(Array.isArray(other) && other.length === 1 && other[0].amount === 30000 && other[0].lowest === true, "vendor B now sees A's quotation", JSON.stringify(other));
  ok(!('vendor' in other[0]) && other[0].summary.items.length === 2 && other[0].summary.inclusions === 3, 'without who sent it, but with what it includes');
  ok(!JSON.stringify(other).includes(vA.businessName) && !JSON.stringify(other).includes(emails[1]), 'no name or email leaks');
  ok((await lead('va')).others.length === 1 && (await lead('va')).others[0].amount === 36000, 'a vendor never sees their own quotation in the list of others');
  r = await setRules({ bidVisibility: 'full' });
  other = (await lead('vb')).others;
  ok(other[0].vendor?.businessName === vA.businessName && typeof other[0].vendor.ratingCount === 'number', 'with full visibility the vendor is named', JSON.stringify(other[0]));
  await setRules({ bidVisibility: 'off' });
  ok((await lead('vb')).others === null, 'switched off again, it is private again');
  ok((await call('GET', `/requirements/${reqId}`, tok.poster)).json.requirement.bids.length === 2, 'the poster always sees every quote, whatever the setting');
  ok(await prisma.auditLog.count({ where: { action: 'marketplace.rules_changed', createdAt: { gte: new Date(stamp) } } }) >= 3, 'every settings change is in the audit log');

  // ---------------------------------------------------------------- the admin settings themselves
  for (const [label, rules] of [
    ['default advance below the minimum', { minAdvancePercent: 50, defaultAdvancePercent: 30 }],
    ['no tier for 0 days', { refundTiers: [{ minDaysBefore: 14, percent: 100 }] }],
    ['refunds growing as the event nears', { refundTiers: [{ minDaysBefore: 7, percent: 40 }, { minDaysBefore: 0, percent: 90 }] }],
    ['unknown visibility', { bidVisibility: 'everyone' }], ['too many instalments', { maxInstallments: 9 }],
  ]) ok((await setRules(rules)).status === 400, `settings rejected: ${label}`);
  ok((await call('PUT', '/platform/marketplace/settings', tok.poster, { rules: { bidVisibility: 'full' } })).status === 403, 'only an admin changes the rules');
  ok((await call('GET', '/platform/marketplace/settings', sa)).json.rules.minAdvancePercent === 10, 'a rejected change leaves the settings as they were');

  // ---------------------------------------------------------------- accepting: the quote becomes a booking with payment phases
  const accept = async (rid, bidId) => (await call('POST', `/requirements/${rid}/accept`, tok.poster, { bidId }));
  r = await accept(reqId, bA.id);
  ok(r.status === 200 && r.json.bookingId, 'the customer finalizes the quotation', r.text.slice(0, 160));
  const booking = await prisma.booking.findUnique({ where: { id: r.json.bookingId }, include: { installments: { orderBy: { seq: 'asc' } } } });
  ok(booking.amount === 30000 && booking.details.inclusions.includes('Fog machine') && booking.details.items.length === 2, 'the booking keeps what was quoted');
  ok(booking.installments.length === 2 && booking.installments[0].amount === 9000 && booking.installments[1].amount === 21000, 'and a payment schedule: 9,000 now and 21,000 later', JSON.stringify(booking.installments.map((i) => i.amount)));
  ok(booking.installments.reduce((n, i) => n + i.amount, 0) === 30000, 'the phases add up to the price');
  const due2 = booking.installments[1].dueAt.getTime(), event = booking.eventDate.getTime();
  ok(Math.abs(event - due2 - 7 * 86_400_000) < 1000 && booking.installments[0].dueAt.getTime() < Date.now() + 49 * 3_600_000, 'the balance falls due a week before the event; the first payment within 48 hours');
  ok(booking.commissionAmount === 3000 && booking.vendorAmount === 27000, 'and the platform fee is frozen on the full price (10% of 30,000)');
  const mine = (await call('GET', '/bookings?as=customer', tok.poster)).json.bookings.find((x) => x.id === booking.id);
  ok(mine.status === 'AWAITING_PAYMENT' && mine.installments.length === 2 && mine.nextPayment.amount === 9000 && mine.details.items.length === 2, 'the customer sees the schedule and the first payment due', JSON.stringify(mine.nextPayment));

  // a vendor-proposed schedule with three phases
  const req2 = await post({ title: 'DJ for the reception', eventDate: inDays(60), biddingEndsAt: inDays(4) });
  const three = { ...good, schedule: [{ label: 'Advance', percent: 20 }, { label: 'Mid payment', percent: 30, daysBeforeEvent: 20 }, { label: 'Balance', percent: 50, daysBeforeEvent: 7 }] };
  await call('PUT', `/requirements/${req2}/bid`, tok.va, three);
  const bid2 = (await call('GET', `/requirements/${req2}`, tok.poster)).json.requirement.bids[0];
  r = await accept(req2, bid2.id);
  const b2 = await prisma.booking.findUnique({ where: { id: r.json.bookingId }, include: { installments: { orderBy: { seq: 'asc' } } } });
  ok(b2.installments.map((i) => `${i.label}:${i.percent}:${i.amount}`).join() === 'Advance:20:6400,Mid payment:30:9600,Balance:50:16000', 'a vendor can propose three phases, and each amount is its share of 32,000', b2.installments.map((i) => `${i.label}:${i.percent}:${i.amount}`).join());

  // an event too close for a later payment: it folds into one payment
  const req3 = await post({ title: 'DJ for this weekend', eventDate: inDays(5), biddingEndsAt: inDays(2) });
  await call('PUT', `/requirements/${req3}/bid`, tok.va, good);
  const bid3 = (await call('GET', `/requirements/${req3}`, tok.poster)).json.requirement.bids[0];
  r = await accept(req3, bid3.id);
  const b3 = await prisma.booking.findUnique({ where: { id: r.json.bookingId }, include: { installments: true } });
  ok(b3.installments.length === 1 && b3.installments[0].amount === 32000 && b3.installments[0].label === 'Full payment', 'when the event is too close for a later payment, everything is one payment', JSON.stringify(b3.installments.map((i) => [i.label, i.amount])));

  // an expired quotation cannot be accepted
  const req4 = await post({ title: 'DJ with a short quote', biddingEndsAt: inDays(6) });
  await call('PUT', `/requirements/${req4}/bid`, tok.va, { ...good, validUntil: inDays(2) });
  const bid4 = await prisma.bid.findFirst({ where: { requirementId: req4 } });
  await prisma.bid.update({ where: { id: bid4.id }, data: { details: { ...bid4.details, validUntil: new Date(Date.now() - 3600_000).toISOString() } } });
  const shown = (await call('GET', `/requirements/${req4}`, tok.poster)).json.requirement.bids[0];
  ok(shown.expired === true, 'a quotation past its validity is shown as expired');
  r = await accept(req4, bid4.id);
  ok(r.status === 409 && /expired/i.test(r.text), 'and cannot be accepted', r.text.slice(0, 140));

  // limits on who may do what
  ok((await call('PUT', `/requirements/${req4}/bid`, tok.other, good)).status === 404, 'a non-vendor cannot send a quotation');
  ok((await call('GET', '/requirements/quote-rules', null)).status === 401, 'the rules need a login');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
