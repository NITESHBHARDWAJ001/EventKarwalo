// API smoke test for bookings and money: offers, acceptance, payment (test provider), commission, completion, payouts,
// cancellation and refunds, strikes, disputes, expiry and the admin finance view.
// Needs the backend on :4000 (PAYMENT_PROVIDER unset in development = test) and the demo seed:  node test/api-smoke-bookings.mjs
// Creates its own users and vendors and removes them; restores the marketplace, payments and commission settings.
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
const names = ['cust', 'vend', 'other', 'vend2'];
const emails = names.map((n) => `book-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const restoreRules = await useRules(sa);
const before = (await call('GET', '/platform/marketplace/settings', sa)).json;
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  await call('PUT', '/platform/marketplace/settings', sa, { commissionBps: 1000, paymentsEnabled: false });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Book@12345', name: `${names[i]} tester` })).json.accessToken;
  const ids = {};
  for (const n of names) ids[n] = (await prisma.user.findUnique({ where: { email: emails[names.indexOf(n)] } })).id;
  const cats = (await call('GET', '/vendors/categories', tok.cust)).json.categories;
  const dj = cats.find((c) => c.slug === 'dj');
  const mkVendor = async (who, label) => {
    const v = (await call('POST', '/vendors', tok[who], { businessName: `Book Test ${label} ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: '411045' })).json.vendor;
    await call('PATCH', `/platform/marketplace/vendors/${v.id}`, sa, { status: 'ACTIVE' });
    return v;
  };
  const vendor = await mkVendor('vend', 'A');
  const vendor2 = await mkVendor('vend2', 'B');
  const convo = (await call('POST', '/conversations', tok.cust, { vendorSlug: vendor.slug, message: 'Hi, can you do a fest night?' })).json.id;

  // ---------------------------------------------------------------- offers
  const offer = { conversationId: convo, title: 'DJ night, 2 hours', amount: 40000, eventDate: inDays(20), description: 'Sound, lights and a DJ.' };
  ok((await call('POST', '/bookings/offers', null, offer)).status === 401, 'bookings need a login');
  ok((await call('POST', '/bookings/offers', tok.cust, offer)).status === 404, 'a customer cannot make an offer in their own chat');
  ok((await call('POST', '/bookings/offers', tok.other, offer)).status === 404, 'a stranger cannot make an offer');
  for (const [label, patch] of [['phone in description', { description: 'call 9876543210' }], ['event too soon', { eventDate: new Date(Date.now() + 3_600_000).toISOString() }], ['zero price', { amount: 0 }], ['payment details', { title: 'pay via UPI raj@okaxis' }]]) {
    ok((await call('POST', '/bookings/offers', tok.vend, { ...offer, ...patch })).status === 400, `offer rejected: ${label}`);
  }
  let r = await call('POST', '/bookings/offers', tok.vend, offer);
  ok(r.status === 201 && r.json.booking.status === 'OFFERED', 'vendor sends an offer', r.text.slice(0, 160));
  const b1 = r.json.booking;
  ok(b1.commissionBps === 1000 && b1.commissionAmount === 4000 && b1.vendorAmount === 36000, 'vendor sees the 10% commission split (4,000 / 36,000)', JSON.stringify(b1));

  // The customer sees the price but not the platform's cut
  const th = (await call('GET', `/conversations/${convo}`, tok.cust)).json;
  ok(th.bookings.length === 1 && th.bookings[0].amount === 40000 && !('commissionAmount' in th.bookings[0]) && !('vendorAmount' in th.bookings[0]), 'customer sees the offer in the chat but not the commission', JSON.stringify(th.bookings[0]));
  ok(th.payments.open === false, 'payments report as closed');
  ok((await call('GET', `/conversations/${convo}`, tok.vend)).json.bookings[0].commissionAmount === 4000, 'vendor sees the commission in the chat');
  ok((await call('GET', '/bookings?as=customer', tok.other)).json.bookings.length === 0, 'a stranger has no bookings');
  ok((await call('POST', `/bookings/${b1.id}/respond`, tok.other, { accept: true })).status === 404, 'a stranger cannot respond');
  ok((await call('POST', `/bookings/${b1.id}/respond`, tok.vend, { accept: true })).status === 403, 'the vendor cannot accept their own offer');

  // A new commission rate applies to later deals, never to frozen ones
  await call('PATCH', `/platform/marketplace/vendors/${vendor.id}/commission`, sa, { commissionBps: 500 });
  ok((await call('PATCH', `/platform/marketplace/vendors/${vendor.id}/commission`, tok.vend, { commissionBps: 0 })).status === 403, 'a vendor cannot set their own commission');
  ok((await call('PATCH', `/platform/marketplace/vendors/${vendor.id}/commission`, sa, { commissionBps: 9000 })).status === 400, 'commission is capped at 50%');
  r = await call('POST', `/bookings/${b1.id}/respond`, tok.cust, { accept: true });
  ok(r.status === 200 && r.json.booking.status === 'AWAITING_PAYMENT' && r.json.booking.expiresAt, 'customer accepts: waiting for payment', r.text.slice(0, 160));
  const frozen = (await call('GET', '/bookings?as=vendor', tok.vend)).json.bookings.find((x) => x.id === b1.id);
  ok(frozen.commissionBps === 500 && frozen.commissionAmount === 2000 && frozen.vendorAmount === 38000, "accepting freezes the vendor's own 5% rate (2,000 / 38,000)", JSON.stringify(frozen));

  // ---------------------------------------------------------------- payment
  r = await call('POST', `/bookings/${b1.id}/pay`, tok.cust);
  ok(r.status === 503 && r.json.error.code === 'PAYMENTS_UNAVAILABLE', 'payments closed: paying is refused', r.text.slice(0, 120));
  ok((await call('PUT', '/platform/marketplace/settings', tok.cust, { paymentsEnabled: true })).status === 403, 'a normal user cannot open payments');
  ok((await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: true })).json.payments.open === true, 'admin opens payments (test provider)');
  ok((await call('POST', `/bookings/${b1.id}/pay`, tok.vend)).status === 403, 'the vendor cannot pay');
  ok((await call('POST', `/bookings/${b1.id}/pay`, tok.other)).status === 404, 'a stranger cannot pay');
  const [p1, p2] = await Promise.all([call('POST', `/bookings/${b1.id}/pay`, tok.cust), call('POST', `/bookings/${b1.id}/pay`, tok.cust)]);
  ok([p1.status, p2.status].sort().join() === '200,409', 'a double click pays exactly once', `${p1.status},${p2.status}`);
  ok((await prisma.payment.count({ where: { bookingId: b1.id, status: 'SUCCEEDED' } })) === 1, 'one payment row');
  ok((await call('GET', '/bookings?as=customer', tok.cust)).json.bookings[0].status === 'PAID', 'booking is PAID (money held)');
  ok((await call('POST', `/bookings/${b1.id}/complete`, tok.cust)).status === 409, 'cannot complete before the event date');
  ok((await call('POST', `/bookings/${b1.id}/complete`, tok.vend)).status === 403, 'the vendor cannot mark their own job done');

  // ---------------------------------------------------------------- completion and payout
  await prisma.booking.update({ where: { id: b1.id }, data: { eventDate: new Date(Date.now() - 86_400_000) } });
  r = await call('POST', `/bookings/${b1.id}/complete`, tok.cust);
  ok(r.status === 200 && r.json.booking.status === 'COMPLETED', 'customer confirms the work: COMPLETED');
  const payout = (await call('GET', '/platform/marketplace/payouts?status=PENDING', sa)).json.payouts.find((p) => p.title === 'DJ night, 2 hours');
  ok(payout && payout.amount === 38000, 'a pending payout of 38,000 is created', JSON.stringify(payout));
  ok((await call('GET', '/bookings?as=vendor', tok.vend)).json.bookings.find((x) => x.id === b1.id).payoutStatus === 'PENDING', 'vendor sees the payout as pending');
  ok((await call('POST', `/platform/marketplace/payouts/${payout.id}/paid`, tok.vend, { reference: 'UTR123' })).status === 403, 'a vendor cannot mark their own payout paid');
  ok((await call('POST', `/platform/marketplace/payouts/${payout.id}/paid`, sa, { reference: 'UTR123456' })).status === 204, 'admin records the payout');
  ok((await call('POST', `/platform/marketplace/payouts/${payout.id}/paid`, sa, { reference: 'UTR123456' })).status === 409, 'a payout is paid once');
  const fin = (await call('GET', '/platform/marketplace/finance', sa)).json;
  ok(fin.commissionEarned >= 2000 && fin.payoutsPaid >= 38000 && fin.completedVolume >= 40000, 'finance shows commission earned and payouts', JSON.stringify(fin));
  ok((await call('GET', '/platform/marketplace/finance', tok.cust)).status === 403, 'finance is admin only');
  ok((await call('POST', `/bookings/${b1.id}/cancel`, tok.cust, {})).status === 409, 'a completed booking cannot be cancelled');

  // ---------------------------------------------------------------- customer cancellation and refunds
  const offerPaid = async (extra = {}, vToken = tok.vend, convoId = convo) => {
    const o = (await call('POST', '/bookings/offers', vToken, { ...offer, conversationId: convoId, title: 'Another job', ...extra })).json.booking;
    await call('POST', `/bookings/${o.id}/respond`, tok.cust, { accept: true });
    await call('POST', `/bookings/${o.id}/pay`, tok.cust);
    return o.id;
  };
  const c1 = await offerPaid({ eventDate: inDays(10) });
  r = await call('POST', `/bookings/${c1}/cancel`, tok.cust, { reason: 'Plans changed' });
  ok(r.status === 200 && r.json.booking.status === 'CANCELLED', 'customer cancels a paid booking 10 days out');
  ok((await prisma.payment.count({ where: { bookingId: c1, status: 'REFUNDED' } })) === 1, 'and the payment is refunded');
  const c2 = await offerPaid({ eventDate: inDays(1.5) });
  // (these suites run under the legacy refund tiers: everything back until 3 days out, nothing after. The real tiers are tested in api-smoke-payments.mjs)
  r = await call('GET', `/bookings/${c2}`, tok.cust);
  ok(r.json.booking.cancelPreview?.percent === 0 && r.json.booking.cancelPreview?.amount === 0, 'inside 3 days, cancelling would return nothing, and the customer is told so up front', JSON.stringify(r.json.booking.cancelPreview));

  // ---------------------------------------------------------------- disputes
  r = await call('POST', `/bookings/${c2}/dispute`, tok.cust, { reason: 'x' });
  ok(r.status === 400, 'a dispute needs a reason');
  r = await call('POST', `/bookings/${c2}/dispute`, tok.cust, { reason: 'The DJ has stopped replying' });
  ok(r.status === 200 && r.json.booking.status === 'DISPUTED', 'customer raises a dispute');
  ok((await call('POST', `/platform/marketplace/bookings/${c2}/resolve`, tok.cust, { action: 'REFUND' })).status === 403, 'only an admin resolves');
  ok((await call('POST', `/platform/marketplace/bookings/${c2}/resolve`, sa, { action: 'REFUND', note: 'Vendor unresponsive' })).status === 204, 'admin refunds the customer');
  ok((await prisma.payment.count({ where: { bookingId: c2, status: 'REFUNDED' } })) === 1 && (await prisma.booking.findUnique({ where: { id: c2 } })).status === 'CANCELLED', 'refunded and cancelled');
  const d1 = await offerPaid({ eventDate: inDays(2) });
  await call('POST', `/bookings/${d1}/dispute`, tok.vend, { reason: 'Customer is refusing to confirm' });
  ok((await call('POST', `/platform/marketplace/bookings/${d1}/resolve`, sa, { action: 'RELEASE' })).status === 204, 'admin releases the money to the vendor');
  ok((await prisma.payout.findUnique({ where: { bookingId: d1 } }))?.amount === 38000, 'a payout is created on release');
  ok((await call('POST', `/platform/marketplace/bookings/${d1}/resolve`, sa, { action: 'RELEASE' })).status === 409, 'a booking is resolved once');

  // ---------------------------------------------------------------- vendor cancellation, strikes, auto-suspend
  await call('PATCH', `/platform/marketplace/vendors/${vendor.id}/commission`, sa, { commissionBps: null });
  const convo2 = (await call('POST', '/conversations', tok.cust, { vendorSlug: vendor2.slug })).json.id;
  for (let i = 1; i <= 3; i++) {
    const v = await offerPaid({ eventDate: inDays(15), title: `Vendor B job ${i}` }, tok.vend2, convo2);
    r = await call('POST', `/bookings/${v}/cancel`, tok.vend2, { reason: 'Double booked' });
    ok(r.status === 200 && (await prisma.payment.count({ where: { bookingId: v, status: 'REFUNDED' } })) === 1, `vendor B cancels paid job ${i}: refunded`);
  }
  ok((await prisma.marketplaceStrike.count({ where: { userId: ids.vend2, kind: 'VENDOR_CANCELLED' } })) === 3, 'three vendor strikes recorded');
  ok((await prisma.vendorProfile.findUnique({ where: { id: vendor2.id } })).status === 'SUSPENDED', 'the vendor is suspended automatically');
  ok((await call('GET', `/public/vendors/${vendor2.slug}`)).status === 404, 'and disappears from the public');

  // ---------------------------------------------------------------- expiry
  const unpaid = (await call('POST', '/bookings/offers', tok.vend, { ...offer, title: 'Never paid' })).json.booking;
  await call('POST', `/bookings/${unpaid.id}/respond`, tok.cust, { accept: true });
  await prisma.booking.update({ where: { id: unpaid.id }, data: { expiresAt: new Date(Date.now() - 3_600_000) } });
  await call('GET', '/bookings?as=customer', tok.cust);
  ok((await prisma.booking.findUnique({ where: { id: unpaid.id } })).status === 'CANCELLED', 'an unpaid booking expires after 48h');
  ok((await prisma.marketplaceStrike.count({ where: { userId: ids.cust, kind: 'UNPAID_BOOKING' } })) === 1, 'and costs the customer a strike');
  const lapsed = (await call('POST', '/bookings/offers', tok.vend, { ...offer, title: 'Lapsed offer' })).json.booking;
  await prisma.booking.update({ where: { id: lapsed.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  ok((await call('POST', `/bookings/${lapsed.id}/respond`, tok.cust, { accept: true })).status === 409, 'an expired offer cannot be accepted');
  await call('GET', '/bookings?as=customer', tok.cust);
  ok((await prisma.booking.findUnique({ where: { id: lapsed.id } })).status === 'CANCELLED', 'expired offers are cancelled, with no strike');
  ok((await prisma.marketplaceStrike.count({ where: { userId: ids.cust } })) === 1, 'still only one strike');
  const decl = (await call('POST', '/bookings/offers', tok.vend, { ...offer, title: 'To decline' })).json.booking;
  ok((await call('POST', `/bookings/${decl.id}/respond`, tok.cust, { accept: false })).json.booking.status === 'CANCELLED', 'customer declines an offer');
  const wd = (await call('POST', '/bookings/offers', tok.vend, { ...offer, title: 'To withdraw' })).json.booking;
  ok((await call('POST', `/bookings/${wd.id}/withdraw`, tok.vend)).json.booking.status === 'CANCELLED', 'vendor withdraws an offer');

  // ---------------------------------------------------------------- auto-completion
  const ac = await offerPaid({ title: 'Long ago' });
  await prisma.booking.update({ where: { id: ac }, data: { eventDate: new Date(Date.now() - 5 * 86_400_000) } });
  await call('GET', '/bookings?as=customer', tok.cust);
  ok((await prisma.booking.findUnique({ where: { id: ac } })).status === 'COMPLETED' && Boolean(await prisma.payout.findUnique({ where: { bookingId: ac } })), 'a paid booking completes itself 3 days after the event');

  // ---------------------------------------------------------------- bid -> booking
  const dj2 = dj.id;
  const reqId = (await call('POST', '/requirements', tok.cust, { categoryId: dj2, title: 'DJ for the bid test', eventDate: inDays(20), pinCode: '411045', biddingEndsAt: inDays(5) })).json.id;
  await call('PUT', `/requirements/${reqId}/bid`, tok.vend, { amount: 30000 });
  const bidId = (await call('GET', `/requirements/${reqId}`, tok.cust)).json.requirement.bids[0].id;
  r = await call('POST', `/requirements/${reqId}/accept`, tok.cust, { bidId });
  ok(r.status === 200 && r.json.bookingId, 'accepting a bid creates a booking', r.text);
  const bb = (await call('GET', '/bookings?as=customer', tok.cust)).json.bookings.find((x) => x.id === r.json.bookingId);
  ok(bb.status === 'AWAITING_PAYMENT' && bb.amount === 30000 && bb.fromRequest === true, 'it waits for payment at the bid price');
  ok((await call('POST', `/bookings/${bb.id}/pay`, tok.cust)).json.booking.status === 'PAID', 'and can be paid');

  // ---------------------------------------------------------------- flags
  await call('PUT', '/platform/marketplace', sa, { enabled: false });
  ok((await call('GET', '/bookings', tok.cust)).status === 404, 'marketplace off: bookings are 404');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await call('PUT', '/platform/marketplace/settings', sa, { commissionBps: before.commissionBps, paymentsEnabled: before.payments.flagOn });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
