// API smoke test for the participant portal: guest (reference code) and account (email) views.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-portal.mjs
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
const SLUG = 'siet-tech-fest-2026';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const prisma = new PrismaClient();
const stamp = Date.now();
const admin = (await call('POST', '/auth/login', null, { email: 'admin@siet.edu', password: 'EventKarwalo@123' })).json.accessToken;
const org = (await call('GET', '/auth/me', admin)).json.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === SLUG);
const base = `/organizations/${org}/events/${ev.id}`;
const volunteerStaffToken = (await call('POST', '/auth/login', null, { email: 'volunteer@siet.edu', password: 'EventKarwalo@123' })).json.accessToken;

// ---- a person registers as a guest
const email = `Portal.Tester+${stamp}@Example.Test`; // mixed case on purpose: matching is case-insensitive
const reg = await call('POST', `/public/events/${SLUG}/register`, null, { data: {
  full_name: 'Portal Tester', email, phone: '+91 98765 43210', college: 'SIET', branch: 'cse', year: '3rd', participation_type: 'participant', interests: ['hackathon'], consent: true } });
const ref = reg.json.reference;
ok(reg.status === 201 && ref, 'registers as a guest', reg.text);
const sub = await prisma.formSubmission.findUnique({ where: { publicRef: ref } });
ok(sub.emailNormalized === email.toLowerCase() && sub.participantType === 'ATTENDEE', 'the registration stores a normalized email and defaults to attendee');

// ---- guest portal
let r = await call('GET', `/public/registrations/${ref}/portal`, null);
ok(r.status === 200 && r.json.event.slug === SLUG && r.json.registrations.length === 1 && r.json.registrations[0].status === 'received', 'guest portal opens with the reference code', r.text.slice(0, 200));
ok(r.json.theme?.primary && r.json.theme.logoUrl !== undefined, 'the portal carries the event theme so it looks like the event');
ok(r.json.person === null && r.json.capabilities.signedIn === false && r.json.tasks.length === 0 && r.json.passes.length === 0, 'a pending guest has no pass, no tasks, and is read-only');
ok(r.json.announcements.length === 0, 'pending registrants do not see internal announcements');
const leak = ['Portal.Tester', 'portal.tester', '+91 98765', 'passwordHash', 'emailNormalized'].filter((f) => r.text.includes(f));
ok(leak.length === 0, 'the guest payload never returns the registrant email, phone or answers', leak.join(', '));
ok((await call('GET', '/public/registrations/AAAA-AAAA-AAAA/portal', null)).status === 404, 'a wrong reference -> 404');
ok((await call('GET', '/public/registrations/not-a-ref/portal', null)).status === 404, 'a malformed reference -> 404');

// ---- approve -> pass + announcements appear
const form = await prisma.form.findUnique({ where: { id: sub.formId } });
r = await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/status`, admin, { status: 'APPROVED' });
ok(r.status === 200, 'organizer approves the registration', r.text);
const past = new Date(Date.now() - 60000);
const ann = await prisma.announcement.create({ data: { orgId: org, eventId: ev.id, title: `Volunteers only ${stamp}`, content: 'Briefing at 8am', audience: 'VOLUNTEERS', publishedAt: past } });
const annAll = await prisma.announcement.create({ data: { orgId: org, eventId: ev.id, title: `For everyone ${stamp}`, content: 'Doors open at 9', audience: 'EVERYONE', publishedAt: past } });
const annDraft = await prisma.announcement.create({ data: { orgId: org, eventId: ev.id, title: `Draft ${stamp}`, content: 'x', audience: 'EVERYONE', publishedAt: null } });
r = await call('GET', `/public/registrations/${ref}/portal`, null);
const titles = r.json.announcements.map((a) => a.title);
ok(r.json.registrations[0].status === 'approved' && r.json.passes.length === 1, 'approved guest sees their QR pass', r.text.slice(0, 200));
ok(titles.includes(`For everyone ${stamp}`) && !titles.includes(`Volunteers only ${stamp}`) && !titles.includes(`Draft ${stamp}`), 'an attendee sees "everyone" announcements, not volunteer-only or draft ones', titles.join('|'));

// ---- the participant type changes what they see
ok((await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/participant-type`, admin, { participantType: 'ROBOT' })).status === 400, 'an unknown participant type is rejected');
ok((await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/participant-type`, null, { participantType: 'VOLUNTEER' })).status === 401, 'anonymous cannot change a participant type');
r = await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/participant-type`, admin, { participantType: 'VOLUNTEER' });
ok(r.status === 200 && r.json.participantType === 'VOLUNTEER', 'organizer marks the registrant as a volunteer', r.text);
r = await call('GET', `/public/registrations/${ref}/portal`, null);
ok(r.json.types.includes('VOLUNTEER') && r.json.announcements.some((a) => a.title === `Volunteers only ${stamp}`), 'a volunteer now sees volunteer announcements too');

// ---- account mode: sign up with the same email (any case), no claiming step
const pw = 'EventKarwalo@123';
const noMail = await call('POST', '/auth/register', null, { name: 'Nobody Else', email: `nobody+${stamp}@example.test`, password: pw });
ok(noMail.status === 201, 'an unrelated account signs up');
r = await call('GET', '/me/participations', noMail.json.accessToken);
ok(r.status === 200 && r.json.participations.length === 0, 'an account with a different email sees no registrations');
ok((await call('GET', `/me/events/${SLUG}`, noMail.json.accessToken)).status === 404, 'and cannot open the event portal (404, nothing revealed)');
ok((await call('GET', '/me/participations', null)).status === 401, 'the portal requires sign-in');

const acct = await call('POST', '/auth/register', null, { name: 'Portal Tester', email: email.toUpperCase(), password: pw });
ok(acct.status === 201, 'the registrant signs up with the same email in a different case', acct.text);
const token = acct.json.accessToken;
r = await call('GET', '/me/participations', token);
ok(r.json.participations.length === 1 && r.json.participations[0].event.slug === SLUG && r.json.participations[0].types.includes('VOLUNTEER') && r.json.participations[0].status === 'approved', 'their registration is linked automatically by email', r.text.slice(0, 250));

// ---- tasks and the schedule assignments arrive only for accounts
const task = await prisma.task.create({ data: { orgId: org, eventId: ev.id, title: `Portal task ${stamp}`, status: 'TODO', priority: 'MEDIUM' } });
const otherTask = await prisma.task.create({ data: { orgId: org, eventId: ev.id, title: `Not mine ${stamp}`, status: 'TODO', priority: 'MEDIUM' } });
await prisma.assignment.create({ data: { orgId: org, eventId: ev.id, assigneeType: 'USER', assigneeId: acct.json.user.id, targetType: 'TASK', targetId: task.id, role: '' } });
const sub1 = await prisma.subEvent.findFirst({ where: { eventId: ev.id, startsAt: { not: null }, endsAt: { not: null } } });
await prisma.assignment.create({ data: { orgId: org, eventId: ev.id, assigneeType: 'USER', assigneeId: acct.json.user.id, targetType: 'SUB_EVENT', targetId: sub1.id, role: 'volunteer' } });
r = await call('GET', `/me/events/${SLUG}`, token);
ok(r.status === 200 && r.json.person.name === 'Portal Tester' && r.json.capabilities.signedIn && r.json.tasks.map((t) => t.title).join() === `Portal task ${stamp}`, 'the account view shows only their own tasks', r.text.slice(0, 200));
ok(r.json.schedule.find((s) => s.id === sub1.id)?.mine === true && r.json.schedule.find((s) => s.id === sub1.id)?.myRole === 'volunteer', 'the schedule marks the sessions they are assigned to');
ok((await call('GET', `/public/registrations/${ref}/portal`, null)).json.tasks.length === 0, 'the same person as a guest (reference only) still gets no tasks');

r = await call('PATCH', `/me/tasks/${task.id}`, token, { status: 'IN_PROGRESS' });
ok(r.status === 200 && r.json.task.status === 'IN_PROGRESS', 'they move their own task along', r.text);
ok((await call('PATCH', `/me/tasks/${task.id}`, token, { status: 'COMPLETED' })).status === 200 && (await prisma.task.findUnique({ where: { id: task.id } })).completedAt !== null, 'completing stamps completedAt');
ok((await call('PATCH', `/me/tasks/${otherTask.id}`, token, { status: 'COMPLETED' })).status === 404, 'they cannot touch a task that is not theirs (404)');
ok((await call('PATCH', `/me/tasks/${task.id}`, token, { status: 'NOPE' })).status === 400, 'a bad status is rejected');
ok((await prisma.task.findUnique({ where: { id: task.id } })).title === `Portal task ${stamp}`, 'the title is untouched: only the status is editable from the portal');
ok((await call('PATCH', `/me/tasks/${task.id}`, noMail.json.accessToken, { status: 'TODO' })).status === 404, 'someone else\'s account cannot change it');

// ---- applications: a shared form that makes people volunteers shows up in their portal by email
const fdef = (extra = {}) => ({
  steps: [{ id: 's1', title: 'You' }],
  fields: [
    { id: 'f1', type: 'text', key: 'full_name', label: 'Full name', required: true, stepId: 's1' },
    { id: 'f2', type: 'email', key: 'email', label: 'Email', required: true, stepId: 's1' },
  ],
  ...extra,
});
const formsBase = `${base}/forms`;
const makeForm = async (name, extra) => {
  const created = (await call('POST', formsBase, admin, { name, purpose: 'GENERAL', definition: fdef(extra) })).json.form;
  await call('POST', `${formsBase}/${created.id}/publish`, admin);
  const shared = await call('PUT', `${formsBase}/${created.id}/sharing`, admin, { enabled: true });
  return { id: created.id, code: shared.json.form.publicCode };
};
const volForm = await makeForm(`Volunteer application ${stamp}`, { participantType: 'VOLUNTEER' });
const plainForm = await makeForm(`Contact us ${stamp}`, {});
ok((await call('POST', formsBase, admin, { name: 'Bad type', purpose: 'GENERAL', definition: fdef({ participantType: 'KING' }) })).status === 400, 'an unknown participant type on a form is rejected');
const volEmail = `vol.app+${stamp}@example.test`;
r = await call('POST', `/public/forms/${volForm.code}/submit`, null, { data: { full_name: 'Vol Applicant', email: volEmail } });
ok(r.status === 201, 'someone applies through the shared volunteer form', r.text);
const applied = await prisma.formSubmission.findUnique({ where: { publicRef: r.json.reference } });
ok(applied.participantType === 'VOLUNTEER' && applied.emailNormalized === volEmail, 'the application is stored as a volunteer with a normalized email');
r = await call('GET', `/public/registrations/${applied.publicRef}/portal`, null);
ok(r.status === 200 && r.json.types.join() === 'VOLUNTEER' && r.json.registrations[0].status === 'received', 'the applicant opens their portal with the reference code (pending review)', r.text.slice(0, 160));
r = await call('POST', `/public/forms/${plainForm.code}/submit`, null, { data: { full_name: 'Vol Applicant', email: volEmail } });
const plainSub = await prisma.formSubmission.findUnique({ where: { publicRef: r.json.reference } });
ok(plainSub.participantType === 'ATTENDEE', 'a plain contact form stays an attendee submission');
ok((await call('GET', `/public/registrations/${plainSub.publicRef}/portal`, null)).status === 404, 'and it never opens a portal: only registrations and applications do');
const volAcct = await call('POST', '/auth/register', null, { name: 'Vol Applicant', email: volEmail, password: pw });
r = await call('GET', '/me/participations', volAcct.json.accessToken);
ok(r.json.participations.length === 1 && r.json.participations[0].types.join() === 'VOLUNTEER' && r.json.participations[0].registrations === 1, 'signing in with that email shows the application (and not the contact form)', r.text.slice(0, 200));

// ---- to-dos: a shared form pointed at volunteers shows up in their portal, and ticks off once they send it
const briefForm = await makeForm(`Volunteer availability ${stamp}`, {});
const perfForm = await makeForm(`Performer rider ${stamp}`, {});
const shareWith = (f, portalFor, more = {}) => call('PUT', `${formsBase}/${f.id}/sharing`, admin, { enabled: true, portalFor, ...more });
ok((await shareWith(briefForm, ['ROBOT'])).status === 400, 'an unknown participant type in portalFor is rejected');
ok((await shareWith(briefForm, ['VOLUNTEER'])).status === 200 && (await shareWith(perfForm, ['PERFORMER'])).status === 200, 'organizer points forms at volunteers and at performers');
const todoNames = (v) => v.todos.map((t) => t.name);
r = await call('GET', `/me/events/${SLUG}`, volAcct.json.accessToken);
ok(todoNames(r.json).length === 0, 'a pending applicant sees no to-dos yet (only approved people do)', JSON.stringify(todoNames(r.json)));
await call('PATCH', `${formsBase}/${volForm.id}/submissions/${applied.id}/status`, admin, { status: 'APPROVED' });
r = await call('GET', `/me/events/${SLUG}`, volAcct.json.accessToken);
ok(todoNames(r.json).join() === `Volunteer availability ${stamp}` && r.json.todos[0].done === false, 'once approved, the volunteer sees only the forms meant for volunteers', JSON.stringify(r.json.todos));
ok(r.json.todos[0].code === briefForm.code, 'the to-do carries the link code of the form');
r = await call('GET', `/public/registrations/${applied.publicRef}/portal`, null);
ok(r.json.todos.length === 1 && r.json.todos[0].done === null, 'a guest sees the same to-do, but cannot tell what is done');
await call('POST', `/public/forms/${briefForm.code}/submit`, null, { data: { full_name: 'Vol Applicant', email: volEmail.toUpperCase() } });
r = await call('GET', `/me/events/${SLUG}`, volAcct.json.accessToken);
ok(r.json.todos[0]?.done === true, 'submitting it (same email, any case) marks the to-do done');
await shareWith(briefForm, ['VOLUNTEER'], { closesAt: '2020-01-01T00:00:00Z' });
r = await call('GET', `/me/events/${SLUG}`, volAcct.json.accessToken);
ok(r.json.todos[0]?.done === true, 'a finished to-do stays visible as done even after the form closes');
await shareWith(briefForm, []);
r = await call('GET', `/me/events/${SLUG}`, volAcct.json.accessToken);
ok(r.json.todos.length === 0, 'removing the portal target removes the to-do');

// ---- per-type portal settings: which cards each kind of person sees
const portalUrl = `${base}/portal`;
r = await call('GET', portalUrl, admin);
ok(r.status === 200 && JSON.stringify(r.json.settings) === '{"hidden":{},"welcome":{},"teams":{"enabled":false,"maxSize":4}}', 'by default the portal shows everything, with no welcome notes', r.text);
ok((await call('GET', portalUrl, null)).status === 401, 'anonymous cannot read the portal settings');
ok((await call('PUT', portalUrl, volunteerStaffToken, { hidden: { ATTENDEE: ['pass'] } })).status === 403, 'a volunteer cannot change the portal settings');
ok((await call('PUT', portalUrl, admin, { hidden: { ATTENDEE: ['nope'] } })).status === 400, 'an unknown card is rejected');
ok((await call('PUT', portalUrl, admin, { welcome: { ATTENDEE: 'x'.repeat(601) } })).status === 400, 'a too-long welcome note is rejected');
// the guest sub is a volunteer here; make it an attendee to test the attendee rules, then put it back
await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/participant-type`, admin, { participantType: 'ATTENDEE' });
r = await call('PUT', portalUrl, admin, { hidden: { ATTENDEE: ['pass', 'updates', 'tasks'] }, welcome: { ATTENDEE: 'Doors open at 9am. Bring your ID.', VOLUNTEER: 'Volunteers: report to the help desk.' } });
ok(r.status === 200 && r.json.settings.hidden.ATTENDEE.length === 3, 'organizer hides cards and writes welcome notes per type', r.text.slice(0, 200));
r = await call('GET', `/public/registrations/${ref}/portal`, null);
ok(r.json.passes.length === 0 && r.json.announcements.length === 0 && r.json.cards.pass === false && r.json.cards.schedule === true, 'a hidden card is removed from the payload itself, not just from the screen', JSON.stringify(r.json.cards));
ok(r.json.welcome.join('|') === 'Doors open at 9am. Bring your ID.', 'the attendee sees only the attendee welcome note', JSON.stringify(r.json.welcome));
await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/participant-type`, admin, { participantType: 'VOLUNTEER' });
r = await call('GET', `/public/registrations/${ref}/portal`, null);
ok(r.json.passes.length === 1 && r.json.cards.pass === true && r.json.welcome.join('|') === 'Volunteers: report to the help desk.', 'the same person as a volunteer gets the pass and the volunteer note');
await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/participant-type`, admin, { participantType: 'ATTENDEE' });
r = await call('PUT', portalUrl, admin, { hidden: { ATTENDEE: ['shifts'], VOLUNTEER: [] } });
await call('PATCH', `${base}/forms/${form.id}/submissions/${sub.id}/participant-type`, admin, { participantType: 'VOLUNTEER' });
ok((await call('PUT', portalUrl, admin, { hidden: {}, welcome: {} })).json.settings.hidden.ATTENDEE === undefined, 'saving empty settings restores the defaults');
r = await call('GET', `/public/registrations/${ref}/portal`, null);
ok(r.json.passes.length === 1 && r.json.welcome.length === 0, 'and the portal is back to normal');

// ---- responses: filter by participant type
r = await call('GET', `${base}/forms/${form.id}/submissions?participantType=VOLUNTEER&pageSize=100`, admin);
ok(r.status === 200 && r.json.items.some((i) => i.id === sub.id) && r.json.items.every((i) => i.participantType === 'VOLUNTEER'), 'the responses list can be filtered to volunteers', r.text.slice(0, 120));
r = await call('GET', `${base}/forms/${form.id}/submissions?participantType=ATTENDEE&pageSize=100`, admin);
ok(r.status === 200 && !r.json.items.some((i) => i.id === sub.id) && r.json.items.every((i) => i.participantType === 'ATTENDEE'), 'and to attendees, without the volunteer in it');
ok((await call('GET', `${base}/forms/${form.id}/submissions?participantType=KING`, admin)).status === 400, 'an unknown type filter is rejected');

// ---- cleanup
await prisma.formSubmission.deleteMany({ where: { formId: { in: [volForm.id, plainForm.id, briefForm.id, perfForm.id] } } });
await prisma.form.deleteMany({ where: { id: { in: [volForm.id, plainForm.id, briefForm.id, perfForm.id] } } });
await prisma.auditLog.deleteMany({ where: { actorId: volAcct.json.user.id } });
await prisma.user.deleteMany({ where: { id: volAcct.json.user.id } });
await prisma.assignment.deleteMany({ where: { assigneeId: acct.json.user.id } });
await prisma.task.deleteMany({ where: { id: { in: [task.id, otherTask.id] } } });
await prisma.announcement.deleteMany({ where: { id: { in: [ann.id, annDraft.id, annAll.id] } } });
await prisma.qrPass.deleteMany({ where: { subjectType: 'SUBMISSION', subjectId: sub.id } });
await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: sub.id }, { entityId: task.id }, { actorId: { in: [acct.json.user.id, noMail.json.user.id] } }] } });
await prisma.formSubmission.delete({ where: { id: sub.id } });
await prisma.user.deleteMany({ where: { id: { in: [acct.json.user.id, noMail.json.user.id] } } });
const left = (await prisma.user.count({ where: { email: { contains: String(stamp) } } })) + (await prisma.formSubmission.count({ where: { id: sub.id } }));
ok(left === 0, 'cleanup removed everything this test created', String(left));
await prisma.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
