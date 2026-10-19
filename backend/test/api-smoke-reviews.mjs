// API smoke test for reviews: only completed bookings can be reviewed, once, by the paying customer; vendor replies; public listing and
// rating; admin moderation. Needs the backend on :4000 (test payment provider) and the demo seed:  node test/api-smoke-reviews.mjs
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
const names = ['c1', 'c2', 'c3', 'vend', 'other'];
const emails = names.map((n) => `rev-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const restoreRules = await useRules(sa);
const before = (await call('GET', '/platform/marketplace/settings', sa)).json;
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: true });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Rev@12345', name: i < 3 ? `Customer ${names[i]}` : names[i] })).json.accessToken;
  const dj = (await call('GET', '/vendors/categories', tok.c1)).json.categories.find((c) => c.slug === 'dj');
  const vendor = (await call('POST', '/vendors', tok.vend, { businessName: `Review Test ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: '411045' })).json.vendor;
  await call('PATCH', `/platform/marketplace/vendors/${vendor.id}`, sa, { status: 'ACTIVE' });

  // A completed booking for a customer
  const completed = async (who, title = 'DJ night') => {
    const convo = (await call('POST', '/conversations', tok[who], { vendorSlug: vendor.slug, message: 'Hello there' })).json.id;
    const o = (await call('POST', '/bookings/offers', tok.vend, { conversationId: convo, title, amount: 10000, eventDate: inDays(5) })).json.booking;
    await call('POST', `/bookings/${o.id}/respond`, tok[who], { accept: true });
    await call('POST', `/bookings/${o.id}/pay`, tok[who]);
    await prisma.booking.update({ where: { id: o.id }, data: { eventDate: new Date(Date.now() - 86_400_000) } });
    await call('POST', `/bookings/${o.id}/complete`, tok[who]);
    return o.id;
  };
  const pending = async (who) => { // offered but not completed
    const convo = (await call('POST', '/conversations', tok[who], { vendorSlug: vendor.slug })).json.id;
    return (await call('POST', '/bookings/offers', tok.vend, { conversationId: convo, title: 'Not done', amount: 5000, eventDate: inDays(9) })).json.booking.id;
  };

  // ---------------------------------------------------------------- who may review
  const b1 = await completed('c1');
  const notDone = await pending('c2');
  ok((await call('POST', '/reviews', null, { bookingId: b1, rating: 5 })).status === 401, 'reviews need a login');
  ok((await call('POST', '/reviews', tok.c2, { bookingId: notDone, rating: 5 })).status === 409, 'cannot review a booking that is not completed');
  ok((await call('POST', '/reviews', tok.c2, { bookingId: b1, rating: 5 })).status === 404, "cannot review someone else's booking");
  ok((await call('POST', '/reviews', tok.vend, { bookingId: b1, rating: 5 })).status === 404, 'the vendor cannot review their own job');
  ok((await call('POST', '/reviews', tok.other, { bookingId: b1, rating: 5 })).status === 404, 'a stranger cannot review');
  for (const [label, body] of [['rating 0', { rating: 0 }], ['rating 6', { rating: 6 }], ['half rating', { rating: 4.5 }], ['phone in the comment', { rating: 5, comment: 'call 9876543210 for a discount' }], ['link in the comment', { rating: 5, comment: 'visit www.mysite.in' }]]) {
    ok((await call('POST', '/reviews', tok.c1, { bookingId: b1, ...body })).status === 400, `rejected: ${label}`);
  }
  const cardBefore = (await call('GET', '/bookings?as=customer', tok.c1)).json.bookings.find((x) => x.id === b1);
  ok(cardBefore.canReview === true && cardBefore.review === null, 'the completed booking offers a review');
  ok((await call('GET', '/bookings?as=customer', tok.c2)).json.bookings.find((x) => x.id === notDone).canReview === false, 'an unfinished booking does not');
  let r = await call('POST', '/reviews', tok.c1, { bookingId: b1, rating: 5, comment: 'Brilliant night, the floor was full all evening.' });
  ok(r.status === 201 && r.json.review.rating === 5, 'customer reviews a completed booking', r.text);
  ok((await call('POST', '/reviews', tok.c1, { bookingId: b1, rating: 1 })).status === 409, 'only one review per booking');
  const cardAfter = (await call('GET', '/bookings?as=customer', tok.c1)).json.bookings.find((x) => x.id === b1);
  ok(cardAfter.canReview === false && cardAfter.review.rating === 5, 'the booking now shows the review');

  // Review window
  const old = await completed('c3', 'Old job');
  await prisma.booking.update({ where: { id: old }, data: { completedAt: new Date(Date.now() - 61 * 86_400_000) } });
  ok((await call('POST', '/reviews', tok.c3, { bookingId: old, rating: 4 })).status === 409, 'reviews close 60 days after completion');
  ok((await call('GET', '/bookings?as=customer', tok.c3)).json.bookings.find((x) => x.id === old).canReview === false, 'and the booking stops offering one');

  // ---------------------------------------------------------------- rating
  let pub = (await call('GET', `/public/vendors/${vendor.slug}`)).json.vendor;
  ok(pub.ratingAvg === 5 && pub.ratingCount === 1, 'the public profile carries the average and count', JSON.stringify([pub.ratingAvg, pub.ratingCount]));
  const b2 = await completed('c2', 'Second job');
  await call('POST', '/reviews', tok.c2, { bookingId: b2, rating: 2, comment: 'Late and the sound kept cutting out.' });
  pub = (await call('GET', `/public/vendors/${vendor.slug}`)).json.vendor;
  ok(pub.ratingAvg === 3.5 && pub.ratingCount === 2, 'the average updates (5 and 2 = 3.5)', JSON.stringify([pub.ratingAvg, pub.ratingCount]));

  // ---------------------------------------------------------------- public list
  const list = (await call('GET', `/public/vendors/${vendor.slug}/reviews`)).json;
  ok(list.reviews.length === 2 && list.summary.count === 2 && list.summary.distribution[5] === 1 && list.summary.distribution[2] === 1, 'public list and rating spread', JSON.stringify(list.summary));
  ok(list.reviews[0].reviewer === 'Customer c2' || list.reviews[0].reviewer.startsWith('Customer'), 'reviewers appear by name', list.reviews[0].reviewer);
  const blob = JSON.stringify(list);
  ok(!blob.includes('@') && !blob.includes('customerId') && !blob.includes('hidden'), 'no emails or internal fields in the public list');
  ok((await call('GET', '/public/vendors/no-such-vendor/reviews')).status === 404, 'unknown vendor -> 404');
  ok((await call('GET', '/public/vendors?sort=rating')).json.vendors.some((v) => v.slug === vendor.slug && v.ratingCount === 2), 'cards carry the rating, and "top rated" sorting works');

  // ---------------------------------------------------------------- vendor reply
  const received = (await call('GET', '/reviews/received', tok.vend)).json;
  ok(received.reviews.length === 2 && received.average === 3.5, 'the vendor sees what they received');
  const lowId = received.reviews.find((x) => x.rating === 2).id;
  ok((await call('POST', `/reviews/${lowId}/reply`, tok.other, { reply: 'Sorry about that' })).status === 404, 'only the reviewed vendor can reply');
  ok((await call('POST', `/reviews/${lowId}/reply`, tok.vend, { reply: 'Call me on 9876543210 to sort it' })).status === 400, 'replies cannot share contact details');
  ok((await call('POST', `/reviews/${lowId}/reply`, tok.vend, { reply: 'Sorry about that. We have replaced the speakers since.' })).status === 200, 'the vendor replies');
  ok((await call('POST', `/reviews/${lowId}/reply`, tok.vend, { reply: 'Another reply' })).status === 409, 'one reply per review');
  ok((await call('GET', `/public/vendors/${vendor.slug}/reviews`)).json.reviews.find((x) => x.rating === 2).vendorReply.startsWith('Sorry'), 'the reply is public');

  // ---------------------------------------------------------------- moderation
  ok((await call('GET', '/platform/marketplace/reviews', tok.c1)).status === 403, 'moderation is admin only');
  ok((await call('GET', '/platform/marketplace/reviews', sa)).json.reviews.length >= 2, 'admin lists reviews');
  ok((await call('POST', `/platform/marketplace/reviews/${lowId}/hide`, sa, { hidden: true })).status === 400, 'hiding needs a reason');
  ok((await call('POST', `/platform/marketplace/reviews/${lowId}/hide`, sa, { hidden: true, reason: 'Abusive language' })).status === 204, 'admin hides a review');
  pub = (await call('GET', `/public/vendors/${vendor.slug}`)).json.vendor;
  ok(pub.ratingAvg === 5 && pub.ratingCount === 1, 'a hidden review leaves the rating', JSON.stringify([pub.ratingAvg, pub.ratingCount]));
  ok((await call('GET', `/public/vendors/${vendor.slug}/reviews`)).json.reviews.length === 1, 'and the public list');
  ok((await call('GET', '/reviews/received', tok.vend)).json.reviews.length === 1, 'and the vendor inbox');
  ok((await call('GET', '/bookings?as=customer', tok.c2)).json.bookings.find((x) => x.id === b2).review === null, "the customer's booking card no longer shows it");
  ok((await call('POST', `/platform/marketplace/reviews/${lowId}/hide`, sa, { hidden: false })).status === 204, 'admin restores it');
  pub = (await call('GET', `/public/vendors/${vendor.slug}`)).json.vendor;
  ok(pub.ratingAvg === 3.5 && pub.ratingCount === 2, 'the rating comes back');

  // ---------------------------------------------------------------- flag
  await call('PUT', '/platform/marketplace', sa, { enabled: false });
  ok((await call('GET', `/public/vendors/${vendor.slug}/reviews`)).status === 404, 'marketplace off: public reviews are 404');
  ok((await call('GET', '/reviews/received', tok.vend)).status === 404, 'marketplace off: vendor reviews are 404');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: before.payments.flagOn });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
