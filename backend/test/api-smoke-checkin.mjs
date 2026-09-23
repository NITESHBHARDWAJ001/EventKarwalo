// API smoke test for QR passes, scanning, attendance, offline sync and the live dashboard.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-checkin.mjs
// Everything it creates is deleted again at the end.
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
const uid = () => crypto.randomUUID();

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
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === 'siet-tech-fest-2026');
const base = `/organizations/${org}/events/${ev.id}`;
const prisma = new PrismaClient();
const tag = `chk${Date.now()}`;
const createdSubs = [];

const formId = (await call('GET', `${base}/forms`, admin)).json.forms.find((f) => f.purpose === 'REGISTRATION').id;
const sessions = (await call('GET', `${base}/schedule`, admin)).json.items;
const keynote = sessions.find((s) => s.name === 'Opening Keynote');

/** A fresh, approved registration with a pass, made through the real staff flow. */
async function newPerson(name, { approve = true } = {}) {
  const r = await call('POST', `${base}/forms/${formId}/submissions`, admin, {
    data: { full_name: name, email: `${tag}.${createdSubs.length}@example.test`, phone: '+91 98765 43210', college: 'SIET', year: '2nd', participation_type: 'participant', consent: true },
  });
  const sub = r.json.submission;
  createdSubs.push(sub.id);
  if (approve) await call('PATCH', `${base}/forms/${formId}/submissions/${sub.id}/status`, manager, { status: 'APPROVED' });
  const pass = (await call('GET', `${base}/qr/subjects/submission/${sub.id}`, admin)).json.pass;
  const detail = pass ? (await call('GET', `${base}/qr/passes/${pass.id}`, admin)).json.pass : null;
  return { sub, pass, token: detail?.token, name };
}
const scan = (token, who = volunteer, body = {}) => call('POST', `${base}/attendance/scan`, who, { token, operationId: uid(), ...body });

// ---------------------------------------------------------------- pass issuing
const a = await newPerson(`Asha ${tag}`);
ok(a.pass && /^EK1-[A-Za-z0-9_-]{22}$/.test(a.token), 'approving a registration issues a QR pass with an opaque token', JSON.stringify(a.pass));
ok(!a.token.toLowerCase().includes('asha') && !a.token.includes(a.sub.id), 'token contains no name or id (opaque)');
const pending = await newPerson(`Pending ${tag}`, { approve: false });
ok(pending.pass === null, 'unapproved registration has no pass');
r0: {
  const r = await call('POST', `${base}/qr/passes`, admin, { subjectType: 'SUBMISSION', subjectId: pending.sub.id });
  ok(r.status === 400, 'cannot force-issue a pass for an unapproved registration', r.status);
}
let r = await call('POST', `${base}/qr/passes`, admin, { subjectType: 'SUBMISSION', subjectId: a.sub.id });
ok(r.status === 201 && r.json.pass.token === a.token, 'issuing again is idempotent (same pass)', r.text);
ok((await call('GET', `${base}/qr/passes`, volunteer)).status === 403, 'volunteer cannot list passes');
ok((await call('GET', `${base}/qr/passes/${a.pass.id}`, volunteer)).status === 403, 'volunteer cannot read a raw token');
ok((await call('GET', `${base}/qr/passes`, participant)).status === 403, 'participant cannot list passes');

// ---------------------------------------------------------------- roster (what offline devices download)
r = await call('GET', `${base}/attendance/roster`, volunteer);
const entry = r.json.passes.find((p) => p.id === a.pass.id);
const sha = crypto.createHash('sha256').update(a.token).digest('hex');
ok(r.status === 200 && entry && entry.h === sha && entry.label === `Asha ${tag}`, 'roster lists the pass by sha256(token) with just a display name', JSON.stringify(entry));
ok(!r.text.includes(a.token) && !r.text.includes('@example') && r.json.passes.every((p) => !('token' in p)), 'roster never contains raw tokens or emails');
ok(!r.json.passes.some((p) => p.id === pending.pass?.id), 'roster excludes unapproved people');
ok((await call('GET', `${base}/attendance/roster`, participant)).status === 403, 'participant cannot download the roster');

// ---------------------------------------------------------------- scanning + idempotency
r = await scan(a.token);
ok(r.json.result === 'checked_in' && r.json.label === `Asha ${tag}` && r.json.scope === 'EVENT', 'valid scan checks the person in', r.text);
const firstAt = r.json.checkedInAt;
r = await scan(a.token);
ok(r.json.result === 'already_checked_in' && r.json.checkedInAt === firstAt, 'scanning again -> already checked in (same time)', r.text);
const op = uid();
const s1 = await call('POST', `${base}/attendance/scan`, volunteer, { token: a.token, subEventId: keynote.id, operationId: op });
const s2 = await call('POST', `${base}/attendance/scan`, volunteer, { token: a.token, subEventId: keynote.id, operationId: op });
ok(s1.json.result === 'checked_in' && s2.json.result === 'checked_in' && s1.json.checkedInAt === s2.json.checkedInAt, 'replaying the SAME operation id returns the same answer', s2.text);
ok((await prisma.attendance.count({ where: { operationId: op } })) === 1, 'a replayed operation created exactly one row');
ok(s1.json.scope === keynote.id, 'session check-in is a separate scope from the entrance');
r = await scan(a.token, volunteer, { subEventId: keynote.id });
ok(r.json.result === 'already_checked_in', 'session duplicate detected');
ok((await scan(a.token, volunteer, { subEventId: 'no-such-session' })).status === 400, 'unknown session -> 400');

for (const bad of ['EK1-AAAAAAAAAAAAAAAAAAAAAA', 'garbage', '', '   ', "'; DROP TABLE \"QrPass\"; --"]) {
  const x = await scan(bad || ' ');
  ok(x.status === 200 && x.json.result === 'invalid', `invalid token ${JSON.stringify(bad).slice(0, 20)} -> invalid`, x.text);
}
r = await call('POST', `${base}/attendance/scan`, volunteer, { token: `  ${a.token}\n`, operationId: uid() });
ok(r.json.result === 'already_checked_in', 'whitespace/newline from keyboard-wedge scanners is tolerated');
ok((await call('POST', `${base}/attendance/scan`, volunteer, { token: a.token })).status === 400, 'operationId is required');
ok((await call('POST', `${base}/attendance/scan`, participant, { token: a.token, operationId: uid() })).status === 403, 'participant cannot scan');
ok((await call('POST', `${base}/attendance/scan`, null, { token: a.token, operationId: uid() })).status === 401, 'anonymous cannot scan');

// ---------------------------------------------------------------- revocation + status changes
const b = await newPerson(`Bilal ${tag}`);
ok((await call('POST', `${base}/qr/passes/${b.pass.id}/revoke`, volunteer)).status === 403, 'volunteer cannot revoke');
ok((await call('POST', `${base}/qr/passes/${b.pass.id}/revoke`, manager)).status === 204, 'manager revokes a pass');
ok((await scan(b.token)).json.result === 'revoked', 'a revoked pass is refused at the door');
ok(!(await call('GET', `${base}/attendance/roster`, volunteer)).json.passes.some((p) => p.id === b.pass.id), 'revoked pass drops out of the roster');

const c = await newPerson(`Chitra ${tag}`);
await call('PATCH', `${base}/forms/${formId}/submissions/${c.sub.id}/status`, manager, { status: 'REJECTED' });
ok((await scan(c.token)).json.result === 'revoked', 'rejecting an approved registration revokes its pass at once');

const d = await newPerson(`Dev ${tag}`);
await prisma.formSubmission.update({ where: { id: d.sub.id }, data: { status: 'SUBMITTED' } }); // bypasses the hook on purpose
ok((await scan(d.token)).json.result === 'not_approved', 'defence in depth: an active pass whose registration is no longer approved is refused');

// regenerate
const e = await newPerson(`Esha ${tag}`);
r = await call('POST', `${base}/qr/passes/${e.pass.id}/regenerate`, manager);
ok(r.status === 201 && r.json.pass.token !== e.token && r.json.pass.label === `Esha ${tag}`, 'regenerate issues a new token for the same person', r.text);
ok((await scan(e.token)).json.result === 'revoked', 'the old token stops working');
ok((await scan(r.json.pass.token)).json.result === 'checked_in', 'the new token works');

// ---------------------------------------------------------------- offline sync + conflicts
const f = await newPerson(`Farah ${tag}`);
const g = await newPerson(`Gita ${tag}`);
const now = Date.now();
const opA = uid(), opB = uid(), opC = uid();
r = await call('POST', `${base}/attendance/sync`, volunteer, {
  operations: [
    { operationId: opA, token: f.token, scannedAt: new Date(now - 10 * 60_000).toISOString(), deviceId: 'phone-1' },   // device 1 scanned Farah 10 min ago
    { operationId: opB, token: f.token, scannedAt: new Date(now - 20 * 60_000).toISOString(), deviceId: 'phone-2' },   // device 2 scanned her 20 min ago
    { operationId: opC, token: 'EK1-bbbbbbbbbbbbbbbbbbbbbb', scannedAt: new Date(now - 5 * 60_000).toISOString() },     // junk
    { operationId: opA, token: f.token, scannedAt: new Date(now - 10 * 60_000).toISOString(), deviceId: 'phone-1' },   // retry of A after a dropped response
  ],
});
const res = r.json.results;
ok(r.status === 200 && res.length === 4 && res.map((x) => x.operationId).join() === [opA, opB, opC, opA].join(), 'sync returns one result per operation, in order', r.text);
ok(res[0].result === 'checked_in' && res[1].result === 'already_checked_in' && res[2].result === 'invalid' && res[3].result === 'checked_in', 'sync results: first wins, duplicate reported, junk rejected, retry is idempotent', JSON.stringify(res.map((x) => x.result)));
const row = await prisma.attendance.findFirst({ where: { passId: f.pass.id, scope: 'EVENT' } });
ok(Math.abs(row.checkedInAt.getTime() - (now - 20 * 60_000)) < 1500, 'conflict rule: the EARLIEST physical scan time is kept (20 min ago, not 10)', row.checkedInAt.toISOString());
ok(row.syncedLate === true && row.deviceId === 'phone-1', 'late-synced check-ins are flagged');
ok((await prisma.attendance.count({ where: { passId: f.pass.id, scope: 'EVENT' } })) === 1, 'exactly one check-in exists despite three uploads');

r = await call('POST', `${base}/attendance/sync`, volunteer, { operations: [{ operationId: uid(), token: g.token, scannedAt: new Date(now + 86_400_000).toISOString() }] });
const gRow = await prisma.attendance.findFirst({ where: { passId: g.pass.id } });
ok(gRow.checkedInAt.getTime() <= Date.now() + 1000, 'a device clock a day in the future is clamped to now');
ok((await call('POST', `${base}/attendance/sync`, volunteer, { operations: Array.from({ length: 501 }, () => ({ operationId: uid(), token: 'x' })) })).status === 400, 'sync batch is capped at 500');
ok((await call('POST', `${base}/attendance/sync`, volunteer, { operations: [] })).status === 400, 'empty sync rejected');

// ---------------------------------------------------------------- manual check-in, undo
const h = await newPerson(`Hari ${tag}`);
ok((await call('POST', `${base}/attendance/manual`, volunteer, { passId: h.pass.id, operationId: uid() })).status === 403, 'volunteer cannot do manual check-ins');
r = await call('POST', `${base}/attendance/manual`, manager, { passId: h.pass.id, operationId: uid() });
ok(r.status === 200 && r.json.result === 'checked_in', 'manager can check someone in by hand (lost QR)', r.text);
const list = (await call('GET', `${base}/attendance?q=Hari%20${tag}`, volunteer)).json;
ok(list.total === 1 && list.items[0].method === 'MANUAL', 'attendance list shows the manual check-in');
ok((await call('DELETE', `${base}/attendance/${list.items[0].id}`, volunteer)).status === 403, 'volunteer cannot undo a check-in');
ok((await call('DELETE', `${base}/attendance/${list.items[0].id}`, manager)).status === 204, 'manager can undo a check-in');
ok((await scan(h.token)).json.result === 'checked_in', 'after an undo the person can be checked in again');

// ---------------------------------------------------------------- live dashboard
r = await call('GET', `${base}/live`, volunteer);
const live = r.json;
ok(r.status === 200 && live.registrations.approved > 0 && live.checkedIn > 0 && typeof live.attendanceRate === 'number', 'live dashboard aggregates', r.text.slice(0, 200));
ok(Array.isArray(live.recent) && live.recent.length > 0 && live.upcoming !== undefined && live.openIssues && 'volunteers' in live, 'live dashboard has recent check-ins, upcoming sessions, issues and volunteers');
ok((await call('GET', `${base}/live`, participant)).status === 403, 'participant cannot open the live dashboard');

// ---------------------------------------------------------------- passes list, bulk generate, public status
r = await call('GET', `${base}/qr/passes?q=Asha%20${tag}`, manager);
ok(r.json.total === 1 && r.json.items[0].checkedInAt && !('token' in r.json.items[0]), 'pass list shows check-in state and no tokens', r.text.slice(0, 200));
const orphan = await newPerson(`Ira ${tag}`, { approve: false });
await prisma.formSubmission.update({ where: { id: orphan.sub.id }, data: { status: 'APPROVED' } }); // approved without the hook -> no pass
r = await call('POST', `${base}/qr/passes/generate-approved`, manager);
ok(r.status === 200 && r.json.created >= 1, 'bulk "generate for approved" catches up missing passes', r.text);
r = await call('POST', `${base}/qr/passes/generate-approved`, manager);
ok(r.json.created === 0, 'bulk generate is idempotent');
// b's pass was revoked on purpose earlier: a bulk action must NOT quietly re-issue it.
await prisma.formSubmission.update({ where: { id: b.sub.id }, data: { status: 'APPROVED' } });
r = await call('POST', `${base}/qr/passes/generate-approved`, manager);
ok(r.json.created === 0 && (await call('GET', `${base}/qr/subjects/submission/${b.sub.id}`, admin)).json.pass === null, 'bulk generate never re-issues a deliberately revoked pass');
r = await call('POST', `${base}/qr/passes`, admin, { subjectType: 'SUBMISSION', subjectId: b.sub.id });
ok(r.status === 201 && r.json.pass.token !== b.token, 'but an explicit per-person "generate pass" can re-issue it');

const subFull = (await call('GET', `${base}/forms/${formId}/submissions/${a.sub.id}`, admin)).json.submission;
r = await call('GET', `/public/registrations/${subFull.publicRef}`);
ok(r.status === 200 && r.json.status === 'approved' && r.json.pass?.token === a.token, 'approved registrant sees their own pass on the public status page', r.text);
const cFull = (await call('GET', `${base}/forms/${formId}/submissions/${c.sub.id}`, admin)).json.submission;
ok(!('pass' in (await call('GET', `/public/registrations/${cFull.publicRef}`)).json), 'rejected registrant gets no pass');

// ---------------------------------------------------------------- feature gating + cross-event isolation
await call('PUT', `${base}/features`, admin, { flags: { attendance_enabled: false } });
ok((await scan(a.token)).status === 403 && (await call('GET', `${base}/attendance/roster`, volunteer)).status === 403 && (await call('GET', `${base}/live`, admin)).status === 403, 'attendance module off -> scan, roster and live are refused by the API');
await call('PUT', `${base}/features`, admin, { flags: { attendance_enabled: true, qr_enabled: false } });
ok((await scan(a.token)).status === 403 && (await call('GET', `${base}/qr/passes`, admin)).status === 403, 'QR module off -> scanning and passes refused');
await call('PUT', `${base}/features`, admin, { flags: { qr_enabled: true } });

const other = (await call('POST', `/organizations/${org}/events`, admin, { name: `Other ${tag}` })).json.event;
const otherBase = `/organizations/${org}/events/${other.id}`;
r = await call('POST', `${otherBase}/attendance/scan`, admin, { token: a.token, operationId: uid() });
ok(r.json.result === 'invalid', "a pass from one event is 'invalid' at another (indistinguishable from an unknown token)", r.text);
ok((await call('GET', `${otherBase}/attendance/roster`, admin)).json.passes.length === 0, "another event's roster is empty");
await call('DELETE', otherBase, admin);

// ---------------------------------------------------------------- cleanup
await prisma.qrPass.deleteMany({ where: { subjectId: { in: createdSubs } } }); // cascades attendance
await prisma.formSubmission.deleteMany({ where: { id: { in: createdSubs } } });
const left = await prisma.formSubmission.count({ where: { id: { in: createdSubs } } });
ok(left === 0, 'cleanup removed every test registration and pass');
await prisma.$disconnect();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
