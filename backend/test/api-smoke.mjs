// API smoke test. Needs the backend running on :4000 and the demo seed loaded:  node test/api-smoke.mjs
// Creates and cleans up its own forms/collections. (Not picked up by `npm test`, which runs *.test.ts only.)
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });
const prisma = new PrismaClient();

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };

async function call(method, path, token, body) {
  const res = await fetch(B + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'EventKarwalo@123' })).json.accessToken;

const admin = await login('admin@siet.edu');
const manager = await login('manager@siet.edu');
const participant = await login('participant@siet.edu');
const org = (await call('GET', '/auth/me', admin)).json.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === 'siet-tech-fest-2026');
const base = `/organizations/${org}/events/${ev.id}`;

const F = (o) => ({ id: o.key, label: o.key, required: false, ...o });
const definition = {
  steps: [{ id: 's1', title: 'About you' }, { id: 's2', title: 'More' }],
  fields: [
    F({ key: 'name', label: 'Full name', type: 'text', required: true, validation: { minLength: 3 } }),
    F({ key: 'email', label: 'Email', type: 'email', required: true }),
    F({ key: 'role', label: 'I am a', type: 'radio', required: true, options: [{ label: 'Participant', value: 'participant' }, { label: 'Volunteer', value: 'volunteer' }] }),
    F({ key: 'availability', label: 'Availability', type: 'text', required: true, stepId: 's2', visibleWhen: { combinator: 'all', rules: [{ field: 'role', op: 'eq', value: 'volunteer' }] } }),
  ],
};

// --- forms
let r = await call('POST', `${base}/forms`, admin, { name: 'Registration', purpose: 'REGISTRATION', definition });
ok(r.status === 201, 'admin creates form', r.text);
const formId = r.json.form.id;
r = await call('POST', `${base}/forms`, participant, { name: 'x' });
ok(r.status === 403, 'participant cannot create form', r.status);
r = await call('PUT', `${base}/forms/${formId}`, admin, { definition: { ...definition, fields: [...definition.fields, F({ key: 'name', type: 'text' })] } });
ok(r.status === 400, 'duplicate key rejected', r.status);
r = await call('POST', `${base}/forms/${formId}/submissions`, admin, { data: { name: 'Aarav Singh' } });
ok(r.status === 400, 'cannot submit before publish', r.status);
r = await call('POST', `${base}/forms/${formId}/publish`, manager);
ok(r.status === 200 && r.json.form.version === 1 && r.json.form.status === 'PUBLISHED', 'manager publishes (v1)', r.text);

// --- submissions
r = await call('POST', `${base}/forms/${formId}/submissions`, admin, { data: { name: 'Al', email: 'bad', role: 'volunteer' } });
ok(r.status === 422 && r.json.error.details.name && r.json.error.details.email && r.json.error.details.availability, 'invalid submission -> 422 with field errors', r.text);
r = await call('POST', `${base}/forms/${formId}/submissions`, admin, { data: { name: 'Aarav Singh', email: 'Aarav@SIET.edu', role: 'participant', availability: 'ignored' } });
ok(r.status === 201 && !('availability' in r.json.submission.data) && r.json.submission.data.email === 'aarav@siet.edu', 'valid submission normalised, hidden answer dropped', r.text);
const subId = r.json.submission.id;
await call('POST', `${base}/forms/${formId}/submissions`, admin, { data: { name: 'Priya Nair', email: 'priya@siet.edu', role: 'volunteer', availability: 'Weekends' } });

r = await call('GET', `${base}/forms/${formId}/submissions?q=priya`, admin);
ok(r.status === 200 && r.json.total === 1, 'search finds 1', r.text);
r = await call('GET', `${base}/forms/${formId}/submissions?q=%25`, admin);
ok(r.json.total === 0, 'LIKE wildcard in search is escaped', r.text);
r = await call('GET', `${base}/forms/${formId}/submissions`, participant);
ok(r.status === 403, 'participant cannot list submissions', r.status);

r = await call('PATCH', `${base}/forms/${formId}/submissions/${subId}/status`, manager, { status: 'APPROVED' });
ok(r.status === 200 && r.json.submission.status === 'APPROVED', 'manager approves', r.text);
r = await call('GET', `${base}/forms/${formId}/submissions?status=APPROVED`, admin);
ok(r.json.total === 1, 'status filter', r.text);

const csvRes = await fetch(`${B}${base}/forms/${formId}/submissions/export`, { headers: { Authorization: `Bearer ${admin}` } });
const csv = await csvRes.text();
ok(csvRes.status === 200 && csv.includes('Full name') && csv.includes('aarav@siet.edu'), 'CSV export', csv.slice(0, 80));

// CSV injection guard
await call('PUT', `${base}/forms/${formId}`, admin, { definition });
r = await call('POST', `${base}/forms/${formId}/submissions`, admin, { data: { name: '=HYPERLINK("http://x")', email: 'evil@x.com', role: 'participant' } });
const csv2 = await (await fetch(`${B}${base}/forms/${formId}/submissions/export`, { headers: { Authorization: `Bearer ${admin}` } })).text();
ok(csv2.includes(`"'=HYPERLINK`), 'CSV formula injection neutralised', csv2);

// --- module off => API refuses
await call('PUT', `${base}/features`, admin, { flags: { forms_enabled: false } });
r = await call('GET', `${base}/forms`, admin);
ok(r.status === 403, 'forms API refused when module is off', r.status);
await call('PUT', `${base}/features`, admin, { flags: { forms_enabled: true } });

// --- collections
const fields = [
  F({ key: 'name', label: 'Name', type: 'text', required: true }),
  F({ key: 'college', label: 'College', type: 'text' }),
  F({ key: 'year', label: 'Year', type: 'number', validation: { min: 1, max: 5 } }),
  F({ key: 'status', label: 'Status', type: 'dropdown', options: [{ label: 'Registered', value: 'registered' }, { label: 'Confirmed', value: 'confirmed' }] }),
];
r = await call('POST', `${base}/collections`, admin, { name: 'Participants', fields });
ok(r.status === 201, 'create collection', r.text);
const cid = r.json.collection.id;
r = await call('POST', `${base}/collections`, admin, { name: 'Participants', fields });
ok(r.status === 201 && /^participants-\d+$/.test(r.json.collection.key), 'duplicate name gets a unique suffixed key', r.text);
await call('DELETE', `${base}/collections/${r.json.collection.id}`, admin);

r = await call('POST', `${base}/collections/${cid}/records/import`, admin, {
  rows: [
    { name: 'Zoya', college: 'SIET', year: 2, status: 'registered' },
    { name: 'Arjun', college: 'IIT', year: 4, status: 'confirmed' },
    { name: 'Meera', college: 'SIET', year: 3, status: 'registered' },
    { name: '', year: 9 },
  ],
});
ok(r.status === 200 && r.json.created === 3 && r.json.failed.length === 1 && r.json.failed[0].row === 4, 'import: 3 created, bad row reported', r.text);

const list = async (qs) => (await call('GET', `${base}/collections/${cid}/records?${qs}`, admin)).json;
let l = await list('sort=name&dir=asc');
ok(l.items.map((i) => i.data.name).join() === 'Arjun,Meera,Zoya', 'sort by text asc', JSON.stringify(l.items.map((i) => i.data.name)));
l = await list('sort=year&dir=desc');
ok(l.items.map((i) => i.data.year).join() === '4,3,2', 'sort by number desc', JSON.stringify(l.items.map((i) => i.data.year)));
l = await list(`filters=${encodeURIComponent(JSON.stringify([{ key: 'college', op: 'eq', value: 'SIET' }]))}`);
ok(l.total === 2, 'filter eq', l.total);
l = await list('q=arj');
ok(l.total === 1, 'search', l.total);
l = await list('pageSize=2&page=2&sort=name&dir=asc');
ok(l.items.length === 1 && l.total === 3, 'pagination', JSON.stringify(l));
r = await call('GET', `${base}/collections/${cid}/records?sort=passwd`, admin);
ok(r.status === 400, 'sort by unknown key rejected (no SQL injection surface)', r.status);
r = await call('GET', `${base}/collections/${cid}/records?filters=${encodeURIComponent(JSON.stringify([{ key: "x' OR 1=1 --", op: 'eq', value: '1' }]))}`, admin);
ok(r.status === 400, 'filter with injected key rejected', r.status);

const ids = (await list('')).items.map((i) => i.id);
r = await call('POST', `${base}/collections/${cid}/records/bulk`, manager, { action: 'set', ids, key: 'status', value: 'confirmed' });
ok(r.status === 200 && r.json.affected === 3, 'manager bulk-sets status', r.text);
r = await call('POST', `${base}/collections/${cid}/records/bulk`, manager, { action: 'set', ids, key: 'status', value: 'nonsense' });
ok(r.status === 422, 'bulk set validates option', r.status);
l = await list(`filters=${encodeURIComponent(JSON.stringify([{ key: 'status', op: 'eq', value: 'confirmed' }]))}`);
ok(l.total === 3, 'bulk update persisted', l.total);

r = await call('PATCH', `${base}/collections/${cid}/records/${ids[0]}`, admin, { data: { name: 'Renamed', year: 1 } });
ok(r.status === 200 && r.json.record.data.name === 'Renamed', 'edit record', r.text);
const exp = await (await fetch(`${B}${base}/collections/${cid}/records/export`, { headers: { Authorization: `Bearer ${admin}` } })).text();
ok(exp.includes('Renamed') && exp.split('\r\n').length === 4, 'records CSV export', exp);

r = await call('POST', `${base}/collections/${cid}/records/bulk`, admin, { action: 'delete', ids: [ids[0]] });
ok(r.status === 200 && r.json.affected === 1, 'bulk delete', r.text);
r = await call('GET', `${base}/collections`, participant);
ok(r.status === 403, 'participant cannot view collections', r.status);

// --- cross-tenant / cross-event
r = await call('GET', `/organizations/${org}/events/not-an-event/forms`, admin);
ok(r.status === 404, 'form list under a foreign event id -> 404', r.status);

// --- uploads
r = await call('POST', `/organizations/${org}/uploads/sign`, manager, { eventId: ev.id });
ok(r.status === 200 && r.json.signature && r.json.folder.includes(org) && !JSON.stringify(r.json).includes('o0Mn'), 'upload signature issued, secret not leaked', r.text);
globalThis.__sig = r.json;

// cleanup
// Approving `subId` (Phase 7) auto-issued it a QR pass; deleting the form cascades to the submission but NOT to the
// pass (QrPass.subjectId is a loose polymorphic reference, not a real FK), so it must be removed explicitly here
// or it's left behind as an orphan pointing at a deleted submission.
await prisma.qrPass.deleteMany({ where: { subjectType: 'SUBMISSION', subjectId: subId } });
await call('DELETE', `${base}/forms/${formId}`, admin);
await call('DELETE', `${base}/collections/${cid}`, admin);
await prisma.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
