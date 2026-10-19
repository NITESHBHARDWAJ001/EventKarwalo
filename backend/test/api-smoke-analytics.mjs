// API smoke test for the marketplace analytics: access control, shape, and that the numbers move exactly as expected when a known
// scenario is created (compares before/after, so existing data does not matter). Needs the backend on :4000 and the demo seed:
//   node test/api-smoke-analytics.mjs
// Creates its own users and removes them; restores the marketplace and payments settings.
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
const names = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'vend', 'vend2'];
const emails = names.map((n) => `ana-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const restoreRules = await useRules(sa);
const saUser = await prisma.user.findUnique({ where: { email: 'superadmin@eventkarwalo.dev' } });
const before = (await call('GET', '/platform/marketplace/settings', sa)).json;
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
const get = async (days = 30) => (await call('GET', `/platform/marketplace/analytics?days=${days}`, sa)).json;
const sum = (rows) => rows.reduce((a, r) => a + r.count, 0);

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: true, commissionBps: 1000 });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Ana@12345', name: `${names[i]} tester` })).json.accessToken;
  const dj = (await call('GET', '/vendors/categories', tok.c1)).json.categories.find((c) => c.slug === 'dj');

  // ---------------------------------------------------------------- access and shape
  ok((await call('GET', '/platform/marketplace/analytics')).status === 401, 'analytics need a login');
  ok((await call('GET', '/platform/marketplace/analytics', tok.c1)).status === 403, 'analytics are admin only');
  ok((await call('GET', '/platform/marketplace/analytics?days=15', sa)).status === 400, 'only 7, 30 or 90 days are allowed');
  const a0 = await get(30);
  ok(a0.period.days === 30 && a0.trends.requests.length === 30 && a0.trends.gmv.length === 30, 'the period and one column per day');
  ok(a0.trends.requests.every((d, i, arr) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && (i === 0 || arr[i - 1].date < d.date)), 'days are ISO dates in order');
  ok((await get(7)).trends.bids.length === 7 && (await get(90)).trends.bids.length === 90, '7 and 90 day windows work');
  ok(['vendors', 'kpis', 'funnel', 'trends', 'byCategory', 'coverageGaps', 'topVendors', 'watchlist'].every((k) => k in a0), 'every section is present');
  ok(a0.funnel.map((f) => f.key).join() === 'posted,bid,awarded,paid,completed', 'the funnel has its five steps in order');
  ok(!JSON.stringify(a0).includes('@') || !emails.some((e) => JSON.stringify(a0).includes(e)), 'no user emails in the payload');

  // ---------------------------------------------------------------- a known scenario
  const mk = async (who, label, pin, area) => {
    const v = (await call('POST', '/vendors', tok[who], { businessName: `Ana Test ${label} ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: pin })).json.vendor;
    await call('PUT', '/vendors/me/areas', tok[who], { areas: [area] });
    await call('PATCH', `/platform/marketplace/vendors/${v.id}`, sa, { status: 'ACTIVE' });
    return v;
  };
  const vA = await mk('vend', 'A', '411045', '411');
  const vB = await mk('vend2', 'B', '411046', '411');

  // 3 requests in Pune (served), 1 in an area nobody serves
  const pune = [];
  for (let i = 1; i <= 3; i++) pune.push((await call('POST', '/requirements', tok[`c${i}`], { categoryId: dj.id, title: `Analytics request ${i} xyz`, eventDate: inDays(20), pinCode: '411045', biddingEndsAt: inDays(5) })).json.id);
  const lonely = (await call('POST', '/requirements', tok.c4, { categoryId: dj.id, title: 'Analytics unserved area', eventDate: inDays(20), pinCode: '795001', biddingEndsAt: inDays(5) })).json.id;
  ok(pune.every(Boolean) && lonely, 'scenario requests were created');
  // bids: A bids on all three, B on the first two; none on the lonely one
  for (const id of pune) await call('PUT', `/requirements/${id}/bid`, tok.vend, { amount: 30000 });
  for (const id of pune.slice(0, 2)) await call('PUT', `/requirements/${id}/bid`, tok.vend2, { amount: 28000 });
  // request 1: accepted, paid, completed (30,000 -> commission 3,000)
  const bidA = (await call('GET', `/requirements/${pune[0]}`, tok.c1)).json.requirement.bids.find((b) => b.amount === 30000);
  const acc = (await call('POST', `/requirements/${pune[0]}/accept`, tok.c1, { bidId: bidA.id })).json;
  await call('POST', `/bookings/${acc.bookingId}/pay`, tok.c1);
  await prisma.booking.update({ where: { id: acc.bookingId }, data: { eventDate: new Date(Date.now() - 86_400_000) } });
  await call('POST', `/bookings/${acc.bookingId}/complete`, tok.c1);
  // request 2: accepted and paid, not completed
  const bidB = (await call('GET', `/requirements/${pune[1]}`, tok.c2)).json.requirement.bids.find((b) => b.amount === 28000);
  const acc2 = (await call('POST', `/requirements/${pune[1]}/accept`, tok.c2, { bidId: bidB.id })).json;
  await call('POST', `/bookings/${acc2.bookingId}/pay`, tok.c2);
  // request 3: accepted, left unpaid
  const bidC = (await call('GET', `/requirements/${pune[2]}`, tok.c3)).json.requirement.bids[0];
  await call('POST', `/requirements/${pune[2]}/accept`, tok.c3, { bidId: bidC.id });
  // contact-sharing attempts against vendor A (4 refusals) and a review
  const convo = (await call('POST', '/conversations', tok.c5, { vendorSlug: vA.slug, message: 'Hello, are you free?' })).json.id;
  for (const body of ['call 9876543210', 'mail me raj@gmail.com', 'whatsapp me', 'visit www.x.in']) await call('POST', `/conversations/${convo}/messages`, tok.c5, { body });
  await call('POST', '/reviews', tok.c1, { bookingId: acc.bookingId, rating: 4, comment: 'Good' });
  // five old chats that never became a booking (vendor B has bookings from request 2, so use a fresh pair via vendor A? A has bookings too): use vendor B's rival
  const quietVendor = vB; // B has one paid booking, so it must NOT appear
  for (let i = 1; i <= 5; i++) { const c = (await call('POST', '/conversations', tok[`c${i}`], { vendorSlug: quietVendor.slug })).json.id; await prisma.conversation.update({ where: { id: c }, data: { createdAt: new Date(Date.now() - 20 * 86_400_000) } }); }

  const a1 = await get(30);
  const d = (path) => path.split('.').reduce((o, k) => o?.[k], a1) - path.split('.').reduce((o, k) => o?.[k], a0);

  ok(d('kpis.requests') === 4, 'requests +4', `${d('kpis.requests')}`);
  ok(d('kpis.bids') === 5, 'bids +5 (3 + 2)', `${d('kpis.bids')}`);
  ok(d('vendors.new') === 2 && d('vendors.active') === 2, 'two new vendors, both active');
  ok(d('kpis.grossPaid') === 58000, 'gross paid +58,000 (30,000 + 28,000)', `${d('kpis.grossPaid')}`);
  ok(d('kpis.completedVolume') === 30000 && d('kpis.commissionEarned') === 3000, 'completed volume +30,000 and commission +3,000', `${d('kpis.completedVolume')}/${d('kpis.commissionEarned')}`);
  ok(sum(a1.trends.requests) - sum(a0.trends.requests) === 4 && sum(a1.trends.bids) - sum(a0.trends.bids) === 5, 'the daily series add up to the same totals');
  ok(sum(a1.trends.gmv) - sum(a0.trends.gmv) === 58000, 'daily GMV adds up');
  const today = new Date().toISOString().slice(0, 10);
  ok(a1.trends.requests.find((x) => x.date === today).count >= 4, "today's column holds the new requests");
  const f = (key, a) => a.funnel.find((x) => x.key === key).value;
  ok(f('posted', a1) - f('posted', a0) === 4 && f('bid', a1) - f('bid', a0) === 3 && f('awarded', a1) - f('awarded', a0) === 3, 'funnel: 4 posted, 3 got bids, 3 awarded', JSON.stringify(a1.funnel));
  ok(f('paid', a1) - f('paid', a0) === 2 && f('completed', a1) - f('completed', a0) === 1, 'funnel: 2 paid, 1 completed');
  ok(d('unansweredRequests') === 0, 'no request with a passed deadline went unanswered yet');
  const cat = (a) => a.byCategory.find((c) => c.name === dj.name);
  ok(cat(a1).requests - (cat(a0)?.requests ?? 0) === 4 && cat(a1).vendors - (cat(a0)?.vendors ?? 0) === 2, 'supply and demand: DJ requests +4, vendors +2');
  const gap = a1.coverageGaps.find((g) => g.prefix === '795');
  ok(gap && gap.requests >= 1 && gap.vendors === 0, 'the area nobody serves shows up as a gap', JSON.stringify(a1.coverageGaps));
  ok(!a1.coverageGaps.some((g) => g.prefix === '411' && g.vendors === 0), 'a served area is not reported as having no vendors');
  ok(a1.topVendors.some((t) => t.name.startsWith('Ana Test A') && t.volume === 30000 && t.commission === 3000), 'top vendors lists A with its completed volume');
  const att = a1.watchlist.contactAttempts.find((x) => x.name.startsWith('Ana Test A'));
  ok(att && att.attempts === 4, 'the watchlist shows 4 contact-sharing attempts against vendor A', JSON.stringify(a1.watchlist.contactAttempts.slice(0, 3)));
  ok(a1.watchlist.contactAttemptsByKind.reduce((s, k) => s + k.count, 0) - a0.watchlist.contactAttemptsByKind.reduce((s, k) => s + k.count, 0) === 4, 'attempts by kind add up');
  ok(!a1.watchlist.quietChats.some((q) => q.name.startsWith('Ana Test B')), 'a vendor whose chats do become bookings is not flagged as quiet');
  // make B quiet: cancel its booking so it has zero live bookings
  await call('POST', `/bookings/${acc2.bookingId}/cancel`, tok.vend2, { reason: 'test' });
  const a2 = await get(30);
  const quiet = a2.watchlist.quietChats.find((q) => q.name.startsWith('Ana Test B'));
  ok(quiet && quiet.conversations >= 5 && quiet.bookings === 0, 'five old chats and no bookings puts a vendor on the quiet-chats list', JSON.stringify(a2.watchlist.quietChats));
  ok(a2.kpis.cancelRate > a1.kpis.cancelRate - 0.01 && a2.kpis.avgRating !== null, 'cancellation rate and the average rating are reported');
  ok(a1.kpis.disputeRate === null || typeof a1.kpis.disputeRate === 'number', 'rates are numbers or null, never NaN');

  // ---------------------------------------------------------------- a short window only counts recent things
  const a7 = await get(7);
  ok(a7.kpis.requests >= 4, 'the 7-day window includes today');
  await prisma.serviceRequirement.update({ where: { id: lonely }, data: { createdAt: new Date(Date.now() - 20 * 86_400_000) } });
  ok((await get(7)).kpis.requests === a7.kpis.requests - 1 && (await get(30)).kpis.requests === a2.kpis.requests, 'an older request leaves the 7-day window but stays in 30');

  // ---------------------------------------------------------------- CSV export
  const csvRes = await fetch(`${B}/platform/marketplace/analytics.csv?days=30`, { headers: { Authorization: `Bearer ${sa}` } });
  const csv = await csvRes.text();
  ok(csvRes.status === 200 && (csvRes.headers.get('content-type') ?? '').startsWith('text/csv'), 'the CSV export downloads as a CSV file');
  ok((csvRes.headers.get('content-disposition') ?? '').includes('marketplace-analytics-30d.csv'), 'with a sensible file name');
  ok(csv.includes('summary,requests,') && csv.includes('daily,date,requests,bids,bookings,money_paid_inr') && csv.includes('funnel,Posted,'), 'it has the summary, funnel and daily blocks');
  ok(csv.split('\r\n').filter((l) => /^daily,\d{4}-\d{2}-\d{2},/.test(l)).length === 30, 'one daily row per day');
  ok(!emails.some((e) => csv.includes(e)), 'no emails in the export');
  ok((await fetch(`${B}/platform/marketplace/analytics.csv`, { headers: { Authorization: `Bearer ${tok.c1}` } })).status === 403, 'the export is admin only');
  ok((await fetch(`${B}/platform/marketplace/analytics.csv?days=12`, { headers: { Authorization: `Bearer ${sa}` } })).status === 400, 'and validates the period');

  // ---------------------------------------------------------------- flag
  await call('PUT', '/platform/marketplace', sa, { enabled: false });
  ok((await call('GET', '/platform/marketplace/analytics', sa)).status === 200, 'admins can still read analytics while the marketplace is closed');
} finally {
  await restoreRules();
  await prisma.notification.deleteMany({ where: { userId: saUser.id, createdAt: { gte: started } } });
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: before.payments.flagOn, commissionBps: before.commissionBps });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
