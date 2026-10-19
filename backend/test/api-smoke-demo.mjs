// Checks that the demo marketplace data (npm run prisma:seed:vendors, then prisma:seed:marketplace) has every state it promises,
// as each demo person sees it through the API. Read-only. If the demo data is not loaded it says so and passes:  node test/api-smoke-demo.mjs
const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const login = async (email, password = 'EventKarwalo@123') => (await call('POST', '/auth/login', null, { email, password })).json.accessToken;

const probe = await call('POST', '/auth/login', null, { email: 'asha@customers.dev', password: 'EventKarwalo@123' });
if (probe.status !== 200) { console.log('Demo marketplace data is not loaded (run: npm run prisma:seed:vendors && npm run prisma:seed:marketplace). Nothing to check.'); process.exit(0); }

const asha = probe.json.accessToken, rohit = await login('rohit@customers.dev'), neha = await login('neha@customers.dev');
const lens = await login('lens@vendors.dev'), groove = await login('groove@vendors.dev'), spice = await login('spice@vendors.dev'), nightowl = await login('nightowl@vendors.dev');
const sa = await login('superadmin@eventkarwalo.dev');

// ---------------------------------------------------------------- the marketplace is open with a real catalogue
ok((await call('GET', '/public/marketplace')).json.enabled === true, 'marketplace is switched on');
const dir = (await call('GET', '/public/vendors?pageSize=50')).json;
ok(dir.total >= 8, 'the directory has the demo vendors', `${dir.total}`);
const byRating = (await call('GET', '/public/vendors?sort=rating&pageSize=50')).json.vendors;
ok(byRating[0].ratingCount >= 3 && byRating[0].ratingAvg >= 4.5, 'top rated: a track record beats a single 5-star review', JSON.stringify(byRating[0]));
const page = (await call('GET', '/public/vendors/lens-light-studio')).json.vendor;
ok(page.portfolio.length >= 3 && page.packages.length >= 2 && page.areas.length >= 1, 'a full profile has photos, packages and areas');
const rev = (await call('GET', '/public/vendors/lens-light-studio/reviews')).json;
ok(rev.summary.count >= 4 && rev.reviews.some((r) => r.vendorReply), 'it has reviews, and the vendor replied to some', JSON.stringify(rev.summary));
ok(!(await call('GET', '/public/vendors/shamiyana-co')).json.vendor, 'a hidden vendor is not public');
ok(!(await call('GET', '/public/vendors/fresh-start-anchors')).json.vendor, 'a vendor awaiting approval is not public');

// ---------------------------------------------------------------- Asha: the customer with everything
const reqs = (await call('GET', '/requirements/mine', asha)).json.requirements;
const title = (t) => reqs.find((r) => r.title.includes(t));
ok(reqs.length === 4, 'Asha has four requests', `${reqs.length}`);
ok(title('sangeet').status === 'OPEN' && title('sangeet').bidCount === 2 && title('sangeet').lowestBid === 24000, 'sangeet DJ: open, two quotes, lowest 24,000', JSON.stringify(title('sangeet')));
ok(title('college annual fest').bidCount === 1, 'photographer request: one quote');
ok(title('housewarming').status === 'AWARDED', 'caterer request was awarded');
ok(title('Stage decor').bidCount === 0 && title('Stage decor').status === 'OPEN', 'decor request: open with no bids (no vendor in the area)');
const detail = (await call('GET', `/requirements/${title('sangeet').id}`, asha)).json.requirement;
ok(detail.matchedVendors === 2 && detail.bids.length === 2 && detail.bids.every((b) => b.vendor.ratingCount >= 1), 'quotes show the vendors reviews', JSON.stringify(detail.bids.map((b) => b.vendor)));
const groove0 = detail.bids.find((b) => b.vendor.slug === 'groove-theory-djs');
ok(groove0.amount === 29000 && groove0.revisions === 1, 'one bid was revised downward');
ok(groove0.details.items.length === 3 && groove0.details.schedule.length === 3 && groove0.details.discount === 3000, 'and it is an itemised quotation with its own payment schedule', JSON.stringify(groove0.details));

const bk = (await call('GET', '/bookings?as=customer', asha)).json.bookings;
const st = (s) => bk.filter((b) => b.status === s);
ok(st('AWAITING_PAYMENT').length === 1 && st('AWAITING_PAYMENT')[0].title === 'Office party DJ', 'one booking waits for her payment');
ok(st('OFFERED').length === 1 && st('OFFERED')[0].vendor.slug === 'groove-theory-djs', 'one offer waits for her answer');
const conf = st('CONFIRMED')[0];
ok(st('CONFIRMED').length === 1 && conf.title.includes('housewarming') && conf.paid === 13000 && conf.nextPayment?.amount === 26000, 'one booking has its advance paid, with two payments still ahead', JSON.stringify(conf));
ok(st('COMPLETED').length === 1 && st('COMPLETED')[0].review?.rating === 5, 'one finished job, already reviewed');
const unread = (await call('GET', '/conversations?as=customer', asha)).json.conversations;
ok(unread.length === 5 && unread.filter((c) => c.unread).length >= 3, 'five chats, most of them unread (opening a chat marks it read)', `${unread.length}/${unread.filter((c) => c.unread).length}`);
ok((await call('GET', '/vendors/saved', asha)).json.vendors.length === 3, 'three saved vendors');

// ---------------------------------------------------------------- Rohit and Neha
ok((await call('GET', '/bookings?as=customer', rohit)).json.bookings.some((b) => b.status === 'DISPUTED'), 'Rohit has a booking in dispute');
ok((await call('GET', '/requirements/mine', rohit)).json.requirements.filter((r) => r.status === 'OPEN' && r.bidCount === 0).length >= 2, 'Rohit has open requests with no bids yet');
ok((await call('GET', '/requirements/mine', neha)).json.requirements.length === 0 && (await call('GET', '/bookings?as=customer', neha)).json.bookings.length === 0, 'Neha is brand new: no requests or bookings');

// ---------------------------------------------------------------- vendors
const leads = (await call('GET', '/requirements/leads', lens)).json.leads;
ok(leads.length === 2 && leads.some((l) => l.myBid) && leads.some((l) => !l.myBid), 'Lens has two leads: one with a bid, one without', JSON.stringify(leads.map((l) => l.title)));
const earn = (await call('GET', '/vendors/me/earnings', lens)).json;
ok(earn.totals.paidOut > 0 && earn.totals.onItsWay > 0 && earn.payoutAccount, 'Lens has been paid, has money on its way, and payout details', JSON.stringify(earn.totals));
const gLeads = (await call('GET', '/requirements/leads', groove)).json.leads;
ok(gLeads.some((l) => l.title.includes('sangeet') && l.myBid?.amount === 29000), 'Groove sees the DJ request with its own revised bid');
ok((await call('GET', '/requirements/leads', nightowl)).json.leads.some((l) => l.title.includes('sangeet')), 'Night Owl competes on the same request');
const se = (await call('GET', '/vendors/me/earnings', spice)).json;
ok(se.payoutAccount == null && se.totals.held > 0, 'Spice has a job held and no payout details (shows the reminder)', JSON.stringify(se.totals));
const cal = (await call('GET', '/vendors/me/availability', lens)).json;
ok(cal.blocked.length >= 2, 'Lens has days blocked');

// ---------------------------------------------------------------- verification
ok((await call('GET', '/vendors/me/kyc', lens)).json.status === 'APPROVED' && (await call('GET', '/vendors/me/kyc', groove)).json.status === 'APPROVED', 'the busy vendors are verified');
const beatsToken = await login('beats@vendors.dev');
const beatsKyc = (await call('GET', '/vendors/me/kyc', beatsToken)).json;
ok(beatsKyc.status === 'CHANGES_REQUESTED' && /address proof/.test(beatsKyc.kyc.reviewNote), 'Beats was sent back with a note', JSON.stringify(beatsKyc.kyc));
const queue = (await call('GET', '/platform/marketplace/kyc?status=SUBMITTED', sa)).json.items;
ok(queue.some((i) => i.slug === 'fresh-start-anchors'), 'admin: one verification waits for review', JSON.stringify(queue));

// ---------------------------------------------------------------- admin
const mk = (await call('GET', '/platform/marketplace', sa)).json;
ok(mk.counts.PENDING >= 1 && mk.reportsOpen >= 1, 'admin: a vendor to approve and an open report', JSON.stringify(mk));
const ov = (await call('GET', '/platform/overview', sa)).json;
ok(ov.attention.find((a) => a.key === 'disputes').count >= 1 && ov.attention.find((a) => a.key === 'payouts').count >= 1, 'admin: a dispute and payouts waiting', JSON.stringify(ov.attention));
ok(ov.marketplace.completedVolume > 0 && ov.marketplace.commissionEarned > 0, 'admin: money has flowed (volume and commission)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
