// API smoke test for requirements and bidding: matching, privacy, bid revisions, accepting, deadlines, expiry and strikes.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-bids.mjs
// Creates its own users and vendors and removes them at the end; puts the marketplace flag back.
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
const names = ['poster', 'va', 'vb', 'vc', 'stranger'];
const emails = names.map((n) => `bids-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const restoreRules = await useRules(sa);
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const inDays = (d, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Bids@12345', name: `${names[i]} tester` })).json.accessToken;

  const cats = (await call('GET', '/vendors/categories', tok.poster)).json.categories;
  const dj = cats.find((c) => c.slug === 'dj'), photo = cats.find((c) => c.slug === 'photography');

  // Three vendors: A (DJ, serves 411xxx), B (DJ, serves exactly 411045 via 6 digits), C (DJ, but in Mumbai: 400xxx). Plus a photographer in Pune.
  const mk = async (who, label, catId, pin, area) => {
    const v = (await call('POST', '/vendors', tok[who], { businessName: `Bid Test ${label} ${String(stamp).slice(-4)}`, categoryIds: [catId], basePinCode: pin })).json.vendor;
    await call('PUT', '/vendors/me/areas', tok[who], { areas: [area] });
    await call('PATCH', `/platform/marketplace/vendors/${v.id}`, sa, { status: 'ACTIVE' });
    return v;
  };
  const vA = await mk('va', 'A', dj.id, '411001', '411');
  const vB = await mk('vb', 'B', dj.id, '411045', '411045');
  const vC = await mk('vc', 'C', dj.id, '400001', '400');

  // ---------------------------------------------------------------- posting
  const base = { categoryId: dj.id, title: 'DJ for college fest night', details: 'Two hours of music for a campus fest. About 400 students.', eventDate: inDays(20), pinCode: '411045', city: 'Pune', guestCount: 400, budgetMin: 20000, budgetMax: 50000, biddingEndsAt: inDays(5) };
  ok((await call('POST', '/requirements', null, base)).status === 401, 'posting needs a login');
  for (const [label, patch] of [
    ['phone in details', { details: 'call 9876543210 for details' }],
    ['event tomorrow-ish (under a day)', { eventDate: inDays(0, 5) }],
    ['bidding ends before an hour', { biddingEndsAt: inDays(0, 0.2) }],
    ['bidding longer than 30 days', { biddingEndsAt: inDays(40), eventDate: inDays(60) }],
    ['bidding ends after the event', { eventDate: inDays(3), biddingEndsAt: inDays(5) }],
    ['budget upside down', { budgetMin: 90000, budgetMax: 1000 }],
    ['bad pin', { pinCode: '41104' }],
    ['unknown category', { categoryId: 'nope' }],
    ['short title', { title: 'DJ' }],
  ]) {
    const r = await call('POST', '/requirements', tok.poster, { ...base, ...patch });
    ok(r.status === 400, `rejected: ${label}`, r.text.slice(0, 120));
  }
  let r = await call('POST', '/requirements', tok.poster, base);
  ok(r.status === 201 && r.json.id, 'requirement posted', r.text);
  const reqId = r.json.id;
  const photoReq = (await call('POST', '/requirements', tok.poster, { ...base, categoryId: photo.id, title: 'Photographer for the same fest' })).json.id;

  // ---------------------------------------------------------------- who sees it
  const leads = async (who) => (await call('GET', '/requirements/leads', tok[who])).json.leads?.map((l) => l.id) ?? [];
  ok((await leads('va')).includes(reqId), 'vendor A (DJ, area 411) sees the lead');
  ok((await leads('vb')).includes(reqId), 'vendor B (DJ, exact pin 411045) sees the lead');
  ok(!(await leads('vc')).includes(reqId), 'vendor C (DJ in another area) does not');
  ok(!(await leads('va')).includes(photoReq), 'a DJ does not see a photographer request');
  ok((await call('GET', `/requirements/leads/${reqId}`, tok.vc)).status === 404, 'vendor C cannot open it directly');
  ok((await call('GET', '/requirements/leads', tok.stranger)).status === 404, 'a non-vendor has no leads');
  ok((await call('GET', `/requirements/${reqId}`, tok.stranger)).status === 404, 'a stranger cannot open the poster view');
  ok((await call('GET', `/requirements/${reqId}`, tok.va)).status === 404, 'a vendor cannot open the poster view');
  const lead = (await call('GET', `/requirements/leads/${reqId}`, tok.va)).json.lead;
  ok(lead.postedBy === 'Poster T.' && lead.competition.count === 0 && lead.canBid === true, 'lead shows a shortened poster name, no bids yet', JSON.stringify(lead).slice(0, 200));
  ok(!JSON.stringify(lead).includes(emails[0]) && !JSON.stringify(lead).includes('posterId'), 'lead exposes no poster email or id');

  // ---------------------------------------------------------------- bidding
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.vc, { amount: 30000 })).status === 404, 'vendor C cannot bid');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.poster, { amount: 30000 })).status === 404, 'the poster cannot bid on their own request');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 0 })).status === 400, 'a bid needs a price');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 30000, note: 'pay me on raj@okaxis' })).status === 400, 'a bid note cannot carry payment details');
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 42000, note: 'Full sound and lights included.' });
  ok(r.status === 200 && r.json.bid.amount === 42000, 'vendor A bids 42,000');
  await call('PUT', `/requirements/${reqId}/bid`, tok.vb, { amount: 35000 });
  const lead2 = (await call('GET', `/requirements/leads/${reqId}`, tok.va)).json.lead;
  ok(lead2.competition.count === 2 && lead2.competition.min === 35000 && lead2.competition.max === 42000, 'A sees only count and range of all bids', JSON.stringify(lead2.competition));
  ok(!JSON.stringify(lead2).includes('Bid Test B'), "A cannot see B's identity");

  // Revisions
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 36000, note: 'Lowered, includes lights.' });
  ok(r.status === 200 && r.json.bid.amount === 36000, 'A revises the bid down to 36,000');
  await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 36000, note: 'Lowered, includes lights.' });
  const detail = (await call('GET', `/requirements/leads/${reqId}`, tok.va)).json.lead;
  ok(detail.myBid.revisions.length === 2 && detail.myBid.revisions[0].amount === 42000 && detail.myBid.revisions[1].amount === 36000, 'history keeps every price, and an identical re-submit adds nothing', JSON.stringify(detail.myBid.revisions));
  const mine = (await call('GET', '/requirements/my-bids', tok.va)).json.bids;
  ok(mine.length === 1 && mine[0].amount === 36000 && mine[0].revisions === 1, 'my-bids shows current price and revision count', JSON.stringify(mine));

  // Poster view
  const pv = (await call('GET', `/requirements/${reqId}`, tok.poster)).json.requirement;
  ok(pv.bids.length === 2 && pv.bids[0].amount === 35000 && pv.bids[1].amount === 36000, 'poster sees both bids, cheapest first', JSON.stringify(pv.bids.map((b) => b.amount)));
  ok(pv.bids[1].revisions === 1 && pv.bids[0].vendor.businessName.includes('Bid Test B'), 'poster sees vendor names and revision counts');
  ok(!JSON.stringify(pv).includes(emails[1]), "poster payload has no vendor owner email");
  const pl = (await call('GET', '/requirements/mine', tok.poster)).json.requirements.find((x) => x.id === reqId);
  ok(pl.bidCount === 2 && pl.lowestBid === 35000, 'poster list shows bid count and lowest bid', JSON.stringify(pl));

  // Withdraw and come back
  ok((await call('DELETE', `/requirements/${reqId}/bid`, tok.vb)).status === 204, 'B withdraws');
  ok((await call('GET', `/requirements/${reqId}`, tok.poster)).json.requirement.bids.length === 1, 'a withdrawn bid disappears from the poster view');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.vb, { amount: 33000 })).json.bid.status === 'ACTIVE', 'B can bid again');

  // ---------------------------------------------------------------- deadline
  await prisma.serviceRequirement.update({ where: { id: reqId }, data: { biddingEndsAt: new Date(Date.now() - 3_600_000) } });
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 20000 });
  ok(r.status === 409, 'no bids or revisions after the deadline', r.text.slice(0, 100));
  ok(!(await leads('va')).includes(reqId), 'a past-deadline request leaves the leads list');
  ok((await call('GET', `/requirements/leads/${reqId}`, tok.va)).json.lead.canBid === false, 'but the vendor can still open it, with bidding closed');

  // ---------------------------------------------------------------- accepting
  ok((await call('POST', `/requirements/${reqId}/accept`, tok.stranger, { bidId: 'x' })).status === 404, 'a stranger cannot accept');
  ok((await call('POST', `/requirements/${reqId}/accept`, tok.poster, { bidId: 'nope' })).status === 404, 'unknown bid -> 404');
  const bidB = (await call('GET', `/requirements/${reqId}`, tok.poster)).json.requirement.bids.find((b) => b.vendor.businessName.includes('Bid Test B'));
  r = await call('POST', `/requirements/${reqId}/accept`, tok.poster, { bidId: bidB.id });
  ok(r.status === 200 && r.json.conversationId, 'poster accepts B inside the grace period, and a chat is opened', r.text);
  const after = (await call('GET', `/requirements/${reqId}`, tok.poster)).json.requirement;
  ok(after.status === 'AWARDED' && after.bids.find((b) => b.id === bidB.id).status === 'ACCEPTED' && after.bids.filter((b) => b.status === 'REJECTED').length === 1, 'B accepted, A rejected, request awarded');
  const th = (await call('GET', `/conversations/${r.json.conversationId}`, tok.vb)).json;
  ok(th.messages.length === 1 && th.messages[0].body.includes('33,000'), 'the vendor finds the acceptance in chat', JSON.stringify(th.messages));
  ok((await call('POST', `/requirements/${reqId}/accept`, tok.poster, { bidId: bidB.id })).status === 409, 'cannot accept twice');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.va, { amount: 1000 })).status === 409, 'a rejected vendor cannot bid again');
  ok((await call('POST', `/requirements/${reqId}/close`, tok.poster)).status === 409, 'an awarded request cannot be closed');

  // ---------------------------------------------------------------- closing
  const closable = (await call('POST', '/requirements', tok.poster, { ...base, title: 'DJ for a second night' })).json.id;
  await call('PUT', `/requirements/${closable}/bid`, tok.va, { amount: 31000 });
  ok((await call('POST', `/requirements/${closable}/close`, tok.poster)).status === 204, 'poster closes a request');
  ok((await call('PUT', `/requirements/${closable}/bid`, tok.va, { amount: 29000 })).status === 409, 'no bidding on a closed request');
  ok((await call('GET', '/requirements/my-bids', tok.va)).json.bids.find((b) => b.requirement.id === closable).status === 'REJECTED', 'its bids are marked rejected');

  // ---------------------------------------------------------------- expiry and strikes
  const makeIgnored = async (title) => {
    const id = (await call('POST', '/requirements', tok.poster, { ...base, title })).json.id;
    if (!id) return null;
    await call('PUT', `/requirements/${id}/bid`, tok.va, { amount: 30000 });
    await prisma.serviceRequirement.update({ where: { id }, data: { biddingEndsAt: new Date(Date.now() - 4 * 86_400_000) } });
    return id;
  };
  await prisma.serviceRequirement.deleteMany({ where: { posterId: (await prisma.user.findUnique({ where: { email: emails[0] } })).id, status: 'OPEN' } });
  const ignored1 = await makeIgnored('Ignored request one');
  const list = (await call('GET', '/requirements/mine', tok.poster)).json.requirements;
  ok(list.find((x) => x.id === ignored1).status === 'EXPIRED', 'a request left alone past the grace period expires');
  const posterId = (await prisma.user.findUnique({ where: { email: emails[0] } })).id;
  ok((await prisma.marketplaceStrike.count({ where: { userId: posterId, kind: 'IGNORED_BIDS' } })) === 1, 'ignoring real bids earns a strike');
  const quiet = (await call('POST', '/requirements', tok.poster, { ...base, title: 'Nobody bid on this one' })).json.id;
  await prisma.serviceRequirement.update({ where: { id: quiet }, data: { biddingEndsAt: new Date(Date.now() - 4 * 86_400_000) } });
  await call('GET', '/requirements/mine', tok.poster);
  ok((await prisma.marketplaceStrike.count({ where: { userId: posterId } })) === 1, 'an expired request with no bids earns no strike');
  await makeIgnored('Ignored request two');
  await call('GET', '/requirements/mine', tok.poster);
  await makeIgnored('Ignored request three');
  await call('GET', '/requirements/mine', tok.poster);
  ok((await prisma.marketplaceStrike.count({ where: { userId: posterId } })) === 3, 'three strikes recorded');
  r = await call('POST', '/requirements', tok.poster, base);
  ok(r.status === 403 && r.json.error.code === 'POSTING_PAUSED', 'three strikes pause new requests', r.text.slice(0, 160));
  ok((await call('POST', '/requirements', tok.stranger, base)).status === 201, 'other people can still post');

  // ---------------------------------------------------------------- open-request cap and the flag
  await prisma.marketplaceStrike.deleteMany({ where: { userId: posterId } });
  const ids = [];
  for (let i = 0; i < 5; i++) { const x = await call('POST', '/requirements', tok.poster, { ...base, title: `Cap test number ${i + 1}` }); if (x.status === 201) ids.push(x.json.id); }
  const cap = await call('POST', '/requirements', tok.poster, { ...base, title: 'One request too many' });
  ok(cap.status === 400, 'only 5 open requests at a time', `${ids.length} created, then ${cap.status}`);
  await call('PUT', '/platform/marketplace', sa, { enabled: false });
  ok((await call('GET', '/requirements/mine', tok.poster)).status === 404, 'marketplace off: requirements are 404');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
