// API smoke test for vendor verification (KYC): the gate on quotations, validation, how the PAN and documents are kept,
// who may see them, and the admin decision.   node test/api-smoke-kyc.mjs
// Needs the backend on :4000 and the demo seed. Creates its own users and removes them; puts the marketplace rules back afterwards.
import { createRequire } from 'node:module';
import { useRules } from './_rules.mjs';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
async function upload(path, token, kind, bytes, name, type) {
  const form = new FormData();
  form.append('kind', kind);
  form.append('file', new Blob([bytes], { type }), name);
  const res = await fetch(B + path, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
async function download(path, token) {
  const res = await fetch(B + path, { headers: { Authorization: `Bearer ${token}` } });
  return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), bytes: Buffer.from(await res.arrayBuffer()) };
}

const prisma = new PrismaClient();
const stamp = Date.now();
const names = ['cust', 'vend', 'other'];
const emails = names.map((n) => `kyc-${n}-${stamp}@test.dev`);
const sa = (await call('POST', '/auth/login', null, { email: 'superadmin@eventkarwalo.dev', password: 'EventKarwalo@123' })).json.accessToken;
const REAL = { kycRequired: true, bidVisibility: 'off', minAdvancePercent: 10, defaultAdvancePercent: 30, maxInstallments: 4, balanceDaysBeforeEvent: 7, refundTiers: [{ minDaysBefore: 14, percent: 100 }, { minDaysBefore: 7, percent: 50 }, { minDaysBefore: 0, percent: 0 }] };
const restoreRules = await useRules(sa, REAL);
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake image body for the test')]);
const PDF = Buffer.from('%PDF-1.4\n% a tiny test file\n');
const GOOD = { entityType: 'INDIVIDUAL', legalName: 'Ravi Kumar', pan: 'abcde1234f', addressLine: '12 MG Road', city: 'Pune', state: 'Maharashtra', pinCode: '411045', contactName: 'Ravi Kumar', contactPhone: '9876543210', contactEmail: 'ravi@example.com' };

try {
  await call('PUT', '/platform/marketplace', sa, { enabled: true });
  const tok = {};
  for (let i = 0; i < names.length; i++) tok[names[i]] = (await call('POST', '/auth/register', null, { email: emails[i], password: 'Kyc@12345', name: `${names[i]} tester` })).json.accessToken;
  const dj = (await call('GET', '/vendors/categories', tok.cust)).json.categories.find((c) => c.slug === 'dj');
  const vendor = (await call('POST', '/vendors', tok.vend, { businessName: `Kyc Test ${String(stamp).slice(-4)}`, categoryIds: [dj.id], basePinCode: '411045' })).json.vendor;
  await call('PATCH', `/platform/marketplace/vendors/${vendor.id}`, sa, { status: 'ACTIVE' });
  const vendorUserId = (await prisma.vendorProfile.findUnique({ where: { id: vendor.id } })).ownerId;
  const reqId = (await call('POST', '/requirements', tok.cust, { categoryId: dj.id, title: 'DJ for a sangeet', details: 'Evening sangeet for 200 guests.', eventDate: inDays(40), pinCode: '411045', city: 'Pune', guestCount: 200, budgetMin: 20000, budgetMax: 60000, biddingEndsAt: inDays(5) })).json.id;
  const convo = (await call('POST', '/conversations', tok.cust, { vendorSlug: vendor.slug, message: 'Hello, are you free?' })).json.id;
  const bid = { items: [{ name: 'DJ set', quantity: 1, unit: 'FIXED', unitPrice: 30000 }] };
  const offer = { conversationId: convo, title: 'DJ for the sangeet', eventDate: inDays(40), items: bid.items };

  // ---------------------------------------------------------------- access
  ok((await call('GET', '/vendors/me/kyc', null)).status === 401, 'verification needs a login');
  ok((await call('GET', '/vendors/me/kyc', tok.cust)).status === 404, 'a customer with no vendor profile has no verification');
  let r = await call('GET', '/vendors/me/kyc', tok.vend);
  ok(r.status === 200 && r.json.status === 'NOT_STARTED' && r.json.required === true && r.json.missing.length > 0, 'a new vendor has not started, and is told what is needed', r.text.slice(0, 160));

  // ---------------------------------------------------------------- the gate
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.vend, bid);
  ok(r.status === 403 && r.json.error.code === 'KYC_REQUIRED', 'a vendor who is not verified cannot send a quotation', r.text.slice(0, 160));
  r = await call('POST', '/bookings/offers', tok.vend, offer);
  ok(r.status === 403 && r.json.error.code === 'KYC_REQUIRED', 'nor an offer in a chat');
  ok((await call('GET', `/requirements/leads/${reqId}`, tok.vend)).json.lead?.kycApproved === false, 'the lead page tells the vendor they are not verified yet');

  // ---------------------------------------------------------------- filling in the details
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { pan: 'ABCDE12345' });
  ok(r.status === 400 && r.json.error.details?.pan, 'a PAN in the wrong shape is refused', r.text.slice(0, 160));
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { gstin: '12345' });
  ok(r.status === 400 && r.json.error.details?.gstin, 'so is a GSTIN');
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { pinCode: '41104' });
  ok(r.status === 400 && r.json.error.details?.pinCode, 'a pin code needs 6 digits');
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { contactPhone: '1234567890' });
  ok(r.status === 400 && r.json.error.details?.contactPhone, 'a mobile number must be valid');
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { contactEmail: 'not-an-email' });
  ok(r.status === 400 && r.json.error.details?.contactEmail, 'an email must be valid');
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { entityType: 'DJ' });
  ok(r.status === 400, 'an unknown business type is refused');

  r = await call('PUT', '/vendors/me/kyc', tok.vend, GOOD);
  ok(r.status === 200 && r.json.status === 'DRAFT' && r.json.kyc.panHint === 'ABXXXXXX4F', 'a good set of details is saved and the PAN shown only masked', r.text.slice(0, 200));
  ok(!r.text.includes('ABCDE1234F'), 'the full PAN is never sent back to the vendor');
  const row = await prisma.vendorKyc.findUnique({ where: { vendorId: vendor.id } });
  ok(row.panEnc && !row.panEnc.includes('ABCDE1234F') && row.panHint === 'ABXXXXXX4F', 'it is stored encrypted, with only the masked version in the clear');
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { city: 'Mumbai' });
  ok(r.json.kyc.city === 'Mumbai' && r.json.kyc.panHint === 'ABXXXXXX4F', 'a later save changes only what was sent');

  // ---------------------------------------------------------------- submitting too early
  r = await call('POST', '/vendors/me/kyc/submit', tok.vend);
  ok(r.status === 400 && r.json.error.code === 'KYC_INCOMPLETE' && r.json.error.details.missing.some((m) => /PAN card/.test(m)), 'it cannot be submitted without the documents', r.text.slice(0, 200));
  ok(r.json.error.details.missing.some((m) => /UPI or bank/.test(m)), 'or without somewhere to send the money');

  // ---------------------------------------------------------------- documents
  r = await upload('/vendors/me/kyc/documents', tok.vend, 'PAN_CARD', Buffer.from('just some text'), 'pan.png', 'image/png');
  ok(r.status === 400, 'a file that is not really an image is refused, whatever it claims to be');
  r = await upload('/vendors/me/kyc/documents', tok.vend, 'PAN_CARD', Buffer.from('MZ not a document'), 'virus.exe', 'application/x-msdownload');
  ok(r.status === 400, 'so is a file of the wrong type');
  r = await upload('/vendors/me/kyc/documents', tok.vend, 'PAN_CARD', Buffer.alloc(3 * 1024 * 1024 + 10, 1), 'big.png', 'image/png');
  ok(r.status === 400 && /3 MB/.test(r.text), 'a file over 3 MB is refused', r.text.slice(0, 140));
  r = await upload('/vendors/me/kyc/documents', tok.vend, 'SELFIE', PNG, 'a.png', 'image/png');
  ok(r.status === 400, 'an unknown kind of document is refused');
  r = await upload('/vendors/me/kyc/documents', tok.vend, 'PAN_CARD', PNG, 'my pan?.png', 'image/png');
  ok(r.status === 201 && r.json.document.fileName === 'my pan_.png', 'a real image is accepted, with a safe file name', r.text.slice(0, 160));
  const panDoc = r.json.document;
  const stored = await prisma.vendorKycDocument.findUnique({ where: { id: panDoc.id } });
  ok(!Buffer.from(stored.data).includes(PNG.subarray(8)), 'it is stored encrypted, not as the original bytes');
  const mine = await download(`/vendors/me/kyc/documents/${panDoc.id}`, tok.vend);
  ok(mine.status === 200 && mine.bytes.equals(PNG) && mine.type === 'image/png' && /no-store/.test(mine.cache), 'the vendor can get their own file back unchanged, never cached');
  ok((await download(`/vendors/me/kyc/documents/${panDoc.id}`, tok.other)).status === 404, 'another vendor cannot');
  ok((await download(`/vendors/me/kyc/documents/${panDoc.id}`, tok.cust)).status === 404, 'nor a customer');
  ok((await fetch(`${B}/vendors/me/kyc/documents/${panDoc.id}`)).status === 401, 'nor someone who is not signed in');
  r = await upload('/vendors/me/kyc/documents', tok.vend, 'PAN_CARD', PDF, 'pan.pdf', 'application/pdf');
  ok(r.status === 201 && (await prisma.vendorKycDocument.count({ where: { kyc: { vendorId: vendor.id }, kind: 'PAN_CARD' } })) === 1, 'uploading the same kind again replaces the old file');
  r = await upload('/vendors/me/kyc/documents', tok.vend, 'ADDRESS_PROOF', PDF, 'address.pdf', 'application/pdf');
  ok(r.status === 201, 'an address proof PDF is accepted');
  const addrDoc = r.json.document;
  r = await call('DELETE', `/vendors/me/kyc/documents/${addrDoc.id}`, tok.vend);
  ok(r.status === 204, 'a file can be removed while editing');
  await upload('/vendors/me/kyc/documents', tok.vend, 'ADDRESS_PROOF', PDF, 'address.pdf', 'application/pdf');

  r = await call('PUT', '/vendors/me/kyc', tok.vend, { gstin: '27ABCDE1234F1Z5' });
  ok(r.status === 200 && r.json.requiredDocs.includes('GST_CERTIFICATE') && r.json.missing.some((m) => /GST/.test(m)), 'giving a GSTIN makes the GST certificate required');
  await call('PUT', '/vendors/me/kyc', tok.vend, { gstin: null });
  r = await call('PUT', '/vendors/me/kyc', tok.vend, { entityType: 'COMPANY' });
  ok(r.json.requiredDocs.includes('BUSINESS_PROOF') && r.json.missing.some((m) => /Business registration/.test(m)), 'a company also needs its registration');
  await call('PUT', '/vendors/me/kyc', tok.vend, { entityType: 'INDIVIDUAL' });

  // ---------------------------------------------------------------- submit
  r = await call('POST', '/vendors/me/kyc/submit', tok.vend);
  ok(r.status === 400 && r.json.error.details.missing.length === 1 && /UPI or bank/.test(r.json.error.details.missing[0]), 'with everything but a payout account, that is the one thing missing', r.text.slice(0, 200));
  ok((await call('PUT', '/vendors/me/payout-account', tok.vend, { method: 'UPI', holderName: 'Ravi Kumar', upiId: 'ravi@okaxis' })).status === 200, 'the vendor adds their UPI id');
  r = await call('POST', '/vendors/me/kyc/submit', tok.vend);
  ok(r.status === 200 && r.json.status === 'SUBMITTED' && r.json.editable === false, 'now it can be submitted', r.text.slice(0, 200));
  ok(await prisma.notification.count({ where: { type: 'ADMIN_KYC', title: { contains: vendor.businessName } } }) >= 1, 'the platform admins are told');
  ok((await call('PUT', '/vendors/me/kyc', tok.vend, { city: 'Delhi' })).status === 409, 'once submitted the details are locked');
  const liveDoc = await prisma.vendorKycDocument.findFirst({ where: { kyc: { vendorId: vendor.id } } });
  ok((await call('DELETE', `/vendors/me/kyc/documents/${liveDoc.id}`, tok.vend)).status === 409, 'documents are locked too');
  ok((await upload('/vendors/me/kyc/documents', tok.vend, 'PAN_CARD', PNG, 'x.png', 'image/png')).status === 409, 'no new files while it is being reviewed');
  ok((await call('POST', '/vendors/me/kyc/submit', tok.vend)).status === 409, 'and it cannot be submitted twice');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.vend, bid)).status === 403, 'being submitted is not enough to send quotations');

  // ---------------------------------------------------------------- the admin queue
  r = await call('GET', '/platform/marketplace/kyc', tok.cust);
  ok(r.status === 403, 'a customer cannot see the queue');
  ok((await call('GET', '/platform/marketplace/kyc', tok.vend)).status === 403, 'neither can a vendor');
  r = await call('GET', '/platform/marketplace/kyc?status=SUBMITTED', sa);
  const item = r.json.items?.find((i) => i.vendorId === vendor.id);
  ok(r.status === 200 && item && item.businessName === vendor.businessName && item.documents === 2, 'an admin sees it in the queue with how many files it has', r.text.slice(0, 200));
  ok((await call('GET', '/platform/marketplace/kyc?status=NOPE', sa)).status === 400, 'a made-up filter is refused');
  r = await call('GET', `/platform/marketplace/kyc/${vendor.id}`, sa);
  ok(r.status === 200 && r.json.pan === 'ABCDE1234F' && r.json.legalName === 'Ravi Kumar' && r.json.payout?.method === 'UPI', 'an admin sees the full PAN and the payout method', r.text.slice(0, 200));
  ok(await prisma.auditLog.count({ where: { action: 'kyc.viewed', entityId: vendor.id } }) >= 1, 'and looking at it is written to the audit log');
  const docs = r.json.documents;
  const adminFile = await download(`/platform/marketplace/kyc/${vendor.id}/documents/${docs.find((d) => d.kind === 'PAN_CARD').id}`, sa);
  ok(adminFile.status === 200 && adminFile.bytes.equals(PDF), 'an admin can open the documents');
  ok(await prisma.auditLog.count({ where: { action: 'kyc.document_viewed', entityId: vendor.id } }) >= 1, 'and each time is audited');
  ok((await download(`/platform/marketplace/kyc/${vendor.id}/documents/${docs[0].id}`, tok.vend)).status === 403, 'a vendor cannot use the admin address for documents');

  // ---------------------------------------------------------------- decisions
  const decide = (body) => call('POST', `/platform/marketplace/kyc/${vendor.id}/decision`, sa, body);
  ok((await decide({ decision: 'REJECT' })).status === 400, 'rejecting needs a reason');
  ok((await decide({ decision: 'REQUEST_CHANGES', note: 'ab' })).status === 400, 'and so does asking for changes');
  ok((await call('POST', `/platform/marketplace/kyc/${vendor.id}/decision`, tok.vend, { decision: 'APPROVE' })).status === 403, 'a vendor cannot approve themselves');
  r = await decide({ decision: 'REQUEST_CHANGES', note: 'The PAN card photo is blurry' });
  ok(r.status === 204, 'an admin can ask for changes');
  r = await call('GET', '/vendors/me/kyc', tok.vend);
  ok(r.json.status === 'CHANGES_REQUESTED' && r.json.editable === true && r.json.kyc.reviewNote === 'The PAN card photo is blurry', 'the vendor sees what to fix and can edit again');
  ok(await prisma.notification.count({ where: { userId: vendorUserId, type: 'KYC_DECISION', body: { contains: 'blurry' } } }) === 1, 'and is notified');
  ok((await decide({ decision: 'APPROVE' })).status === 409, 'only a submitted verification can be decided');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.vend, bid)).status === 403, 'still no quotations while changes are needed');
  ok((await upload('/vendors/me/kyc/documents', tok.vend, 'PAN_CARD', PNG, 'clear.png', 'image/png')).status === 201, 'the vendor replaces the file');
  r = await call('POST', '/vendors/me/kyc/submit', tok.vend);
  ok(r.status === 200 && r.json.status === 'SUBMITTED' && r.json.kyc.reviewNote === null, 'and submits again');
  ok((await decide({ decision: 'REJECT', note: 'The name does not match the PAN' })).status === 204, 'an admin can reject');
  r = await call('GET', '/vendors/me/kyc', tok.vend);
  ok(r.json.status === 'REJECTED' && r.json.editable === true, 'a rejected vendor may fix it and try again');
  await call('PUT', '/vendors/me/kyc', tok.vend, { legalName: 'Ravi Kumar Sharma' });
  ok((await call('GET', '/vendors/me/kyc', tok.vend)).json.status === 'DRAFT', 'editing puts it back to a draft');
  ok((await call('POST', '/vendors/me/kyc/submit', tok.vend)).json.status === 'SUBMITTED', 'and it is submitted again');

  r = await decide({ decision: 'APPROVE' });
  ok(r.status === 204, 'an admin approves');
  ok((await call('GET', '/vendors/me/kyc', tok.vend)).json.status === 'APPROVED', 'the vendor is verified');
  ok(await prisma.auditLog.count({ where: { action: 'kyc.approved', entityId: vendor.id } }) === 1, 'the decision is audited');
  ok((await call('PUT', '/vendors/me/kyc', tok.vend, { city: 'Delhi' })).status === 409, 'an approved verification cannot be edited by the vendor');
  r = await call('PUT', `/requirements/${reqId}/bid`, tok.vend, bid);
  ok(r.status === 200 || r.status === 201, 'an approved vendor can send a quotation', r.text.slice(0, 160));
  r = await call('POST', '/bookings/offers', tok.vend, offer);
  ok(r.status === 201, 'and an offer', r.text.slice(0, 160));
  ok((await call('GET', `/requirements/leads/${reqId}`, tok.vend)).json.lead?.kycApproved === true, 'the lead page agrees');

  // ---------------------------------------------------------------- the platform can switch it off
  await prisma.vendorKyc.update({ where: { vendorId: vendor.id }, data: { status: 'DRAFT' } });
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.vend, bid)).status === 403, 'put back to a draft, the gate closes again');
  ok((await call('PUT', '/platform/marketplace/settings', sa, { rules: { kycRequired: false } })).status === 200, 'an admin switches the requirement off');
  ok((await call('PUT', `/requirements/${reqId}/bid`, tok.vend, bid)).status < 300, 'and anyone may quote');
  ok((await call('GET', '/vendors/me/kyc', tok.vend)).json.required === false, 'the vendor is told it is not required');
  ok((await call('PUT', '/platform/marketplace/settings', tok.vend, { rules: { kycRequired: true } })).status === 403, 'only an admin can change the rule');
} finally {
  await restoreRules();
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
