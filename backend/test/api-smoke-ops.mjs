// API smoke test for tasks / schedule / announcements.
// Needs the backend running on :4000 and the demo seed loaded:  node test/api-smoke-ops.mjs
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

const [admin, manager, volunteer, judge, participant, speaker] = await Promise.all(
  ['admin', 'manager', 'volunteer', 'judge', 'participant', 'speaker'].map((n) => login(`${n}@siet.edu`)),
);
const org = (await call('GET', '/auth/me', admin)).json.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === 'siet-tech-fest-2026');
const base = `/organizations/${org}/events/${ev.id}`;
const people = (await call('GET', `${base}/people`, manager)).json.people;
const pid = (email) => people.find((p) => p.email === email).id;
const [volunteerId, judgeId] = [pid('volunteer@siet.edu'), pid('judge@siet.edu')];

// ------------------------------------------------------------------ people picker
ok(people.length >= 6 && people.every((p) => p.id && p.name), 'people picker lists org members', JSON.stringify(people.slice(0, 1)));
ok((await call('GET', `${base}/people`, participant)).status === 403, 'participant cannot list assignable people');

// ------------------------------------------------------------------ tasks
let r = await call('GET', `${base}/tasks`, admin);
ok(r.status === 200 && r.json.tasks.length === 10, 'admin sees all 10 tasks', r.text.slice(0, 120));
const all = r.json.tasks;
r = await call('GET', `${base}/tasks`, volunteer);
const mine = r.json.tasks;
ok(r.status === 200 && mine.length > 0 && mine.length < all.length && mine.every((t) => t.assignees.some((a) => a.id === volunteerId)), 'ASSIGNED_ONLY: volunteer sees only their own tasks', `${mine?.length}`);
r = await call('GET', `${base}/tasks?mine=false&q=lunch`, volunteer);
ok(r.json.tasks.length === 0, 'ASSIGNED_ONLY cannot be widened by filters/search', r.text.slice(0, 100));
const notMine = all.find((t) => !t.assignees.some((a) => a.id === volunteerId));
ok((await call('GET', `${base}/tasks/${notMine.id}`, volunteer)).status === 404, "volunteer opening someone else's task -> 404 (not 403: don't confirm it exists)");
ok((await call('PATCH', `${base}/tasks/${notMine.id}`, volunteer, { status: 'COMPLETED' })).status === 403, "volunteer cannot update someone else's task");
const own = mine.find((t) => t.status === 'TODO');
r = await call('PATCH', `${base}/tasks/${own.id}`, volunteer, { status: 'IN_PROGRESS' });
ok(r.status === 200 && r.json.task.status === 'IN_PROGRESS', 'volunteer moves their own task forward', r.text);
r = await call('PATCH', `${base}/tasks/${own.id}`, volunteer, { title: 'Hacked title' });
ok(r.status === 403, 'volunteer cannot edit anything but status', r.status);
r = await call('PATCH', `${base}/tasks/${own.id}`, volunteer, { status: 'COMPLETED' });
ok(r.json.task.completedAt !== null, 'completing a task stamps completedAt', r.text);
r = await call('PATCH', `${base}/tasks/${own.id}`, manager, { status: 'TODO' });
ok(r.json.task.completedAt === null, 'reopening clears completedAt', r.text);
ok((await call('POST', `${base}/tasks`, volunteer, { title: 'Nope task' })).status === 403, 'volunteer cannot create tasks');
ok((await call('PUT', `${base}/tasks/${own.id}/assignees`, volunteer, { userIds: [] })).status === 403, 'volunteer cannot re-assign');
ok((await call('GET', `${base}/tasks`, participant)).status === 403, 'participant cannot see tasks');

r = await call('POST', `${base}/tasks`, manager, { title: 'Collect sponsor banners', priority: 'HIGH', dueAt: '2026-11-08T10:00:00Z', assigneeIds: [volunteerId] });
ok(r.status === 201 && r.json.task.assignees[0]?.id === volunteerId, 'manager creates a task with an assignee', r.text);
const newTask = r.json.task;
const taskCount = async () => (await call('GET', `${base}/tasks`, admin)).json.tasks.length;
const countBefore = await taskCount();
ok((await call('POST', `${base}/tasks`, manager, { title: 'Bad assignee', assigneeIds: ['not-a-user'] })).status === 400, 'assignees must be org members');
ok((await taskCount()) === countBefore, 'a rejected create leaves no half-created task behind');
ok((await call('POST', `${base}/tasks`, manager, { title: 'Bad sub', subEventId: 'nope' })).status === 400, 'sub-event must belong to the event');
ok((await call('POST', `${base}/tasks`, manager, { title: 'x' })).status === 400, 'title validation');
r = await call('GET', `${base}/tasks?mine=true`, manager);
ok(r.json.tasks.every((t) => t.assignees.some((a) => a.id === pid('manager@siet.edu'))), 'mine=true filters to my tasks', r.text.slice(0, 100));
r = await call('PUT', `${base}/tasks/${newTask.id}/assignees`, manager, { userIds: [judgeId] });
ok(r.status === 200 && r.json.task.assignees.length === 1 && r.json.task.assignees[0].id === judgeId, 'assignees are replaced', r.text);
r = await call('GET', `${base}/tasks?status=BLOCKED`, admin);
ok(r.json.tasks.length === 1 && r.json.tasks[0].status === 'BLOCKED', 'status filter');
ok((await call('DELETE', `${base}/tasks/${newTask.id}`, manager)).status === 204, 'manager deletes task');
ok((await call('DELETE', `${base}/tasks/${all[0].id}`, volunteer)).status === 403, 'volunteer cannot delete');

await call('PUT', `${base}/features`, admin, { flags: { tasks_enabled: false } });
ok((await call('GET', `${base}/tasks`, admin)).status === 403, 'tasks API refused when module is off');
await call('PUT', `${base}/features`, admin, { flags: { tasks_enabled: true } });

// ------------------------------------------------------------------ schedule
r = await call('GET', `${base}/schedule`, participant);
ok(r.status === 200 && r.json.items.some((i) => i.name === 'Opening Keynote' && i.people.speaker.length === 1), 'participant reads the schedule with speakers', r.text.slice(0, 120));
ok(r.json.conflicts.length === 0, 'demo schedule has no conflicts', JSON.stringify(r.json.conflicts));
const items = r.json.items;
const byName = (n) => items.find((i) => i.name === n);
const coding = byName('Coding Contest'), screening = byName('Screening'), robotics = byName('Robotics');

ok((await call('PATCH', `${base}/schedule/${coding.id}`, participant, { startsAt: null, endsAt: null, location: null })).status === 403, 'participant cannot edit schedule');
ok((await call('PATCH', `${base}/schedule/${coding.id}`, manager, { startsAt: '2026-11-12T12:00:00Z', endsAt: '2026-11-12T11:00:00Z', location: 'X' })).status === 400, 'end before start rejected');
ok((await call('PATCH', `${base}/schedule/${coding.id}`, manager, { startsAt: '2026-11-12T12:00:00Z', endsAt: null, location: 'X' })).status === 400, 'start without end rejected');

// room conflict: put Coding Contest into the Innovation Lab during Screening
const origCoding = { startsAt: coding.startsAt, endsAt: coding.endsAt, location: coding.location };
r = await call('PATCH', `${base}/schedule/${coding.id}`, manager, { startsAt: screening.startsAt, endsAt: screening.endsAt, location: 'innovation lab' });
ok(r.status === 200 && r.json.conflicts.some((c) => c.type === 'room' && [c.a, c.b].includes(coding.id) && [c.a, c.b].includes(screening.id)), 'room double-booking is detected', JSON.stringify(r.json.conflicts));
r = await call('PATCH', `${base}/schedule/${coding.id}`, manager, origCoding);
ok(r.json.conflicts.length === 0, 'conflict clears after restoring the slot', JSON.stringify(r.json.conflicts));

// person conflict: judge on two overlapping items (Screening and Robotics overlap on 12 Nov)
r = await call('PUT', `${base}/schedule/${screening.id}/people/judge`, manager, { userIds: [judgeId] });
r = await call('PUT', `${base}/schedule/${robotics.id}/people/judge`, manager, { userIds: [judgeId] });
ok(r.json.conflicts.some((c) => c.type === 'person' && c.subject === judgeId), 'person double-booking is detected', JSON.stringify(r.json.conflicts));
await call('PUT', `${base}/schedule/${screening.id}/people/judge`, manager, { userIds: [] });
r = await call('PUT', `${base}/schedule/${robotics.id}/people/judge`, manager, { userIds: [] });
ok(r.json.conflicts.length === 0, 'person conflict clears after unassigning');
ok((await call('PUT', `${base}/schedule/${robotics.id}/people/judge`, manager, { userIds: ['ghost'] })).status === 400, 'cannot schedule non-members');
ok((await call('PUT', `${base}/schedule/${robotics.id}/people/wizard`, manager, { userIds: [] })).status === 400, 'unknown role rejected');
ok((await call('PUT', `${base}/schedule/${robotics.id}/people/judge`, judge, { userIds: [] })).status === 403, 'judge cannot edit schedule');
ok((await call('GET', `${base}/schedule`, judge)).status === 200, 'judge can read the schedule');

// ------------------------------------------------------------------ announcements
const titles = async (token) => (await call('GET', `${base}/announcements`, token)).json.announcements.map((a) => a.title);
const pt = await titles(participant), vt = await titles(volunteer), jt = await titles(judge), mt = await titles(manager);
ok(pt.includes('Registrations are open!') && pt.includes('Bring your laptop and charger') && !pt.includes('Judging panel schedule') && !pt.includes('Volunteer briefing on 11 November') && !pt.includes('Cultural night line-up'),
  'participant sees EVERYONE + PARTICIPANTS, no drafts, nothing for other roles', JSON.stringify(pt));
ok(vt.includes('Volunteer briefing on 11 November') && !vt.includes('Judging panel schedule') && !vt.includes('Bring your laptop and charger'), 'volunteer sees volunteer-addressed items only', JSON.stringify(vt));
ok(jt.includes('Judging panel schedule') && !jt.includes('Volunteer briefing on 11 November'), 'judge sees judge-addressed items only', JSON.stringify(jt));
ok(mt.length >= 5 && mt.includes('Cultural night line-up'), 'manager (staff) sees everything including drafts', JSON.stringify(mt));
ok((await call('GET', `${base}/announcements`, manager)).json.canManage === true && (await call('GET', `${base}/announcements`, participant)).json.canManage === false, 'canManage flag');

ok((await call('POST', `${base}/announcements`, participant, { title: 'Hi', content: 'Hello there' })).status === 403, 'participant cannot create announcements');
ok((await call('POST', `${base}/announcements`, manager, { title: 'Sub', content: 'For a sub-event', audience: 'SUB_EVENT' })).status === 400, 'SUB_EVENT audience needs a sub-event');
r = await call('POST', `${base}/announcements`, manager, { title: 'Doors open at 8:30', content: 'Please arrive early to collect your badge.', priority: 'URGENT' });
ok(r.status === 201 && r.json.announcement.publishedAt === null, 'new announcements start as drafts', r.text);
const ann = r.json.announcement;
ok(!(await titles(participant)).includes(ann.title), 'draft is invisible to participants');
ok((await call('POST', `${base}/announcements/${ann.id}/publish`, volunteer, {})).status === 403, 'volunteer cannot publish');
r = await call('POST', `${base}/announcements/${ann.id}/publish`, manager, {});
ok(r.status === 200 && r.json.announcement.publishedAt, 'manager publishes', r.text);
ok((await titles(participant)).includes(ann.title), 'published announcement reaches participants');
await call('POST', `${base}/announcements/${ann.id}/publish`, manager, { publishAt: new Date(Date.now() + 86_400_000).toISOString() });
ok(!(await titles(participant)).includes(ann.title), 'future publish time = scheduled, not visible yet');
await call('PUT', `${base}/announcements/${ann.id}`, manager, { title: ann.title, content: ann.content, audience: 'EVERYONE', priority: 'URGENT', expiresAt: new Date(Date.now() - 1000).toISOString() });
await call('POST', `${base}/announcements/${ann.id}/publish`, manager, {});
ok(!(await titles(participant)).includes(ann.title), 'expired announcement is hidden from participants');
ok((await titles(manager)).includes(ann.title), 'expired announcement still visible to staff');
const hack = items.find((i) => i.name === 'Hackathon');
r = await call('POST', `${base}/announcements`, manager, { title: 'Hackathon teams', content: 'Team formation opens now.', audience: 'SUB_EVENT', subEventId: hack.id });
const subAnn = r.json.announcement;
await call('POST', `${base}/announcements/${subAnn.id}/publish`, manager, {});
ok(!(await titles(participant)).includes(subAnn.title), 'SUB_EVENT announcement hidden from people not assigned to it');
ok((await call('POST', `${base}/announcements`, manager, { title: 'Bad sub', content: 'Bad sub-event id', audience: 'SUB_EVENT', subEventId: 'nope' })).status === 400, 'sub-event must belong to the event');
ok((await call('DELETE', `${base}/announcements/${ann.id}`, participant)).status === 403, 'participant cannot delete');
ok((await call('DELETE', `${base}/announcements/${ann.id}`, manager)).status === 204 && (await call('DELETE', `${base}/announcements/${subAnn.id}`, manager)).status === 204, 'manager deletes');

await call('PUT', `${base}/features`, admin, { flags: { announcements_enabled: false } });
ok((await call('GET', `${base}/announcements`, admin)).status === 403, 'announcements API refused when module is off');
await call('PUT', `${base}/features`, admin, { flags: { announcements_enabled: true } });

// ------------------------------------------------------------------ cross-tenant
ok((await call('GET', `/organizations/${org}/events/nope/tasks`, admin)).status === 404, 'tasks under a foreign event id -> 404');
ok((await call('GET', `${base}/schedule`, speaker)).status === 200, 'speaker can read the schedule');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
