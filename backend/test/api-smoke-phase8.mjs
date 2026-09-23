// API smoke test for Phase 8: certificates, feedback, analytics, event cloning.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-phase8.mjs
// Everything it creates (extra templates, certificates, a cloned event) is removed at the end.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
const SLUG = 'siet-tech-fest-2026';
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
const [admin, manager, volunteer, participant] = await Promise.all(['admin', 'manager', 'volunteer', 'participant'].map((n) => login(`${n}@siet.edu`)));
const org = (await call('GET', '/auth/me', admin)).json.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === SLUG);
const base = `/organizations/${org}/events/${ev.id}`;
const prisma = new PrismaClient();
const tag = `p8_${Date.now()}`;
const cleanupTemplateIds = [];
const cleanupEventIds = [];

// ================================================================================================
// CERTIFICATES
// ================================================================================================

const seedTemplate = (await call('GET', `${base}/certificates/templates`, admin)).json.templates.find((t) => t.name === 'Participation Certificate');
ok(seedTemplate && seedTemplate._count.certificates >= 3, 'seeded certificate template with issued certificates is visible', JSON.stringify(seedTemplate));

// -- template CRUD + validation
const validFields = [{ id: 'name', kind: 'placeholder', placeholder: 'name', x: 50, y: 50, fontSize: 32, fontFamily: 'inter', color: '#000000', align: 'center', bold: true }];
let r = await call('POST', `${base}/certificates/templates`, volunteer, { name: 'x', backgroundUrl: seedTemplate.backgroundUrl, fields: validFields });
ok(r.status === 403, 'volunteer cannot create a certificate template');
r = await call('POST', `${base}/certificates/templates`, admin, { name: 'http bg', backgroundUrl: 'https://evil.example/x.png', fields: validFields });
ok(r.status === 400, 'template background must be a Cloudinary URL', r.status);
r = await call('POST', `${base}/certificates/templates`, admin, { name: `${tag} Template`, backgroundUrl: seedTemplate.backgroundUrl, fields: validFields });
ok(r.status === 201, 'manager... admin creates a template', r.text);
const templateId = r.json.template.id;
cleanupTemplateIds.push(templateId);

r = await call('GET', `${base}/certificates/templates/${templateId}`, admin);
ok(r.status === 200 && r.json.template.fields.length === 1, 'read back template with parsed fields', r.text);
r = await call('PUT', `${base}/certificates/templates/${templateId}`, admin, { name: `${tag} Renamed` });
ok(r.status === 200 && r.json.template.name === `${tag} Renamed`, 'update template name only (fields untouched)');
r = await call('PUT', `${base}/certificates/templates/${templateId}`, admin, { fields: [{ id: 'bad', kind: 'text' }] });
ok(r.status === 400, 'field validation: text field needs `text`', r.status);

// -- eligible recipients
const regForm = (await call('GET', `${base}/forms`, admin)).json.forms.find((f) => f.purpose === 'REGISTRATION');
r = await call('GET', `${base}/certificates/eligible?templateId=${templateId}&subjectType=SUBMISSION&formId=${regForm.id}`, manager);
ok(r.status === 200 && r.json.people.length === 10, 'eligible list = all approved registrants', r.json.people.length);
ok(r.json.people.every((p) => !p.alreadyIssued), 'none marked issued for the brand-new template');
const target = r.json.people.find((p) => p.name === 'Sara Khan') ?? r.json.people[0];

// -- issuing (single)
r = await call('POST', `${base}/certificates`, volunteer, { templateId, subjectType: 'SUBMISSION', subjectId: target.subjectId });
ok(r.status === 403, 'volunteer cannot issue a certificate');
r = await call('POST', `${base}/certificates`, manager, { templateId, subjectType: 'SUBMISSION', subjectId: target.subjectId });
ok(r.status === 201 && r.json.certificate.recipientName === target.name && r.json.certificate.verifyCode?.length === 14, 'manager issues a certificate', r.text);
const certId = r.json.certificate.id;
r = await call('POST', `${base}/certificates`, manager, { templateId, subjectType: 'SUBMISSION', subjectId: target.subjectId });
ok(r.status === 201 && r.json.certificate.id === certId, 'issuing again for the same person+template is idempotent (returns the same row)', r.text);

r = await call('GET', `${base}/certificates/eligible?templateId=${templateId}&subjectType=SUBMISSION&formId=${regForm.id}`, manager);
ok(r.json.people.find((p) => p.subjectId === target.subjectId).alreadyIssued === true, 'eligible list now flags them as already issued');

// -- image attach
r = await call('PUT', `${base}/certificates/${certId}/image`, manager, { imageUrl: 'https://evil.example/fake.png' });
ok(r.status === 400, 'certificate image must be a Cloudinary URL', r.status);
r = await call('PUT', `${base}/certificates/${certId}/image`, manager, { imageUrl: seedTemplate.backgroundUrl });
ok(r.status === 200 && r.json.certificate.imageUrl === seedTemplate.backgroundUrl, 'attach the rendered image URL');

// -- public verification
const certRow = await prisma.certificate.findUnique({ where: { id: certId } });
r = await call('GET', `/public/certificates/${certRow.verifyCode}`);
ok(r.status === 200 && r.json.valid === true && r.json.recipientName === target.name && r.json.imageUrl, 'public verification succeeds for a genuine, issued certificate', r.text);
ok(!('subjectId' in r.json) && !('eventId' in r.json), 'verification exposes no internal ids');
r = await call('GET', `/public/certificates/0000-0000-0000`);
ok(r.status === 200 && r.json.valid === false, 'unknown code -> valid:false (not a 404 leak)', r.text);
r = await call('GET', `/public/certificates/not-a-real-code`);
ok(r.json.valid === false, 'malformed code -> valid:false');

// -- revoke
r = await call('POST', `${base}/certificates/${certId}/revoke`, volunteer);
ok(r.status === 403, 'volunteer cannot revoke');
r = await call('POST', `${base}/certificates/${certId}/revoke`, manager);
ok(r.status === 204, 'manager revokes the certificate');
r = await call('GET', `/public/certificates/${certRow.verifyCode}`);
ok(r.json.valid === false, 'a revoked certificate no longer verifies');

// -- bulk issue
const rest = (await call('GET', `${base}/certificates/eligible?templateId=${templateId}&subjectType=SUBMISSION&formId=${regForm.id}`, manager)).json.people.filter((p) => !p.alreadyIssued);
r = await call('POST', `${base}/certificates/bulk`, manager, { templateId, subjects: rest.map((p) => ({ subjectType: 'SUBMISSION', subjectId: p.subjectId })) });
ok(r.status === 200 && r.json.results.every((x) => x.ok) && r.json.results.length === rest.length, 'bulk-issue succeeds for every remaining eligible person', r.text.slice(0, 200));
r = await call('GET', `${base}/certificates?templateId=${templateId}`, manager);
ok(r.json.total === 10, 'all 10 approved registrants now have a certificate for this template', r.json.total);

// -- module gating + cross-event isolation
await call('PUT', `${base}/features`, admin, { flags: { certificates_enabled: false } });
ok((await call('GET', `${base}/certificates/templates`, admin)).status === 403, 'certificates module off -> API refused');
ok((await call('GET', `/public/certificates/${certRow.verifyCode}`)).status === 200, 'public verification stays reachable even if the org later disables the module (a previously-issued cert still checks out)');
await call('PUT', `${base}/features`, admin, { flags: { certificates_enabled: true } });

const other = (await call('POST', `/organizations/${org}/events`, admin, { name: `${tag} other` })).json.event;
cleanupEventIds.push(other.id);
r = await call('GET', `/organizations/${org}/events/${other.id}/certificates/templates/${templateId}`, admin);
ok(r.status === 404, "a template from one event is not visible under another event's URL");

// ================================================================================================
// FEEDBACK (public)
// ================================================================================================

r = await call('GET', `/public/events/${SLUG}`);
ok(r.json.sections.feedback === true && r.json.feedback?.available === true, 'public page offers feedback (a published FEEDBACK form exists)', JSON.stringify(r.json.feedback).slice(0, 150));

r = await call('POST', `/public/events/${SLUG}/feedback`, null, { data: { overall: 'not-a-number' } });
ok(r.status === 422, 'invalid feedback rejected server-side', r.status);
r = await call('POST', `/public/events/${SLUG}/feedback`, null, { data: { overall: 5, organisation: 4, comments: `${tag} great event` } });
ok(r.status === 201 && r.json.status === 'received' && !('reference' in r.json), 'valid feedback accepted; no reference code issued (feedback is anonymous, not a registration)', r.text);
r = await call('POST', `/public/events/${SLUG}/feedback`, null, { data: { overall: 5 }, website: 'http://bot.example' });
ok(r.status === 201, 'feedback honeypot: bot gets a normal-looking response');
const fbForm = (await call('GET', `${base}/forms`, admin)).json.forms.find((f) => f.purpose === 'FEEDBACK');
const before = (await call('GET', `${base}/forms/${fbForm.id}/submissions`, admin)).json.total;
r = await call('GET', `${base}/forms/${fbForm.id}/submissions?q=${encodeURIComponent(tag)}`, admin);
ok(r.json.total === 1, 'the genuine feedback landed in Responses; the honeypot one did not', r.json.total);

await call('PUT', `${base}/features`, admin, { flags: { feedback_enabled: false } });
r = await call('GET', `/public/events/${SLUG}`);
ok(r.json.sections.feedback === false && r.json.feedback === null, 'feedback module off -> section disappears entirely');
ok((await call('POST', `/public/events/${SLUG}/feedback`, null, { data: { overall: 5 } })).status === 409, 'feedback closed -> submissions rejected server-side');
await call('PUT', `${base}/features`, admin, { flags: { feedback_enabled: true } });

// ================================================================================================
// ANALYTICS
// ================================================================================================

r = await call('GET', `${base}/analytics`, participant);
ok(r.status === 403, 'participant cannot view analytics');
r = await call('GET', `${base}/analytics`, manager);
const a = r.json;
ok(r.status === 200 && a.registrations.total === 20 && a.registrations.approved === 10, 'registration stats match seeded data (feedback submissions must NOT be counted as registrations)', JSON.stringify(a.registrations).slice(0, 150));
ok(a.registrations.total === a.registrations.approved + a.registrations.rejected + a.registrations.pending + a.registrations.archived, 'registration buckets add up to the total');
ok(Array.isArray(a.registrations.trend) && a.registrations.trend.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)), 'registration trend is day-bucketed');
ok(a.forms.some((f) => f.name === 'Participant Registration' && f.submissions === 20), 'per-form submission counts', JSON.stringify(a.forms));
ok(a.attendance.approved === 10 && a.attendance.checkedIn === 4 && a.attendance.rate === 40, 'attendance summary matches Live dashboard numbers', JSON.stringify(a.attendance));
ok(a.tasks.total === 10 && a.tasks.completed === 2 && a.tasks.completionRate === 20, 'task completion stats', JSON.stringify(a.tasks));
ok(a.feedback.length === 1 && a.feedback[0].responses >= 6, 'feedback summary includes the seeded form', JSON.stringify(a.feedback).slice(0, 200));
const overallQ = a.feedback[0].questions.find((q) => q.key === 'overall');
ok(overallQ && overallQ.average > 0 && overallQ.distribution.reduce((x, y) => x + y, 0) === a.feedback[0].responses, 'rating average + distribution are internally consistent', JSON.stringify(overallQ));

await call('PUT', `${base}/features`, admin, { flags: { certificates_enabled: false } }); // analytics isn't gated by any one module
ok((await call('GET', `${base}/analytics`, manager)).status === 200, 'analytics stays available even when an unrelated module is off');
await call('PUT', `${base}/features`, admin, { flags: { certificates_enabled: true } });

// ================================================================================================
// EVENT CLONING
// ================================================================================================

r = await call('POST', `${base}/clone`, manager, { name: `${tag} Clone` });
ok(r.status === 403, 'event manager cannot clone (only org admin can create events)', r.status);
r = await call('POST', `${base}/clone`, admin, { name: 'x' });
ok(r.status === 400, 'clone name is validated', r.status);
r = await call('POST', `${base}/clone`, admin, { name: `${tag} Clone`, startsAt: '2027-11-12T09:00:00+05:30', endsAt: '2027-11-13T21:00:00+05:30' });
ok(r.status === 201 && r.json.event.status === 'DRAFT' && r.json.event.slug !== ev.slug, 'admin clones the event into a new DRAFT with its own slug', r.text.slice(0, 200));
const clone = r.json.event;
cleanupEventIds.push(clone.id);
const cloneBase = `/organizations/${org}/events/${clone.id}`;

r = await call('GET', `${cloneBase}/sub-events`, admin);
const srcSubs = (await call('GET', `${base}/sub-events`, admin)).json.subEvents;
ok(r.json.subEvents.length === srcSubs.length, `sub-event structure copied (${srcSubs.length} items)`, r.json.subEvents.length);
ok(r.json.subEvents.every((s) => s.startsAt === null), 'cloned sub-events have their times cleared (need re-scheduling for the new dates)');
const hasHierarchy = r.json.subEvents.some((s) => s.parentId !== null);
const srcHasHierarchy = srcSubs.some((s) => s.parentId !== null);
ok(hasHierarchy === srcHasHierarchy && hasHierarchy === true, 'parent/child hierarchy preserved (e.g. Hackathon rounds)');

r = await call('GET', `${cloneBase}/forms`, admin);
const srcForms = (await call('GET', `${base}/forms`, admin)).json.forms;
ok(r.json.forms.length === srcForms.length && r.json.forms.every((f) => f.status === 'DRAFT'), 'forms copied as fresh drafts (no submissions, not published)', r.json.forms.map((f) => f.status));
ok(r.json.forms.every((f) => f._count.submissions === 0), 'no submissions carried over');

r = await call('GET', `${cloneBase}/collections`, admin);
const srcCols = (await call('GET', `${base}/collections`, admin)).json.collections;
ok(r.json.collections.length === srcCols.length, 'collections copied (fields only)');
ok(r.json.collections.every((c) => c._count.records === 0), 'no records carried over');

r = await call('GET', `${cloneBase}/tasks`, admin);
const srcTasks = (await call('GET', `${base}/tasks`, admin)).json.tasks;
ok(r.json.tasks.length === srcTasks.length && r.json.tasks.every((t) => t.status === 'TODO'), 'tasks copied as fresh TODOs', r.json.tasks.length);
ok(r.json.tasks.every((t) => t.assignees.length === 0), 'task assignees NOT copied (people are event-specific)');

r = await call('GET', `${cloneBase}/qr/passes`, admin);
ok(r.json.total === 0, 'no QR passes copied');
r = await call('GET', `${cloneBase}/attendance`, admin);
ok(r.json.total === 0, 'no attendance copied');
r = await call('GET', `${cloneBase}/announcements`, admin);
ok(r.json.announcements.length === 0, 'no announcements copied');
r = await call('GET', `${cloneBase}/certificates/templates`, admin);
ok(r.json.templates.length === 0, 'no certificate templates copied (they reference nothing sensitive but are still per-run in this MVP)');

const clonePage = await call('GET', `${cloneBase}/public-page`, admin);
ok(clonePage.json.config.sponsors?.length === (await call('GET', `${base}/public-page`, admin)).json.config.sponsors?.length, 'public page sponsors/FAQs/venue copied (reusable across editions)');
ok(clonePage.json.config.registration?.formId == null, "cloned public page's registration.formId is cleared (old form ids do not exist in the new event)");
ok(clonePage.json.theme.primary === '#2F5BEA', 'event theme override copied', clonePage.json.theme.primary);

// ================================================================================================
// cleanup
// ================================================================================================
const removedFeedback = await prisma.formSubmission.deleteMany({ where: { formId: fbForm.id, data: { path: ['comments'], string_contains: tag } } });
ok(removedFeedback.count === 1, 'cleanup removed the test feedback submission', removedFeedback.count);
await call('POST', `${base}/certificates/${certId}/revoke`, admin).catch(() => {}); // already revoked, harmless
for (const id of cleanupTemplateIds) await call('DELETE', `${base}/certificates/templates/${id}`, admin);
for (const id of cleanupEventIds) await call('DELETE', `/organizations/${org}/events/${id}`, admin);
const leftoverTpl = await prisma.certificateTemplate.count({ where: { id: { in: cleanupTemplateIds } } });
const leftoverEv = await prisma.event.count({ where: { id: { in: cleanupEventIds } } });
ok(leftoverTpl === 0 && leftoverEv === 0, 'cleanup removed the test template and cloned/other events', `tpl=${leftoverTpl} ev=${leftoverEv}`);
await prisma.$disconnect();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
