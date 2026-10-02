// API smoke test for volunteer shifts: organizer management, volunteer self-service via the portal, capacity/clash rules.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-shifts.mjs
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
const pw = 'EventKarwalo@123';
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: pw })).json.accessToken;
const admin = await login('admin@siet.edu');
const volunteerStaff = await login('volunteer@siet.edu');
const participantStaff = await login('participant@siet.edu');
const org = (await call('GET', '/auth/me', admin)).json.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === SLUG);
const base = `/organizations/${org}/events/${ev.id}`;

const HOUR = 3600_000;
const at = (h) => new Date(Date.now() + h * HOUR).toISOString();

// ---- a person who registers, is approved, becomes the given type, and has an account
const users = [];
const subs = [];
async function person(label, type) {
  const email = `shift.${label}+${stamp}@example.test`;
  const reg = await call('POST', `/public/events/${SLUG}/register`, null, { data: {
    full_name: `Shift ${label}`, email, phone: '+91 98765 43210', college: 'SIET', branch: 'cse', year: '3rd', participation_type: 'participant', interests: ['hackathon'], consent: true } });
  const sub = await prisma.formSubmission.findUnique({ where: { publicRef: reg.json.reference } });
  await call('PATCH', `${base}/forms/${sub.formId}/submissions/${sub.id}/status`, admin, { status: 'APPROVED' });
  if (type !== 'ATTENDEE') await call('PATCH', `${base}/forms/${sub.formId}/submissions/${sub.id}/participant-type`, admin, { participantType: type });
  const acct = await call('POST', '/auth/register', null, { name: `Shift ${label}`, email, password: pw });
  users.push(acct.json.user.id); subs.push(sub.id);
  return { token: acct.json.accessToken, id: acct.json.user.id, email, ref: reg.json.reference };
}
const v1 = await person('v1', 'VOLUNTEER');
const v2 = await person('v2', 'VOLUNTEER');
const att = await person('att', 'ATTENDEE');

// ---- organizer: create and validate
let r = await call('POST', `${base}/shifts`, admin, { title: 'Bad', startsAt: at(48), endsAt: at(47), capacity: 2 });
ok(r.status === 400, 'a shift must end after it starts', r.text.slice(0, 120));
ok((await call('POST', `${base}/shifts`, admin, { title: 'Zero', startsAt: at(48), endsAt: at(50), capacity: 0 })).status === 400, 'capacity must be at least 1');
ok((await call('POST', `${base}/shifts`, volunteerStaff, { title: 'Nope', startsAt: at(48), endsAt: at(50), capacity: 1 })).status === 403, 'a volunteer cannot create shifts');
ok((await call('POST', `${base}/shifts`, null, { title: 'Nope', startsAt: at(48), endsAt: at(50), capacity: 1 })).status === 401, 'anonymous cannot create shifts');
r = await call('POST', `${base}/shifts`, admin, { title: `Gate A ${stamp}`, location: 'Main gate', startsAt: at(48), endsAt: at(52), capacity: 1 });
const A = r.json.shift;
ok(r.status === 201 && A.capacity === 1, 'organizer creates a shift', r.text.slice(0, 160));
const Bshift = (await call('POST', `${base}/shifts`, admin, { title: `Help desk ${stamp}`, startsAt: at(50), endsAt: at(54), capacity: 2 })).json.shift; // overlaps A
const C = (await call('POST', `${base}/shifts`, admin, { title: `Stage ${stamp}`, startsAt: at(60), endsAt: at(64), capacity: 2 })).json.shift;
const past = await prisma.shift.create({ data: { orgId: org, eventId: ev.id, title: `Past ${stamp}`, startsAt: new Date(Date.now() - 4 * HOUR), endsAt: new Date(Date.now() - 2 * HOUR), capacity: 3 } });
ok((await call('GET', `${base}/shifts`, admin)).json.shifts.filter((s) => s.title.endsWith(String(stamp))).length === 4, 'organizer lists the shifts');
ok((await call('GET', `${base}/shifts`, participantStaff)).status === 403, 'a participant cannot list shifts');

// ---- volunteer portal
const view = async (who) => (await call('GET', `/me/events/${SLUG}`, who.token)).json;
r = await view(v1);
const mine = (v) => v.shifts.filter((s) => s.title.endsWith(String(stamp)));
ok(mine(r).length === 4 && mine(r).find((s) => s.id === A.id).canJoin === true, 'an approved volunteer sees the shifts and can join open ones', JSON.stringify(mine(r).map((s) => s.title)));
ok(mine(r).find((s) => s.id === past.id).canJoin === false && mine(r).find((s) => s.id === past.id).note === 'Already started', 'a shift that already started cannot be joined');
ok((await view(att)).shifts.length === 0, 'an approved attendee sees no shifts');
ok((await call('GET', `/public/registrations/${v1.ref}/portal`, null)).json.shifts.length === 0, 'a guest (reference only) sees no shifts: they need an account');

// ---- joining rules
ok((await call('PUT', `/me/shifts/${A.id}`, v1.token)).status === 204, 'a volunteer joins a shift');
r = await call('PUT', `/me/shifts/${A.id}`, v1.token);
ok(r.status === 409, 'joining twice is refused', r.text);
r = await call('PUT', `/me/shifts/${Bshift.id}`, v1.token);
ok(r.status === 409 && r.json.error.code === 'SHIFT_CLASH', 'an overlapping shift is refused', r.text);
r = await call('PUT', `/me/shifts/${A.id}`, v2.token);
ok(r.status === 409 && r.json.error.code === 'SHIFT_FULL', 'a full shift is refused', r.text);
ok((await call('PUT', `/me/shifts/${C.id}`, v1.token)).status === 204, 'a non-overlapping shift is fine');
r = await view(v1);
ok(mine(r).find((s) => s.id === A.id).mine === true && mine(r).find((s) => s.id === A.id).taken === 1 && mine(r).find((s) => s.id === Bshift.id).note === 'Clashes with your shifts', 'the portal reflects it (mine, taken, clash note)');
ok((await call('PUT', `/me/shifts/${C.id}`, att.token)).status === 404, 'a non-volunteer cannot join (404)');
ok((await call('PUT', `/me/shifts/${C.id}`, null)).status === 401, 'joining needs a login');
ok((await call('PUT', `/me/shifts/${past.id}`, v1.token)).status === 409, 'joining a shift that has started is refused');
ok((await call('PUT', '/me/shifts/not-a-shift', v1.token)).status === 404, 'an unknown shift is a 404');

// ---- race: two volunteers grab the last place at the same moment
const race = (await call('POST', `${base}/shifts`, admin, { title: `Race ${stamp}`, startsAt: at(70), endsAt: at(72), capacity: 1 })).json.shift;
const results = await Promise.all([call('PUT', `/me/shifts/${race.id}`, v1.token), call('PUT', `/me/shifts/${race.id}`, v2.token)]);
ok(results.map((x) => x.status).sort().join() === '204,409', 'exactly one of two simultaneous joins gets the last place', results.map((x) => x.status).join());
ok((await prisma.shiftSignup.count({ where: { shiftId: race.id } })) === 1, 'and the roster never exceeds capacity');
await prisma.shiftSignup.deleteMany({ where: { shiftId: race.id } });

// ---- leaving
ok((await call('DELETE', `/me/shifts/${A.id}`, v1.token)).status === 204, 'a volunteer leaves a shift');
ok((await call('DELETE', `/me/shifts/${A.id}`, v1.token)).status === 404, 'leaving a shift they are not on is a 404');
ok((await call('PUT', `/me/shifts/${A.id}`, v2.token)).status === 204, 'the freed place can be taken by someone else');
await prisma.shiftSignup.create({ data: { shiftId: past.id, userId: v1.id } });
ok((await call('DELETE', `/me/shifts/${past.id}`, v1.token)).status === 409, 'leaving a shift that has started is refused (ask an organizer)');

// ---- organizer roster tools
r = await call('GET', `${base}/shifts/eligible`, admin);
ok(r.json.volunteers.some((u) => u.id === v1.id) && r.json.volunteers.some((u) => u.id === v2.id) && !r.json.volunteers.some((u) => u.id === att.id), 'eligible list = approved volunteers with accounts (not attendees)', r.text.slice(0, 200));
ok((await call('GET', `${base}/shifts/eligible`, volunteerStaff)).status === 403, 'a volunteer cannot see the eligible list');
r = await call('GET', `${base}/shifts`, admin);
ok(r.json.shifts.find((s) => s.id === A.id).people.map((p) => p.userId).join() === v2.id, 'the roster shows who holds a shift');
ok((await call('POST', `${base}/shifts/${Bshift.id}/people`, admin, { userId: att.id })).status === 400, 'organizers cannot put a non-volunteer on a shift');
ok((await call('POST', `${base}/shifts/${Bshift.id}/people`, admin, { userId: v1.id })).status === 201, 'organizer assigns an approved volunteer');
ok((await call('POST', `${base}/shifts/${A.id}/people`, admin, { userId: v1.id })).status === 409, 'assignment still respects capacity and clashes (full / overlaps)');
r = await call('PATCH', `${base}/shifts/${Bshift.id}`, admin, { capacity: 1 });
ok(r.status === 200, 'capacity can be lowered down to the number of people');
ok((await call('POST', `${base}/shifts/${Bshift.id}/people`, admin, { userId: v2.id })).status === 409, 'and the shift is now full');
ok((await call('PATCH', `${base}/shifts/${C.id}`, admin, { capacity: 0 })).status === 400, 'zero capacity is rejected on edit too');
r = await call('PATCH', `${base}/shifts/${C.id}`, admin, { startsAt: at(49), endsAt: at(51) });
ok(r.status === 409, 'moving a shift into a clash with someone\'s other shift is refused', r.text.slice(0, 160));
ok((await call('DELETE', `${base}/shifts/${Bshift.id}/people/${v1.id}`, admin)).status === 200, 'organizer removes a volunteer from a shift');
ok((await call('DELETE', `${base}/shifts/${Bshift.id}/people/${v1.id}`, admin)).status === 404, 'removing someone who is not on it is a 404');

// ---- the module switch
await call('PUT', `${base}/features`, admin, { flags: { tasks_enabled: false } });
ok((await view(v1)).shifts.length === 0, 'with the tasks module off, the portal shows no shifts');
ok((await call('PUT', `/me/shifts/${C.id}`, v1.token)).status === 404, 'and joining is refused');
await call('PUT', `${base}/features`, admin, { flags: { tasks_enabled: true } });

// ---- delete
ok((await call('DELETE', `${base}/shifts/${A.id}`, volunteerStaff)).status === 403, 'a volunteer cannot delete a shift');
ok((await call('DELETE', `${base}/shifts/${A.id}`, admin)).status === 204, 'organizer deletes a shift');
ok((await prisma.shiftSignup.count({ where: { shiftId: A.id } })) === 0, 'its signups go with it');

// ---- cleanup
await prisma.shift.deleteMany({ where: { eventId: ev.id, title: { endsWith: String(stamp) } } });
await prisma.qrPass.deleteMany({ where: { subjectType: 'SUBMISSION', subjectId: { in: subs } } });
await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: { in: [...subs, A.id, Bshift.id, C.id, race.id, past.id] } }, { actorId: { in: users } }] } });
await prisma.formSubmission.deleteMany({ where: { id: { in: subs } } });
await prisma.user.deleteMany({ where: { id: { in: users } } });
const left = (await prisma.user.count({ where: { email: { contains: String(stamp) } } })) + (await prisma.shift.count({ where: { title: { endsWith: String(stamp) } } }));
ok(left === 0, 'cleanup removed everything this test created', String(left));
await prisma.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
