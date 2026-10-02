// API smoke test for shareable public forms: sharing settings, per-form colours, calculated fields, save-and-resume.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-forms.mjs
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'EventKarwalo@123' })).json.accessToken;
const prisma = new PrismaClient();

const [admin, volunteer] = await Promise.all([login('admin@siet.edu'), login('volunteer@siet.edu')]);
const org = (await call('GET', '/auth/me', admin)).json.organizations.find((o) => o.slug === 'siet').id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === 'siet-tech-fest-2026');
const base = `/organizations/${org}/events/${ev.id}/forms`;
const created = [];

const definition = {
  steps: [{ id: 's1', title: 'Your details' }],
  fields: [
    { id: 'f1', type: 'text', key: 'full_name', label: 'Full name', required: true, stepId: 's1' },
    { id: 'f2', type: 'email', key: 'email', label: 'Email', required: true, stepId: 's1' },
    { id: 'f3', type: 'number', key: 'people', label: 'How many people?', required: true, stepId: 's1', validation: { min: 1, max: 10 } },
    { id: 'f4', type: 'dropdown', key: 'meal', label: 'Meal plan', required: true, stepId: 's1', options: [{ label: 'Snacks', value: 'snacks', amount: 100 }, { label: 'Full lunch', value: 'lunch', amount: 250 }] },
    { id: 'f5', type: 'calculated', key: 'total', label: 'Total', stepId: 's1', formula: '{people} * {meal}', decimals: 2, prefix: 'Rs ' },
    { id: 'f6', type: 'password', key: 'secret', label: 'Secret', stepId: 's1' },
  ],
  submitLabel: 'Apply', successMessage: 'Thanks, we will be in touch.',
};
let r = await call('POST', base, admin, { name: 'Smoke Volunteer Application', purpose: 'GENERAL', definition });
ok(r.status === 201, 'create a general form containing a calculated field', r.text.slice(0, 200));
const form = r.json.form; created.push(form.id);
ok((await call('POST', `${base}/${form.id}/publish`, admin)).status === 200, 'publish it');

r = await call('POST', base, admin, { name: 'Bad calc', definition: { ...definition, fields: [...definition.fields, { id: 'f9', type: 'calculated', key: 'oops', label: 'Oops', stepId: 's1', formula: '{missing} + 1' }] } });
ok(r.status === 400, 'a calculation that refers to an unknown question is rejected on save', r.text.slice(0, 160));

// ------------------------------------------------------------------ sharing settings
ok((await call('PUT', `${base}/${form.id}/sharing`, volunteer, { enabled: true })).status === 403, 'a volunteer cannot change sharing');
const forms = (await call('GET', base, admin)).json.forms;
const registrationForm = forms.find((f) => f.purpose === 'REGISTRATION');
r = await call('PUT', `${base}/${registrationForm.id}/sharing`, admin, { enabled: true });
ok(r.status === 400, 'registration forms cannot get a separate public link (they are shared from the event page)', r.text.slice(0, 160));
ok((await call('GET', '/public/forms/abcdefghjk')).status === 404, 'an unknown code is a 404');
ok((await call('PUT', `${base}/${form.id}/sharing`, admin, { enabled: true, theme: { primary: 'red' } })).status === 400, 'a colour must be a 6-digit hex');

r = await call('PUT', `${base}/${form.id}/sharing`, admin, { enabled: true, allowDrafts: true, uniqueEmail: true, note: 'Volunteers only', theme: { primary: '#0A7F5A', mode: 'dark', coverImageUrl: 'https://evil.example/x.png' } });
ok(r.status === 200 && /^[a-z2-9]{10}$/.test(r.json.form.publicCode), 'enabling the link creates a 10-character unguessable code', r.text.slice(0, 200));
const code = r.json.form.publicCode;
ok(!('coverImageUrl' in r.json.form.publicSettings.theme), 'only colours, fonts and shape are accepted in a form theme (no images / CSS)', JSON.stringify(r.json.form.publicSettings.theme));

r = await call('GET', `/public/forms/${code}`);
ok(r.status === 200 && r.json.form.name === 'Smoke Volunteer Application' && r.json.form.definition.fields.length === 6, 'anyone with the link can load the form', r.text.slice(0, 160));
ok(r.json.theme.primary === '#0A7F5A' && r.json.theme.mode === 'dark' && r.json.theme.secondary, "the form's own colours are layered over the event's theme", JSON.stringify(r.json.theme));
ok(r.json.state.open === true && r.json.note === 'Volunteers only' && r.json.allowDrafts === true, 'availability, note and draft setting are reported');
ok(!/orgId|eventId|publicSettings|publicCode|createdById|"formId"|"version"/.test(JSON.stringify(r.json)), 'no internal ids or settings leak through the public form payload', JSON.stringify(Object.keys(r.json)));

r = await call('GET', '/public/events/siet-tech-fest-2026');
ok(r.json.sections.forms === true && r.json.forms.some((f) => f.code === code && f.name === 'Smoke Volunteer Application'), 'the public event page lists the shareable form', JSON.stringify(r.json.forms));
ok(!JSON.stringify(r.json.forms).includes('publicSettings') && Object.keys(r.json.forms[0]).sort().join() === 'code,description,name', 'and exposes only its name, description and code');

// ------------------------------------------------------------------ submitting (+ calculated fields)
r = await call('POST', `/public/forms/${code}/submit`, null, { data: { full_name: 'Asha', email: 'not-an-email', people: 50, meal: 'lunch' } });
ok(r.status === 422 || r.status === 400, 'invalid answers are refused with field errors', `${r.status} ${r.text.slice(0, 160)}`);
r = await call('POST', `/public/forms/${code}/submit`, null, { data: { full_name: 'Asha', email: 'asha.smoke@example.test', people: 3, meal: 'lunch', total: 1, secret: 'x' } });
ok(r.status === 201 && /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(r.json.reference), 'a valid response is accepted and returns a reference', r.text);
let subs = (await call('GET', `${base}/${form.id}/submissions`, admin)).json;
ok(subs.total === 1 && subs.items[0].data.total === 750, 'the server computed the total (3 x 250) and ignored the 1 the client sent', JSON.stringify(subs.items?.[0]?.data));
ok(subs.items[0].metadata.source === 'public-form', 'the response is tagged as coming from the public link');

r = await call('POST', `/public/forms/${code}/submit`, null, { data: { full_name: 'Asha Again', email: 'ASHA.smoke@example.test', people: 1, meal: 'snacks' } });
ok(r.status === 409 && !JSON.stringify(r.json).includes('-'), 'the same email cannot respond twice, and the earlier reference is not revealed', r.text.slice(0, 160));
r = await call('POST', `/public/forms/${code}/submit`, null, { data: { full_name: 'Bot', email: 'bot@example.test', people: 1, meal: 'snacks' }, website: 'http://spam.example' });
ok(r.status === 201, 'the honeypot pretends to succeed...');
ok((await call('GET', `${base}/${form.id}/submissions`, admin)).json.total === 1, '...but stores nothing');

// ------------------------------------------------------------------ save & resume
r = await call('POST', `/public/forms/${code}/drafts`, null, { data: { full_name: 'Ravi', email: 'ravi.smoke@example.test', people: 2, secret: 'hunter2', total: 999 } });
ok(r.status === 201 && /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(r.json.ref), 'a half-finished response can be saved for later, with only partial answers', r.text);
const resume = r.json.ref;
subs = (await call('GET', `${base}/${form.id}/submissions`, admin)).json;
ok(subs.total === 1, 'saved drafts do not appear as responses');
ok((await call('GET', base, admin)).json.forms.find((f) => f.id === form.id)._count.submissions === 1, 'nor in the form response count');
ok((await call('GET', `${base}/${form.id}/submissions/export`, admin)).text.split('\n').filter(Boolean).length === 2, 'nor in the CSV export (header + 1 row)');
const draftRow = await prisma.formSubmission.findFirst({ where: { publicRef: resume } });
ok(draftRow.status === 'DRAFT' && !('secret' in draftRow.data) && !('total' in draftRow.data), 'a draft never stores passwords or client-sent calculated values', JSON.stringify(draftRow.data));

r = await call('GET', `/public/forms/${code}/drafts/${resume}`);
ok(r.status === 200 && r.json.data.full_name === 'Ravi' && r.json.data.people === 2, 'the saved answers come back when the code is used', r.text.slice(0, 160));
r = await call('POST', `/public/forms/${code}/drafts`, null, { ref: resume, data: { full_name: 'Ravi K', email: 'ravi.smoke@example.test', people: 4 } });
ok(r.status === 201 && r.json.ref === resume, 'saving again updates the same draft (same code)');
ok((await call('GET', `/public/forms/${code}/drafts/ZZZZ-ZZZZ-ZZZZ`)).status === 404, 'a wrong resume code is a 404');
ok((await call('GET', `/public/forms/${code}/drafts/not-a-code`)).status === 404, 'a malformed resume code is a 404');

r = await call('POST', `/public/forms/${code}/submit`, null, { resumeRef: resume, data: { full_name: 'Ravi K', email: 'ravi.smoke@example.test', people: 4, meal: 'snacks' } });
ok(r.status === 201 && r.json.reference === resume, 'finishing a saved response turns that same draft into the real response', r.text);
subs = (await call('GET', `${base}/${form.id}/submissions`, admin)).json;
const ravi = subs.items.find((s) => s.publicRef === resume);
ok(subs.total === 2 && ravi.status === 'SUBMITTED' && ravi.data.total === 400, 'it now appears in responses, with the total computed (4 x 100)', JSON.stringify(ravi?.data));
ok((await call('GET', `/public/forms/${code}/drafts/${resume}`)).status === 404, 'a finished draft can no longer be resumed');

// a draft code from a different form must not work here
const other = (await call('POST', base, admin, { name: 'Smoke Other', definition })).json.form; created.push(other.id);
await call('POST', `${base}/${other.id}/publish`, admin);
const otherCode = (await call('PUT', `${base}/${other.id}/sharing`, admin, { enabled: true })).json.form.publicCode;
const otherDraft = (await call('POST', `/public/forms/${otherCode}/drafts`, null, { data: { full_name: 'Neha' } })).json.ref;
ok((await call('GET', `/public/forms/${code}/drafts/${otherDraft}`)).status === 404, "one form's resume code does not open another form's draft");

// ------------------------------------------------------------------ limits, closing date, off switch
await call('PUT', `${base}/${form.id}/sharing`, admin, { enabled: true, uniqueEmail: false, limit: 2 });
r = await call('POST', `/public/forms/${code}/submit`, null, { data: { full_name: 'Late', email: 'late@example.test', people: 1, meal: 'snacks' } });
ok(r.status === 409, 'a full form refuses more responses', r.text.slice(0, 120));
ok((await call('GET', `/public/forms/${code}`)).json.state.reason === 'full', 'and says why');
await call('PUT', `${base}/${form.id}/sharing`, admin, { enabled: true, closesAt: '2020-01-01T00:00:00Z' });
ok((await call('GET', `/public/forms/${code}`)).json.state.reason === 'closed', 'a form past its closing date reports closed');
ok((await call('POST', `/public/forms/${code}/submit`, null, { data: { full_name: 'Late', email: 'late2@example.test', people: 1, meal: 'snacks' } })).status === 409, 'and refuses responses');

await call('PUT', `${base}/${form.id}/sharing`, admin, { enabled: false });
r = await call('GET', '/public/events/siet-tech-fest-2026');
ok(!r.json.forms.some((f) => f.code === code), 'a switched-off form disappears from the event page');
ok((await call('GET', `/public/forms/${code}`)).status === 404, 'switching the link off makes it a 404');
ok((await call('POST', `/public/forms/${code}/submit`, null, { data: {} })).status === 404, '...for submitting too');
r = await call('PUT', `${base}/${form.id}/sharing`, admin, { enabled: true });
ok(r.json.form.publicCode === code, 're-enabling brings back the same link');
await call('POST', `${base}/${form.id}/unpublish`, admin);
ok((await call('GET', `/public/forms/${code}`)).status === 404, 'an unpublished form is not reachable even with the link on');

// ------------------------------------------------------------------ cleanup
for (const id of created) await prisma.form.delete({ where: { id } });
const left = await prisma.form.count({ where: { name: { startsWith: 'Smoke ' } } });
ok(left === 0, 'cleanup removed every form and response this test created', `${left}`);
await prisma.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
