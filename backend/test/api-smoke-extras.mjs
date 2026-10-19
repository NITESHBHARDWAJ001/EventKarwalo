// API smoke test for the vendor-flow extras: payout details + earnings, availability calendar, saved vendors, reports, request coverage/edit,
// package requests, booking detail/receipt. Needs the backend on :4000 and the demo seed:  node test/api-smoke-extras.mjs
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
const stamp = Date.now();
const names = ['cust', 'vend', 'other', 'rival'];
const emails = names.map((n) => `extras-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const restoreRules = await useRules(sa);
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const settingsBefore = (await call('GET', '/platform/marketplace/settings', sa)).json;
const inDays = (d, h = 0) => new Date(Date.now() + d * 86_400_000 + h * 3_600_000).toISOString();
// The calendar day (in IST) an instant falls on, as YYYY-MM-DD
const istDate = (iso) => new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: true });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Extras@12345', name: `${names[i]} tester` })).json.accessToken;
  const dj = (await call('GET', '/vendors/categories', tok.cust)).json.categories.find((c) => c.slug === 'dj');
  const mk = async (who, label) => {
    const v = (await call('POST', '/vendors', tok[who], { businessName: `Extras ${label} ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: '411045' })).json.vendor;
    await call('PUT', '/vendors/me/areas', tok[who], { areas: [{ type: 'PIN_PREFIX', value: '411' }] });
    await call('PATCH', `/platform/marketplace/vendors/${v.id}`, sa, { status: 'ACTIVE' });
    return v;
  };
  const vendor = await mk('vend', 'Main');
  const rival = await mk('rival', 'Rival');

  // ---------------------------------------------------------------- owner endpoints need a vendor
  ok((await call('GET', '/vendors/me/earnings', null)).status === 401, 'earnings need a login');
  ok((await call('GET', '/vendors/me/earnings', tok.other)).status === 404, 'a non-vendor has no earnings');
  ok((await call('GET', '/vendors/me/availability', tok.other)).status === 404, 'a non-vendor has no calendar');
  ok((await call('GET', '/vendors/me/preview', tok.other)).status === 404, 'a non-vendor has no preview');

  // ---------------------------------------------------------------- preview of own page
  let r = await call('GET', '/vendors/me/preview', tok.vend);
  ok(r.status === 200 && r.json.vendor?.slug === vendor.slug, 'owner can preview their page', r.text.slice(0, 160));
  ok((await call('GET', `/platform/marketplace/vendors/${vendor.id}/preview`, sa)).status === 200, 'admin can preview a vendor page');
  ok((await call('GET', `/platform/marketplace/vendors/${vendor.id}/preview`, tok.cust)).status === 403, 'a customer cannot use the admin preview');

  // ---------------------------------------------------------------- payout account
  ok((await call('GET', '/vendors/me/payout-account', tok.vend)).json.account == null, 'no payout details yet');
  for (const [label, body] of [
    ['UPI without @', { method: 'UPI', holderName: 'Asha Rao', upiId: 'asharao' }],
    ['short bank account', { method: 'BANK', holderName: 'Asha Rao', accountNumber: '12345', ifsc: 'HDFC0001234' }],
    ['bad IFSC', { method: 'BANK', holderName: 'Asha Rao', accountNumber: '123456789012', ifsc: 'HDFC1001234' }],
    ['no holder name', { method: 'UPI', holderName: '', upiId: 'asha@okaxis' }],
    ['unknown method', { method: 'CASH', holderName: 'Asha Rao' }],
  ]) ok((await call('PUT', '/vendors/me/payout-account', tok.vend, body)).status === 400, `rejected payout details: ${label}`);
  r = await call('PUT', '/vendors/me/payout-account', tok.vend, { method: 'UPI', holderName: 'Asha Rao', upiId: 'asha.rao@okaxis' });
  ok(r.status === 200, 'UPI payout details saved', r.text.slice(0, 160));
  const shown = (await call('GET', '/vendors/me/payout-account', tok.vend)).text;
  ok(!shown.includes('asha.rao@okaxis') && /UPI/.test(shown), 'the API only ever returns a hint, never the full UPI id', shown.slice(0, 200));
  const row = await prisma.vendorPayoutAccount.findFirst({ where: { vendor: { slug: vendor.slug } } });
  ok(row && !JSON.stringify(row).includes('asha.rao@okaxis'), 'stored encrypted, not as plain text');
  r = await call('PUT', '/vendors/me/payout-account', tok.vend, { method: 'BANK', holderName: 'Asha Rao', accountNumber: '123456789012', ifsc: 'hdfc0001234' });
  ok(r.status === 200 && /9012/.test((await call('GET', '/vendors/me/payout-account', tok.vend)).text), 'switch to bank details (IFSC upper-cased), hint shows last 4 digits');

  // ---------------------------------------------------------------- availability
  const free = inDays(30), freeDay = istDate(free), blockedDay = istDate(inDays(75));
  r = await call('GET', '/vendors/me/availability', tok.vend);
  ok(r.status === 200 && Array.isArray(r.json.blocked) && Array.isArray(r.json.jobs), 'calendar loads', r.text.slice(0, 160));
  ok((await call('PUT', '/vendors/me/availability', tok.vend, { add: [{ date: '2020-01-01' }] })).status === 400, 'cannot block a past day');
  ok((await call('PUT', '/vendors/me/availability', tok.vend, { add: [{ date: 'tomorrow' }] })).status === 400, 'bad date rejected');
  ok((await call('PUT', '/vendors/me/availability', tok.vend, { add: [{ date: blockedDay, reason: 'call 9876543210' }] })).status === 400, 'a reason cannot carry a phone number');
  r = await call('PUT', '/vendors/me/availability', tok.vend, { add: [{ date: blockedDay, reason: 'Family function' }] });
  ok(r.status === 200, 'block a day', r.text.slice(0, 160));
  await call('PUT', '/vendors/me/availability', tok.vend, { add: [{ date: blockedDay }] });
  const mine = (await call('GET', '/vendors/me/availability', tok.vend)).json.blocked;
  ok(mine.filter((d) => d.date === blockedDay).length === 1, 'blocking the same day twice keeps one entry', JSON.stringify(mine));
  const month = blockedDay.slice(0, 7);
  r = await call('GET', `/public/vendors/${vendor.slug}/availability?month=${month}`);
  ok(r.status === 200 && r.json.unavailable.includes(blockedDay), 'public calendar shows the day as taken', r.text.slice(0, 200));
  ok(!r.text.includes('Family function'), 'public calendar never shows the reason');
  ok((await call('GET', `/public/vendors/${vendor.slug}/availability?month=2026-13x`)).status === 400, 'public calendar rejects a bad month');
  ok((await call('GET', '/public/vendors/nobody-here/availability?month=2026-12')).status === 404, 'public calendar: unknown vendor is 404');

  // ---------------------------------------------------------------- requests: coverage, matching, edit
  const ev = inDays(75), evAfter = inDays(76);
  r = await call('GET', `/requirements/coverage?categoryId=${dj.id}&pin=411045`, tok.cust);
  ok(r.status === 200 && r.json.vendors >= 2, 'coverage counts vendors in the area', r.text.slice(0, 160));
  r = await call('GET', `/requirements/coverage?categoryId=${dj.id}&pin=411045&date=${encodeURIComponent(ev)}`, tok.cust);
  const onBlocked = r.json.availableOnDate;
  ok(r.status === 200 && onBlocked >= 1 && r.json.vendors >= onBlocked + 1, 'coverage on the blocked day: busy vendor counted in the area, not as available', r.text.slice(0, 160));
  const allFree = (await call('GET', `/requirements/coverage?categoryId=${dj.id}&pin=411045&date=${encodeURIComponent(inDays(82))}`, tok.cust)).json.availableOnDate;
  ok(allFree === onBlocked + 1, 'coverage drops by one when a vendor is unavailable that day', `${allFree} vs ${onBlocked}`);
  ok((await call('GET', '/requirements/coverage?categoryId=x&pin=12', tok.cust)).status === 400, 'coverage rejects a bad pin');

  const base = { categoryId: dj.id, title: 'DJ for a wedding sangeet', details: 'Evening sangeet, about 200 guests.', eventDate: ev, pinCode: '411045', city: 'Pune', guestCount: 200, budgetMin: 20000, budgetMax: 50000, biddingEndsAt: inDays(5) };
  r = await call('POST', '/requirements', tok.cust, base);
  ok(r.status === 201, 'request posted', r.text.slice(0, 160));
  const reqId = r.json.id;
  const leads = async (who) => (await call('GET', '/requirements/leads', tok[who])).json.leads?.map((l) => l.id) ?? [];
  ok(!(await leads('vend')).includes(reqId), 'the vendor who is busy that day does not get the lead');
  ok((await leads('rival')).includes(reqId), 'the free vendor does');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.vend, { amount: 30000 })).status === 404, 'the busy vendor cannot bid either');
  await call('PUT', `/requirements/${reqId}/bid`, tok.rival, { amount: 35000, note: 'Happy to play.' });
  r = await call('GET', `/requirements/${reqId}`, tok.cust);
  ok(r.status === 200 && r.json.requirement?.matchedVendors >= 1, 'poster view says how many vendors it reached', r.text.slice(0, 200));

  ok((await call('PATCH', `/requirements/${reqId}`, tok.other, { title: 'Changed by stranger' })).status === 404, 'a stranger cannot edit the request');
  ok((await call('PATCH', `/requirements/${reqId}`, tok.cust, { biddingEndsAt: inDays(2) })).status === 400, 'the deadline can only be moved later');
  ok((await call('PATCH', `/requirements/${reqId}`, tok.cust, { biddingEndsAt: inDays(45) })).status === 400, 'the deadline cannot pass the event date or 30 days');
  ok((await call('PATCH', `/requirements/${reqId}`, tok.cust, { details: 'call 9876543210 to talk' })).status === 400, 'edited details go through the contact guard');
  r = await call('PATCH', `/requirements/${reqId}`, tok.cust, { biddingEndsAt: inDays(8), budgetMax: 60000, details: 'Evening sangeet, about 250 guests.' });
  ok(r.status === 200, 'poster extends the deadline and updates details', r.text.slice(0, 160));
  const notes = await prisma.notification.findMany({ where: { user: { email: emails[3] }, type: 'REQUEST_UPDATED' } });
  ok(notes.length === 1, 'the vendor who bid is told about the change', `${notes.length}`);
  ok(!!(await call('GET', `/requirements/${reqId}`, tok.cust)).json.requirement?.editedAt, 'the request shows it was edited');

  // ---------------------------------------------------------------- saved vendors
  ok((await call('PUT', `/vendors/saved/${vendor.slug}`, null)).status === 401, 'saving needs a login');
  ok((await call('PUT', '/vendors/saved/no-such-vendor', tok.cust)).status === 404, 'cannot save an unknown vendor');
  ok((await call('PUT', `/vendors/saved/${vendor.slug}`, tok.vend)).status === 400, 'cannot save your own page');
  ok((await call('PUT', `/vendors/saved/${vendor.slug}`, tok.cust)).status === 204, 'save a vendor');
  ok((await call('PUT', `/vendors/saved/${vendor.slug}`, tok.cust)).status === 204, 'saving twice is fine');
  ok((await call('GET', '/vendors/saved/slugs', tok.cust)).json.slugs?.includes(vendor.slug), 'slugs list has it');
  ok((await call('GET', '/vendors/saved', tok.cust)).json.vendors?.length === 1, 'saved list has one vendor');
  ok((await call('GET', '/vendors/saved', tok.other)).json.vendors?.length === 0, "someone else's list is separate");
  ok((await call('DELETE', `/vendors/saved/${vendor.slug}`, tok.cust)).status === 204, 'unsave');
  ok((await call('GET', '/vendors/saved', tok.cust)).json.vendors?.length === 0, 'list is empty again');

  // ---------------------------------------------------------------- package request
  const pkg = (await call('POST', '/vendors/me/packages', tok.vend, { name: 'Wedding night', price: 25000, unit: 'PER_EVENT', includes: ['Sound', 'Lights'] })).json.package;
  const when = inDays(20), whenDay = istDate(when);
  const pr = (who, body) => call('POST', '/conversations/package-request', tok[who], { vendorSlug: vendor.slug, packageId: pkg.id, eventDate: when, ...body });
  ok((await pr('vend', {})).status === 400, 'cannot request your own package');
  ok((await pr('cust', { eventDate: inDays(0, 5) })).status === 400, 'the event must be a day away');
  ok((await pr('cust', { note: 'WhatsApp me on 9876543210' })).status === 400, 'the note goes through the contact guard');
  ok((await pr('cust', { packageId: 'nope' })).status === 404, 'unknown package is 404');
  await call('PUT', '/vendors/me/availability', tok.vend, { add: [{ date: whenDay }] });
  r = await pr('cust', {});
  ok(r.status === 409 || r.status === 400, 'refused when the vendor is busy that day', `${r.status} ${r.text.slice(0, 160)}`);
  await call('PUT', '/vendors/me/availability', tok.vend, { remove: [whenDay] });
  r = await pr('cust', { guests: 150, note: 'Please bring a mic' });
  ok(r.status === 201 && r.json.id, 'package request opens a chat', r.text.slice(0, 160));
  const convo = (await call('GET', `/conversations/${r.json.id}`, tok.vend)).json;
  ok(JSON.stringify(convo).includes('Wedding night'), 'the vendor sees the package in the first message');
  ok(await prisma.notification.count({ where: { user: { email: emails[1] }, type: 'NEW_MESSAGE' } }) > 0, 'the vendor is notified');

  // ---------------------------------------------------------------- booking: offer, pay, detail + receipt, payout reminder
  const offer = (await call('POST', '/bookings/offers', tok.vend, { conversationId: r.json.id, title: 'Wedding night', amount: 25000, eventDate: when })).json.booking;
  await call('POST', `/bookings/${offer.id}/respond`, tok.cust, { accept: true });
  await call('POST', `/bookings/${offer.id}/pay`, tok.cust);
  ok((await call('GET', `/bookings/${offer.id}`, tok.other)).status === 404, 'a stranger cannot open the booking');
  let d = await call('GET', `/bookings/${offer.id}`, tok.cust);
  ok(d.status === 200 && d.json.booking?.status === 'PAID', 'customer opens the booking', d.text.slice(0, 200));
  ok(/^EK-\d{4}-/.test(d.json.receipt?.number ?? ''), 'receipt has a number', JSON.stringify(d.json.receipt));
  ok(Array.isArray(d.json.timeline) && d.json.timeline.length >= 3, 'timeline lists the steps', JSON.stringify(d.json.timeline));
  ok(Array.isArray(d.json.payments) && d.json.payments.length >= 1 && d.json.payout == null, 'customer sees payments, not the payout');
  // a paid job on a day makes the vendor busy for new requests that day, just like a blocked day
  const cov = (await call('GET', `/requirements/coverage?categoryId=${dj.id}&pin=411045&date=${encodeURIComponent(when)}`, tok.cust)).json;
  ok(cov.vendors - cov.availableOnDate >= 1, 'coverage: a vendor with a paid job that day is not counted as free', JSON.stringify(cov));
  const sameDay = (await call('POST', '/requirements', tok.other, { ...base, title: 'DJ on a booked day', eventDate: when })).json.id;
  ok(!(await leads('vend')).includes(sameDay) && (await leads('rival')).includes(sameDay), 'a request on a day the vendor has a paid job is not shown to them', sameDay);
  d = await call('GET', `/bookings/${offer.id}`, tok.vend);
  ok(d.status === 200 && d.json.payout !== undefined && !d.json.payments, 'vendor sees the payout side, not customer payments', d.text.slice(0, 200));

  // earnings before completion: money is held
  let e = (await call('GET', '/vendors/me/earnings', tok.vend)).json;
  ok(e.totals.held === 25000 - Math.round(25000 * (e.totals.platformFees ? 0 : 0)) || e.totals.held > 0, 'earnings: paid job counts as held', JSON.stringify(e.totals));
  await prisma.booking.update({ where: { id: offer.id }, data: { eventDate: new Date(Date.now() - 86_400_000) } });
  await call('POST', `/bookings/${offer.id}/complete`, tok.cust);
  e = (await call('GET', '/vendors/me/earnings', tok.vend)).json;
  ok(e.totals.onItsWay > 0 && e.totals.held === 0, 'after completion the money is on its way', JSON.stringify(e.totals));
  ok(e.payoutAccount?.hint && !JSON.stringify(e).includes('123456789012'), 'earnings show the payout hint, never the full number');
  const sum = (await call('GET', '/vendors/me/summary', tok.vend)).json;
  ok(sum.payoutOnItsWay > 0 && typeof sum.activeBids === 'number' && typeof sum.unreadChats === 'number', 'dashboard summary has the numbers', JSON.stringify(sum));

  // admin sees the full payout details, and the look is audited
  const payoutRow = await prisma.payout.findFirst({ where: { bookingId: offer.id } });
  ok((await call('GET', `/platform/marketplace/payouts/${payoutRow.id}/account`, tok.cust)).status === 403, 'only an admin can reveal payout details');
  r = await call('GET', `/platform/marketplace/payouts/${payoutRow.id}/account`, sa);
  ok(r.status === 200 && r.json.account?.accountNumber === '123456789012' && r.json.account?.ifsc === 'HDFC0001234' && r.json.account?.holderName === 'Asha Rao', 'admin sees the full account for a payout', r.text.slice(0, 160));
  ok(await prisma.auditLog.count({ where: { action: 'payout.account_viewed', entityId: payoutRow.id } }) === 1, 'the look is in the audit log');

  // ---------------------------------------------------------------- reports
  ok((await call('POST', '/reports', null, { targetType: 'VENDOR', target: vendor.slug, reason: 'SPAM' })).status === 401, 'reporting needs a login');
  ok((await call('POST', '/reports', tok.cust, { targetType: 'VENDOR', target: vendor.slug, reason: 'BORING' })).status === 400, 'unknown reason rejected');
  ok((await call('POST', '/reports', tok.vend, { targetType: 'VENDOR', target: vendor.slug, reason: 'SPAM' })).status === 400, 'cannot report yourself');
  ok((await call('POST', '/reports', tok.cust, { targetType: 'VENDOR', target: 'nobody-here', reason: 'SPAM' })).status === 404, 'unknown target is 404');
  ok((await call('POST', '/reports', tok.other, { targetType: 'CONVERSATION', target: r0(convo), reason: 'SPAM' })).status === 404, "cannot report a chat you are not in");
  function r0(c) { return c.conversation?.id ?? c.id; }
  ok((await call('GET', '/reports/reasons', tok.cust)).json.reasons?.length === 6, 'reasons list');
  r = await call('POST', '/reports', tok.cust, { targetType: 'VENDOR', target: vendor.slug, reason: 'OFF_PLATFORM', details: 'Asked me to pay outside' });
  ok(r.status === 201, 'report a vendor', r.text.slice(0, 160));
  const dup = await call('POST', '/reports', tok.cust, { targetType: 'VENDOR', target: vendor.slug, reason: 'OFF_PLATFORM' });
  ok(dup.status === 409 || dup.status === 201, 'a second identical report is not a crash', `${dup.status}`);
  r = await call('POST', '/reports', tok.rival, { targetType: 'REQUIREMENT', target: reqId, reason: 'FAKE' });
  ok(r.status === 201, 'a vendor who can see a request can report it', r.text.slice(0, 160));
  ok((await call('GET', '/platform/marketplace/reports', tok.cust)).status === 403, 'a customer cannot read the report queue');
  const q = (await call('GET', '/platform/marketplace/reports?status=OPEN', sa)).json;
  const rep = q.reports?.find((x) => x.targetType === 'VENDOR' && x.targetId === vendor.id);
  ok(q.reports?.length >= 2 && !!rep, 'admin sees open reports', JSON.stringify(q).slice(0, 300));
  ok((await call('GET', '/platform/marketplace', sa)).json.reportsOpen >= 2, 'overview counts open reports');
  ok((await call('GET', `/platform/marketplace/reports/${rep.id}/context`, sa)).status === 200, 'admin opens report context');
  ok((await call('POST', `/platform/marketplace/reports/${rep.id}/resolve`, sa, { outcome: 'NOPE' })).status === 400, 'bad outcome rejected');
  ok((await call('POST', `/platform/marketplace/reports/${rep.id}/resolve`, sa, { outcome: 'RESOLVED', action: 'HIDE_VENDOR', note: 'Warned and hidden' })).status === 204, 'resolve and hide the vendor');
  ok((await prisma.vendorProfile.findUnique({ where: { id: vendor.id } })).status !== 'ACTIVE', 'the vendor is no longer public');
  ok((await call('POST', `/platform/marketplace/reports/${rep.id}/resolve`, sa, { outcome: 'RESOLVED' })).status >= 400, 'a report cannot be resolved twice');
  ok(await prisma.notification.count({ where: { user: { email: emails[0] }, type: 'REPORT_REVIEWED' } }) === 1, 'the reporter is told it was looked at');
  ok(await prisma.auditLog.count({ where: { action: { startsWith: 'report.' } } }) >= 1, 'report actions are audited');

  // admin request oversight
  const list = (await call('GET', '/platform/marketplace/requests?status=OPEN', sa)).json.requests;
  ok(list.some((x) => x.id === reqId && x.bids === 1), 'admin lists requests with bid counts');
  ok((await call('GET', '/platform/marketplace/requests', tok.cust)).status === 403, 'customers cannot list all requests');
  ok((await call('POST', `/platform/marketplace/requests/${reqId}/close`, sa, { reason: '' })).status === 400, 'closing needs a reason');
  ok((await call('POST', `/platform/marketplace/requests/${reqId}/close`, sa, { reason: 'Breaks the rules' })).status === 204, 'admin closes a request');
  ok((await prisma.serviceRequirement.findUnique({ where: { id: reqId } })).status === 'CLOSED', 'it is closed');

  // admin vendor list carries completeness
  const vl = (await call('GET', '/platform/marketplace/vendors', sa)).json.vendors.find((v) => v.id === rival.id);
  ok(vl && typeof vl.completeness === 'number', 'admin vendor list has a completeness score', JSON.stringify(vl).slice(0, 200));

  // names that would clash with a page under /vendors get a different address
  const clash = (await call('POST', '/vendors', tok.other, { businessName: 'Saved', categoryIds: [dj.id], basePinCode: '411045' })).json.vendor;
  ok(clash?.slug && clash.slug !== 'saved', 'a business called "Saved" does not take the /vendors/saved address', clash?.slug);

  // marketplace off hides everything
  await call('PUT', '/platform/marketplace', sa, { enabled: false });
  ok((await call('GET', '/vendors/me/earnings', tok.vend)).status === 404, 'marketplace off: earnings are 404');
  ok((await call('POST', '/reports', tok.cust, { targetType: 'VENDOR', target: rival.slug, reason: 'SPAM' })).status === 404, 'marketplace off: reports are 404');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await call('PUT', '/platform/marketplace/settings', sa, { paymentsEnabled: settingsBefore.paymentsEnabled }).catch(() => {});
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.report.deleteMany({ where: { OR: [{ reporterId: { in: ids } }] } }).catch(() => {});
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
