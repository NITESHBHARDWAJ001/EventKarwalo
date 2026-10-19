// API smoke test for notifications: who is told about what, email vs in-app only, the email preference, message throttling,
// the "bidding closed" reminder, and privacy of the inbox. Needs the backend on :4000 (EMAIL_PROVIDER unset in development = log,
// PAYMENT_PROVIDER unset = test) and the demo seed:  node test/api-smoke-notifications.mjs
// Creates its own users and removes them; restores the marketplace and payments settings and removes the admin notices it caused.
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
const started = new Date();
const stamp = Date.now();
const names = ['cust', 'va', 'vb', 'vc'];
const emails = names.map((n) => `note-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const restoreRules = await useRules(sa);
const saUser = await prisma.user.findUnique({ where: { email: 'superadmin@eventkarwalo.dev' } });
const before = (await call('GET', '/platform/marketplace/settings', sa)).json;
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inbox = async (tok) => (await call('GET', '/notifications', tok)).json;
const ofType = async (tok, type) => (await inbox(tok)).notifications.filter((n) => n.type === type);
/** Email is sent in the background: wait a moment for the row to be stamped. */
const emailed = async (userId, type) => { for (let i = 0; i < 20; i++) { const n = await prisma.notification.findFirst({ where: { userId, type, emailedAt: { not: null } } }); if (n) return true; await sleep(150); } return false; };

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: true });
  const tok = {}, ids = {};
  for (let i = 0; i < names.length; i++) {
    tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Note@12345', name: `${names[i]} tester` })).json.accessToken;
    ids[names[i]] = (await prisma.user.findUnique({ where: { email: emails[i] } })).id;
  }
  const dj = (await call('GET', '/vendors/categories', tok.cust)).json.categories.find((c) => c.slug === 'dj');

  ok((await call('GET', '/notifications')).status === 401, 'notifications need a login');
  ok((await call('GET', '/notifications', tok.cust)).json.unread === 0, 'a new account has nothing');

  // ---------------------------------------------------------------- vendor sign-up and approval
  const mk = async (who, label, pin, area) => (await call('POST', '/vendors', tok[who], { businessName: `Note Test ${label} ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: pin })).json.vendor;
  const vA = await mk('va', 'A', '411045', '411');
  const vB = await mk('vb', 'B', '411046');
  const vC = await mk('vc', 'C', '400001');
  await call('PUT', '/vendors/me/areas', tok.va, { areas: ['411'] });
  await call('PUT', '/vendors/me/areas', tok.vb, { areas: ['411'] });
  await call('PUT', '/vendors/me/areas', tok.vc, { areas: ['400'] });
  const adminNotes = (await call('GET', '/notifications', sa)).json.notifications.filter((n) => n.type === 'ADMIN_VENDOR_PENDING' && n.title.includes(String(stamp).slice(-4)));
  ok(adminNotes.length === 3, 'admins are told about each new vendor to review', String(adminNotes.length));
  for (const v of [vA, vB, vC]) await call('PATCH', `/platform/marketplace/vendors/${v.id}`, sa, { status: 'ACTIVE' });
  const approved = await ofType(tok.va, 'VENDOR_STATUS');
  ok(approved.length === 1 && approved[0].title.includes('approved'), 'the vendor is told their profile is approved', JSON.stringify(approved));
  ok(await emailed(ids.va, 'VENDOR_STATUS'), 'and it is emailed');
  await call('PATCH', `/platform/marketplace/vendors/${vA.id}`, sa, { verified: true });
  ok((await ofType(tok.va, 'VENDOR_VERIFIED')).length === 1, 'verification is announced');

  // ---------------------------------------------------------------- email preference
  await call('PUT', '/notifications/preferences', tok.vb, { email: false });
  ok((await call('GET', '/notifications/preferences', tok.vb)).json.email === false, 'a person can turn emails off');
  ok((await call('GET', '/notifications/preferences', tok.va)).json.emailAvailable === true, 'preferences say whether email is available');

  // ---------------------------------------------------------------- leads
  const reqId = (await call('POST', '/requirements', tok.cust, { categoryId: dj.id, title: 'DJ for a notification test', eventDate: inDays(20), pinCode: '411045', city: 'Pune', biddingEndsAt: inDays(5) })).json.id;
  const leadA = await ofType(tok.va, 'NEW_LEAD'), leadB = await ofType(tok.vb, 'NEW_LEAD'), leadC = await ofType(tok.vc, 'NEW_LEAD');
  ok(leadA.length === 1 && leadA[0].url === `/vendor/leads/${reqId}`, 'a matching vendor is told, with a link to the lead', JSON.stringify(leadA));
  ok(leadB.length === 1 && leadC.length === 0, 'a vendor outside the area is not told');
  ok((await ofType(tok.cust, 'NEW_LEAD')).length === 0, 'the poster is not told about their own request');
  ok(await emailed(ids.va, 'NEW_LEAD'), 'the lead is emailed');
  await sleep(600);
  ok(!(await prisma.notification.findFirst({ where: { userId: ids.vb, type: 'NEW_LEAD', emailedAt: { not: null } } })), 'but not to someone who turned emails off (they still get it in the app)');

  // ---------------------------------------------------------------- bids
  await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 42000 });
  await call('PUT', `/requirements/${reqId}/bid`, tok.vb, { amount: 39000 });
  const nb = await ofType(tok.cust, 'NEW_BID');
  ok(nb.length === 2 && nb.every((n) => n.url === `/requests/${reqId}`), 'the poster is told about each bid', String(nb.length));
  ok(nb.some((n) => n.body.includes('₹42,000')), 'with the amount in rupees', JSON.stringify(nb.map((n) => n.body)));
  ok(await emailed(ids.cust, 'NEW_BID'), 'new bids are emailed');
  await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 36000 });
  const rev = await ofType(tok.cust, 'BID_REVISED');
  ok(rev.length === 1 && rev[0].body.includes('₹36,000') && rev[0].body.includes('₹42,000'), 'a price change is told as "now X (was Y)"', JSON.stringify(rev));
  await sleep(500);
  ok(!(await prisma.notification.findFirst({ where: { userId: ids.cust, type: 'BID_REVISED', emailedAt: { not: null } } })), 'revisions stay in the app and are not emailed');

  // ---------------------------------------------------------------- accepting
  const bidA = (await call('GET', `/requirements/${reqId}`, tok.cust)).json.requirement.bids.find((b) => b.vendor.businessName.includes('Note Test A'));
  const acc = await call('POST', `/requirements/${reqId}/accept`, tok.cust, { bidId: bidA.id });
  ok((await ofType(tok.va, 'BID_ACCEPTED')).length === 1, 'the chosen vendor is told');
  ok((await ofType(tok.vb, 'BID_NOT_CHOSEN')).length === 1 && (await ofType(tok.va, 'BID_NOT_CHOSEN')).length === 0, 'the others are told they were not chosen, the winner is not');

  // ---------------------------------------------------------------- chat throttling
  const convo = (await call('POST', '/conversations', tok.cust, { vendorSlug: vA.slug, message: 'First hello' })).json.id;
  ok((await ofType(tok.va, 'NEW_MESSAGE')).length === 1, 'the first message notifies the vendor');
  await call('POST', `/conversations/${convo}/messages`, tok.cust, { body: 'Second message right after' });
  await call('POST', `/conversations/${convo}/messages`, tok.cust, { body: 'And a third' });
  ok((await ofType(tok.va, 'NEW_MESSAGE')).length === 1, 'more messages in the same chat do not pile up notifications');
  await call('GET', `/conversations/${convo}`, tok.va);
  ok((await ofType(tok.va, 'NEW_MESSAGE'))[0].readAt !== null, 'opening the chat marks its notification read');
  await call('POST', `/conversations/${convo}/messages`, tok.cust, { body: 'A fourth, after they read' });
  ok((await ofType(tok.va, 'NEW_MESSAGE')).length === 2, 'after reading, the next message notifies again');
  await call('POST', `/conversations/${convo}/messages`, tok.va, { body: 'Reply from the vendor' });
  ok((await ofType(tok.cust, 'NEW_MESSAGE')).length === 1 && (await ofType(tok.cust, 'NEW_MESSAGE'))[0].url === `/messages/${convo}`, 'the customer is notified of the reply, with their own link');
  ok((await ofType(tok.va, 'NEW_MESSAGE')).every((n) => n.url === `/vendor/messages/${convo}`), "the vendor's links point to the vendor inbox");

  // ---------------------------------------------------------------- bookings
  const bookingFromBid = (await call('GET', '/bookings?as=customer', tok.cust)).json.bookings.find((b) => b.id === acc.json.bookingId);
  await call('POST', `/bookings/${bookingFromBid.id}/pay`, tok.cust);
  const paid = await ofType(tok.va, 'BOOKING_PAID');
  ok(paid.length === 1 && paid[0].body.includes('₹32,400'), 'the vendor is told about payment, with what they will receive (36,000 less 10%)', JSON.stringify(paid));
  const offer = (await call('POST', '/bookings/offers', tok.va, { conversationId: convo, title: 'Extra hour', amount: 5000, eventDate: inDays(20) })).json.booking;
  ok((await ofType(tok.cust, 'OFFER_RECEIVED')).length === 1 && await emailed(ids.cust, 'OFFER_RECEIVED'), 'a direct offer notifies and emails the customer');
  await call('POST', `/bookings/${offer.id}/respond`, tok.cust, { accept: true });
  ok((await ofType(tok.va, 'OFFER_ACCEPTED')).length === 1, 'accepting an offer notifies the vendor');
  await call('POST', `/bookings/${bookingFromBid.id}/dispute`, tok.cust, { reason: 'Vendor stopped replying' });
  ok((await ofType(tok.va, 'BOOKING_DISPUTED')).length === 1, 'a dispute notifies the other side');
  const adminDisputes = (await call('GET', '/notifications', sa)).json.notifications.filter((n) => n.type === 'ADMIN_DISPUTE' && n.createdAt >= started.toISOString());
  ok(adminDisputes.length === 1, 'and the platform admins');
  await call('POST', `/platform/marketplace/bookings/${bookingFromBid.id}/resolve`, sa, { action: 'RELEASE' });
  ok((await ofType(tok.cust, 'DISPUTE_RESOLVED')).length === 1 && (await ofType(tok.va, 'DISPUTE_RESOLVED')).length === 1, 'both sides are told how it was decided');
  const payout = (await call('GET', '/platform/marketplace/payouts?status=PENDING', sa)).json.payouts.find((p) => p.vendor.includes('Note Test A'));
  await call('POST', `/platform/marketplace/payouts/${payout.id}/paid`, sa, { reference: 'UTR998877' });
  const sent = await ofType(tok.va, 'PAYOUT_SENT');
  ok(sent.length === 1 && sent[0].body.includes('UTR998877'), 'the vendor is told when the payout is sent, with the bank reference');

  // ---------------------------------------------------------------- reviews
  await call('POST', '/reviews', tok.cust, { bookingId: bookingFromBid.id, rating: 4, comment: 'Good' });
  const nr = await ofType(tok.va, 'NEW_REVIEW');
  ok(nr.length === 1 && nr[0].title.includes('4-star'), 'a review notifies the vendor');
  const rid = (await call('GET', '/reviews/received', tok.va)).json.reviews[0].id;
  await call('POST', `/reviews/${rid}/reply`, tok.va, { reply: 'Thank you' });
  ok((await ofType(tok.cust, 'REVIEW_REPLY')).length === 1, 'a reply notifies the reviewer');

  // ---------------------------------------------------------------- payment reminder
  const unpaidA = (await call('POST', '/bookings/offers', tok.va, { conversationId: convo, title: 'Reminder job A', amount: 7000, eventDate: inDays(20) })).json.booking;
  const unpaidB = (await call('POST', '/bookings/offers', tok.va, { conversationId: convo, title: 'Reminder job B', amount: 8000, eventDate: inDays(20) })).json.booking;
  for (const b of [unpaidA, unpaidB]) await call('POST', `/bookings/${b.id}/respond`, tok.cust, { accept: true });
  await prisma.booking.update({ where: { id: unpaidA.id }, data: { expiresAt: new Date(Date.now() + 10 * 3_600_000) } });
  await call('GET', '/bookings?as=customer', tok.cust);
  await call('GET', '/bookings?as=customer', tok.cust);
  const rem = await ofType(tok.cust, 'PAYMENT_REMINDER');
  ok(rem.length === 1 && rem[0].title.includes('Reminder job A') && rem[0].title.includes('10 hours'), 'a booking due to lapse within a day triggers one payment reminder', JSON.stringify(rem));
  ok(await emailed(ids.cust, 'PAYMENT_REMINDER'), 'and it is emailed');
  ok(!rem.some((n) => n.title.includes('Reminder job B')), 'a booking with plenty of time left is not reminded yet');
  ok((await call('POST', `/bookings/${unpaidA.id}/pay`, tok.cust)).status === 200, 'paying afterwards still works');

  // ---------------------------------------------------------------- the "bidding closed" reminder
  const req2 = (await call('POST', '/requirements', tok.cust, { categoryId: dj.id, title: 'DJ reminder test', eventDate: inDays(20), pinCode: '411045', biddingEndsAt: inDays(5) })).json.id;
  await call('PUT', `/requirements/${req2}/bid`, tok.vb, { amount: 20000 });
  await prisma.serviceRequirement.update({ where: { id: req2 }, data: { biddingEndsAt: new Date(Date.now() - 3_600_000) } });
  await call('GET', '/requirements/mine', tok.cust);
  await call('GET', '/requirements/mine', tok.cust);
  const closedNotes = await ofType(tok.cust, 'BIDDING_CLOSED');
  ok(closedNotes.length === 1 && closedNotes[0].body.includes('within 3 days'), 'when bidding closes with bids waiting, the poster is reminded exactly once', JSON.stringify(closedNotes));
  ok(await emailed(ids.cust, 'BIDDING_CLOSED'), 'and it is emailed');
  await prisma.serviceRequirement.update({ where: { id: req2 }, data: { biddingEndsAt: new Date(Date.now() - 5 * 86_400_000) } });
  await call('GET', '/requirements/mine', tok.cust);
  ok((await ofType(tok.cust, 'REQUEST_EXPIRED')).length === 1 && (await ofType(tok.vb, 'REQUEST_ENDED')).length === 1, 'when it expires, the poster and the bidder are told');

  // ---------------------------------------------------------------- the inbox
  const list = await inbox(tok.va);
  ok(list.unread > 0 && list.notifications.length > 5, 'the inbox lists notifications newest first with an unread count');
  ok(list.notifications.every((n, i, a) => i === 0 || a[i - 1].createdAt >= n.createdAt), 'newest first');
  const unread = (await call('GET', '/notifications/unread-count', tok.va)).json.unread;
  ok(unread === list.unread, 'the cheap unread count agrees');
  const one = list.notifications.find((n) => !n.readAt);
  ok((await call('POST', '/notifications/read', tok.va, { ids: [one.id] })).status === 204 && (await call('GET', '/notifications/unread-count', tok.va)).json.unread === unread - 1, 'mark one as read');
  ok((await call('POST', '/notifications/read', tok.cust, { ids: [list.notifications[0].id] })).status === 204 && (await call('GET', '/notifications/unread-count', tok.va)).json.unread === unread - 1, "someone else cannot mark my notifications read");
  ok((await call('POST', '/notifications/read', tok.va, { all: true })).status === 204 && (await call('GET', '/notifications/unread-count', tok.va)).json.unread === 0, 'mark all as read');
  ok((await call('POST', '/notifications/read', tok.va, {})).status === 400, 'a bad body is a 400');
  ok(!JSON.stringify(list).includes(emails[0]) && !JSON.stringify(list).includes('userId'), 'no emails or internal ids in the inbox payload');
  ok((await inbox(tok.vc)).notifications.every((n) => !n.title.includes('DJ for a notification test')), "an unrelated vendor's inbox has nothing from other people's deals");
} finally {
  await restoreRules();
  await prisma.notification.deleteMany({ where: { userId: saUser.id, createdAt: { gte: started }, type: { startsWith: 'ADMIN_' } } });
  await prisma.notification.deleteMany({ where: { userId: saUser.id, createdAt: { gte: started } } });
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: before.payments.flagOn });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
