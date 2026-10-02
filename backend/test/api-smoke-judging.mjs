// API smoke test for teams and judging: team rules (portal + organizer), rounds, judges, scoring, leaderboard, results.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-judging.mjs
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
const judge1 = await login('judge@siet.edu');
const judge2 = await login('manager@siet.edu');
const participantStaff = await login('participant@siet.edu');
const me = (await call('GET', '/auth/me', admin)).json;
const org = me.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === SLUG);
const base = `/organizations/${org}/events/${ev.id}`;
const judge1Id = (await call('GET', '/auth/me', judge1)).json.user.id;
const judge2Id = (await call('GET', '/auth/me', judge2)).json.user.id;

const users = [], subs = [];
async function person(label, { approve = true } = {}) {
  const email = `jt.${label}+${stamp}@example.test`;
  const reg = await call('POST', `/public/events/${SLUG}/register`, null, { data: {
    full_name: `JT ${label}`, email, phone: '+91 98765 43210', college: 'SIET', branch: 'cse', year: '3rd', participation_type: 'participant', interests: ['hackathon'], consent: true } });
  const sub = await prisma.formSubmission.findUnique({ where: { publicRef: reg.json.reference } });
  if (approve) await call('PATCH', `${base}/forms/${sub.formId}/submissions/${sub.id}/status`, admin, { status: 'APPROVED' });
  const acct = await call('POST', '/auth/register', null, { name: `JT ${label}`, email, password: pw });
  users.push(acct.json.user.id); subs.push(sub.id);
  return { token: acct.json.accessToken, id: acct.json.user.id, email };
}
const p1 = await person('p1'), p2 = await person('p2'), p3 = await person('p3'), p4 = await person('p4'), p5 = await person('p5');
const pending = await person('pending', { approve: false });
const view = async (who) => (await call('GET', `/me/events/${SLUG}`, who.token)).json;
const T = `/me/events/${SLUG}/team`;
const portalUrl = `${base}/portal`;

// ------------------------------------------------------------------ teams (participant side)
let r = await call('POST', T, p1.token, { name: `Alpha ${stamp}` });
ok(r.status === 404, 'teams are off by default: participants cannot create one', r.text);
ok((await view(p1)).team === null, 'and the portal shows no team card');
await call('PUT', portalUrl, admin, { hidden: {}, welcome: {}, teams: { enabled: true, maxSize: 2 } });
r = await view(p1);
ok(r.team?.enabled === true && r.team.team === null && r.team.maxSize === 2, 'once enabled, the portal offers to create or join a team', JSON.stringify(r.team));
ok((await call('POST', T, pending.token, { name: `Nope ${stamp}` })).status === 404, 'a registrant who is not approved cannot create a team');
ok((await call('POST', T, null, { name: 'x' })).status === 401, 'creating a team needs a login');
ok((await call('POST', T, p1.token, { name: 'A' })).status === 400, 'a team name must be at least 2 characters');
ok((await call('POST', T, p1.token, { name: `Alpha ${stamp}` })).status === 201, 'an approved participant creates a team');
r = (await view(p1)).team.team;
ok(r.isLeader === true && r.members.length === 1 && r.capacity === 2 && /^[A-Z0-9]{8}$/.test(r.joinCode), 'they lead it and get a join code', JSON.stringify(r));
const alphaCode = r.joinCode, alphaId = r.id;
ok((await call('POST', T, p2.token, { name: `ALPHA ${stamp}` })).status === 409, 'team names are unique, ignoring case');
r = await call('POST', T, p1.token, { name: `Other ${stamp}` });
ok(r.status === 409 && r.json.error.code === 'ALREADY_ON_TEAM', 'a person can lead only one team per event', r.text);
ok((await call('POST', `${T}/join`, p2.token, { code: 'ZZZZZZZZ' })).status === 404, 'a wrong code finds nothing');
ok((await call('POST', `${T}/join`, pending.token, { code: alphaCode })).status === 404, 'a non-approved person cannot join');
ok((await call('POST', `${T}/join`, p2.token, { code: alphaCode.toLowerCase() })).status === 204, 'a teammate joins with the code (any case)');
r = await call('POST', `${T}/join`, p3.token, { code: alphaCode });
ok(r.status === 409 && r.json.error.code === 'TEAM_FULL', 'a full team refuses more people', r.text);
ok((await call('PATCH', T, p2.token, { name: `Hijack ${stamp}` })).status === 403, 'only the leader can rename');
ok((await call('PATCH', T, p1.token, { name: `Alpha Prime ${stamp}` })).status === 204, 'the leader renames the team');
ok((await call('DELETE', `${T}/members/${p2.id}`, p2.token)).status === 403, 'a teammate cannot remove people');
ok((await call('DELETE', `${T}/members/${p1.id}`, p1.token)).status === 400, 'the leader uses "leave" rather than removing themselves');
ok((await call('DELETE', `${T}/members/${p2.id}`, p1.token)).status === 204, 'the leader removes a teammate');
await call('POST', `${T}/join`, p2.token, { code: alphaCode });
ok((await call('POST', `${T}/leave`, p1.token)).status === 204, 'the leader leaves');
r = await view(p2);
ok(r.team.team.isLeader === true && r.team.team.members.length === 1, 'leadership passes to the next person');
ok((await call('POST', `${T}/leave`, p2.token)).status === 204 && (await prisma.team.count({ where: { id: alphaId } })) === 0, 'when the last person leaves, the team disappears');
ok((await call('POST', `${T}/leave`, p2.token)).status === 404, 'leaving without a team is a 404');

// three teams for judging: two made by participants, one by an organizer
await call('POST', T, p1.token, { name: `Alpha ${stamp}` });
const A = (await view(p1)).team.team;
await call('POST', `${T}/join`, p2.token, { code: A.joinCode });
await call('POST', T, p3.token, { name: `Beta ${stamp}` });
const Bt = (await view(p3)).team.team;
await call('POST', `${T}/join`, p4.token, { code: Bt.joinCode });

// ------------------------------------------------------------------ teams (organizer side)
const TO = `${base}/teams`;
ok((await call('GET', TO, judge1)).status === 403, 'a judge cannot manage teams');
ok((await call('GET', TO, null)).status === 401, 'anonymous cannot list teams');
r = await call('GET', `${TO}/unassigned`, admin);
ok(r.json.people.some((u) => u.id === p5.id) && !r.json.people.some((u) => u.id === p1.id) && !r.json.people.some((u) => u.id === pending.id), 'unassigned = approved participants with an account and no team', r.text.slice(0, 200));
ok((await call('POST', TO, admin, { name: `Gamma ${stamp}`, memberUserIds: [pending.id] })).status === 400, 'organizers cannot add someone who is not approved');
ok((await call('POST', TO, admin, { name: `Gamma ${stamp}`, memberUserIds: [p1.id] })).status === 409, 'or someone already on a team');
ok((await call('POST', TO, admin, { name: `Beta ${stamp}`, memberUserIds: [] })).status === 409, 'team names stay unique for organizers too');
r = await call('POST', TO, admin, { name: `Gamma ${stamp}`, memberUserIds: [p5.id] });
const G = r.json.team;
ok(r.status === 201 && G.members[0].userId === p5.id && G.members[0].isLeader, 'an organizer creates a team with a member', r.text.slice(0, 200));
r = await call('GET', TO, admin);
ok(r.json.teams.filter((t) => t.name.endsWith(String(stamp))).length === 3, 'organizers list all teams');
ok((await call('PATCH', `${TO}/${G.id}`, admin, { capacity: 0 })).status === 400, 'capacity must be at least 1');
ok((await call('PATCH', `${TO}/${A.id}`, admin, { capacity: 1 })).status === 409, 'capacity cannot drop below the current members');

// ------------------------------------------------------------------ judging: setup
const J = `${base}/judging/rounds`;
const criteria = [{ id: 'idea', label: 'Idea', maxScore: 10, weight: 1 }, { id: 'build', label: 'Build', maxScore: 10, weight: 3 }];
ok((await call('POST', J, judge1, { name: 'Nope', criteria })).status === 403, 'a judge cannot create rounds');
ok((await call('POST', J, participantStaff, { name: 'Nope', criteria })).status === 403, 'a participant cannot create rounds');
ok((await call('POST', J, null, { name: 'Nope', criteria })).status === 401, 'anonymous cannot create rounds');
ok((await call('POST', J, admin, { name: 'Bad', criteria: [criteria[0], criteria[0]] })).status === 400, 'duplicate criterion ids are rejected');
ok((await call('POST', J, admin, { name: 'Bad', criteria: [{ id: 'a', label: 'A', maxScore: 0, weight: 1 }] })).status === 400, 'a criterion needs a maximum of at least 1');
r = await call('POST', J, admin, { name: `Round 1 ${stamp}`, criteria });
const round1 = r.json.rounds.find((x) => x.name === `Round 1 ${stamp}`);
ok(r.status === 201 && round1.status === 'DRAFT' && round1.criteria.length === 2, 'organizer creates a round (draft)', r.text.slice(0, 160));
const R = `${J}/${round1.id}`;
r = await call('PUT', `${R}/status`, admin, { status: 'OPEN' });
ok(r.status === 409 && /judge/.test(r.json.error.message), 'a round cannot open without judges', r.text);
const outsider = await call('POST', '/auth/register', null, { name: 'Outsider', email: `outsider+${stamp}@example.test`, password: pw });
users.push(outsider.json.user.id);
ok((await call('PUT', `${R}/judges`, admin, { userIds: [outsider.json.user.id] })).status === 400, 'only organization members can be judges');
ok((await call('PUT', `${R}/judges`, admin, { userIds: [judge1Id, judge2Id] })).status === 200, 'organizer assigns two judges');
r = await call('PUT', `${R}/status`, admin, { status: 'OPEN' });
ok(r.status === 409 && /team/.test(r.json.error.message), 'and it cannot open without teams', r.text);
r = await call('POST', `${R}/entries`, admin, { all: true });
ok(r.status === 201 && r.json.added === 3, 'organizer adds every team', r.text.slice(0, 120));
ok((await call('POST', `${R}/entries`, admin, { teamIds: ['nope'] })).status === 400, 'teams from elsewhere are rejected');
ok((await call('GET', `/me/judging/rounds/${round1.id}`, judge1)).status === 404, 'a draft round is invisible to its judges');
ok((await call('PUT', `${R}/status`, admin, { status: 'OPEN' })).status === 200, 'the round opens for scoring');
ok((await call('POST', `${R}/entries`, admin, { all: true })).status === 409, 'the teams in an open round cannot change');
ok((await call('PATCH', R, admin, { criteria: [criteria[0]] })).status === 409, 'nor can its criteria');
ok((await call('POST', `${T}/leave`, p2.token)).status === 409, 'a team in an open round is locked for its members');
r = await call('POST', `${T}/join`, p5.token, { code: Bt.joinCode });
ok(r.status === 409, 'and nobody can join it', r.text);

// ------------------------------------------------------------------ judging: scoring
r = await call('GET', '/me/judging', judge1);
const mineRound = r.json.rounds.find((x) => x.roundId === round1.id);
ok(mineRound && mineRound.teams === 3 && mineRound.scored === 0 && mineRound.event.slug === SLUG, 'a judge sees the rounds they are assigned to', r.text.slice(0, 200));
ok((await call('GET', '/me/judging', participantStaff)).json.rounds.length === 0, 'someone who is not a judge sees none');
ok((await call('GET', `/me/judging/rounds/${round1.id}`, participantStaff)).status === 404, 'and cannot open a round');
r = await call('GET', `/me/judging/rounds/${round1.id}`, judge1);
ok(r.status === 200 && r.json.teams.length === 3 && r.json.criteria.length === 2 && r.json.teams.every((t) => t.values === null), 'the judge opens the round: teams and criteria, nothing scored yet', r.text.slice(0, 200));
const score = (who, team, values, comment) => call('PUT', `/me/judging/rounds/${round1.id}/teams/${team.id}`, who, { values, comment });
r = await score(judge1, A, { idea: 11, build: 'x' });
ok(r.status === 422 && r.json.error.details.idea && r.json.error.details.build, 'out-of-range or missing scores are refused, per criterion', r.text);
ok((await score(judge1, A, { idea: 9 })).status === 422, 'every criterion must be scored');
ok((await score(judge1, { id: 'nope' }, { idea: 5, build: 5 })).status === 404, 'a team that is not in the round is a 404');
ok((await score(participantStaff, A, { idea: 5, build: 5 })).status === 404, 'a non-judge cannot score');
ok((await score(null, A, { idea: 5, build: 5 })).status === 401, 'scoring needs a login');
ok((await score(judge1, A, { idea: 9, build: 8 }, 'Strong demo')).status === 204, 'a judge scores a team');
ok((await score(judge1, A, { idea: 9, build: 8 }, 'Strong demo, clear pitch')).status === 204 && (await prisma.score.count({ where: { roundId: round1.id, teamId: A.id, judgeId: judge1Id } })) === 1, 'rescoring updates the same score (one per judge per team)');
await score(judge1, Bt, { idea: 5, build: 5 }); await score(judge1, G, { idea: 7, build: 7 });
await score(judge2, A, { idea: 10, build: 10 }); await score(judge2, Bt, { idea: 4, build: 6 }, 'Needs polish'); await score(judge2, G, { idea: 7, build: 7 });
r = await call('GET', `/me/judging/rounds/${round1.id}`, judge1);
ok(r.json.teams.find((t) => t.teamId === A.id).total === 82.5 && r.json.teams.find((t) => t.teamId === A.id).comment === 'Strong demo, clear pitch', 'a judge sees only their own scores and totals', r.text.slice(0, 200));

// a judge who is on a team can neither see nor score it
await prisma.teamMember.create({ data: { teamId: G.id, eventId: ev.id, userId: judge1Id } });
r = await call('GET', `/me/judging/rounds/${round1.id}`, judge1);
ok(r.json.teams.length === 2 && !r.json.teams.some((t) => t.teamId === G.id), 'a judge does not see a team they belong to');
ok((await score(judge1, G, { idea: 1, build: 1 })).status === 403, 'and cannot score it');
await prisma.teamMember.deleteMany({ where: { teamId: G.id, userId: judge1Id } });

// ------------------------------------------------------------------ leaderboard, closing, publishing
r = await call('GET', `${R}/leaderboard`, admin);
const rank = (id) => r.json.rows.find((x) => x.teamId === id);
ok(r.status === 200 && r.json.rows.map((x) => x.teamId).join() === [A.id, G.id, Bt.id].join(), 'the leaderboard orders teams by score', JSON.stringify(r.json.rows.map((x) => [x.name, x.total, x.rank])));
ok(rank(A.id).total === 91.25 && rank(A.id).rank === 1 && rank(G.id).total === 70 && rank(G.id).rank === 2 && rank(Bt.id).total === 52.5 && rank(Bt.id).rank === 3, 'scores average the judges (91.25 / 70 / 52.5) and rank 1-2-3', JSON.stringify(r.json.rows.map((x) => [x.total, x.rank])));
ok(rank(A.id).judges === 2 && rank(A.id).expectedJudges === 2 && rank(A.id).scores.length === 2, 'the organizer sees who has scored and each judge\'s marks');
ok((await call('GET', `${R}/leaderboard`, judge1)).status === 403, 'a judge cannot read the leaderboard');
ok((await call('PUT', `${R}/publish`, admin, { published: true })).status === 409, 'results cannot be published while the round is open');
ok((await call('PUT', `${R}/status`, admin, { status: 'DRAFT' })).status === 409, 'a round with scores cannot go back to a draft');
r = await view(p1);
ok(r.results.length === 0, 'teams see nothing before the results are published');
ok((await call('PUT', `${R}/status`, admin, { status: 'CLOSED' })).status === 200, 'the round closes');
r = await score(judge1, A, { idea: 1, build: 1 });
ok(r.status === 409 && r.json.error.code === 'ROUND_CLOSED', 'and scoring stops', r.text);
r = await view(p1);
ok(r.results.length === 0, 'closed but unpublished: teams still see nothing');
ok((await call('PUT', `${R}/publish`, admin, { published: true })).status === 200, 'organizer publishes the results');
r = await view(p1);
ok(r.results.length === 1 && r.results[0].rank === 1 && r.results[0].of === 3 && r.results[0].total === 91.25 && r.results[0].criteria.length === 2, 'the winning team sees its rank, score and criteria', JSON.stringify(r.results));
ok(r.results[0].comments.length === 0 && !JSON.stringify(r).includes(`Beta ${stamp}`), 'comments stay private by default, and other teams are never named');
await call('PATCH', R, admin, { showComments: true });
r = await view(p1);
ok(r.results[0].comments.join('|') === 'Strong demo, clear pitch', 'with comments switched on the team sees the feedback (without the judge\'s name)', JSON.stringify(r.results[0].comments));
ok(!JSON.stringify(r).includes('JT judge'), 'judges are never named to teams');
r = await view(p3);
ok(r.results[0].rank === 3 && r.results[0].comments.join('|') === 'Needs polish', 'every team sees its own result');
ok((await call('PUT', `${R}/status`, admin, { status: 'OPEN' })).status === 409, 'published results block reopening');
ok((await call('PUT', `${R}/publish`, admin, { published: false })).status === 200 && (await call('PUT', `${R}/status`, admin, { status: 'OPEN' })).status === 200, 'unpublish, then reopen');
ok((await view(p1)).results.length === 0, 'unpublishing hides the results again');
await call('PUT', `${R}/status`, admin, { status: 'CLOSED' });

// csv export, with a hostile team name
await call('PATCH', `${TO}/${G.id}`, admin, { name: `=HYPERLINK("x")${stamp}` });
const csv = await fetch(`${B}${R.replace(base, base)}/leaderboard.csv`, { headers: { Authorization: `Bearer ${admin}` } });
const csvText = await csv.text();
ok(csv.status === 200 && csv.headers.get('content-type').startsWith('text/csv') && csvText.startsWith('Rank,Team,Score (%),Judges,Idea (%),Build (%)'), 'the leaderboard exports as CSV', csvText.slice(0, 120));
ok(csvText.includes("'=HYPERLINK") && !/(^|,)=HYPERLINK/m.test(csvText), 'team names that look like formulas are neutralised in the export');
await call('PATCH', `${TO}/${G.id}`, admin, { name: `Gamma ${stamp}` });

// ------------------------------------------------------------------ shortlisting and deletion
r = await call('POST', J, admin, { name: `Final ${stamp}`, criteria: [criteria[0]] });
const final = r.json.rounds.find((x) => x.name === `Final ${stamp}`);
const F = `${J}/${final.id}`;
ok((await call('POST', `${F}/entries`, admin, { fromRoundId: final.id, top: 2 })).status === 400, 'a round cannot shortlist from itself');
ok((await call('POST', `${F}/entries`, admin, { fromRoundId: round1.id, top: 2 })).json.added === 2, 'the top two teams go through to the next round');
r = await call('GET', `${F}/entries`, admin);
ok(r.json.teams.map((t) => t.id).sort().join() === [A.id, G.id].sort().join(), 'exactly the top two are entered', r.text);
ok((await call('DELETE', `${F}/entries/${G.id}`, admin)).status === 200, 'organizers can drop a team while the round is a draft');
ok((await call('DELETE', R, admin)).status === 409, 'a round with scores cannot be deleted');
ok((await call('DELETE', F, judge1)).status === 403, 'a judge cannot delete rounds');
ok((await call('DELETE', F, admin)).status === 204, 'a round without scores can be deleted');

// deleting a team removes it from rounds and results
ok((await call('DELETE', `${TO}/${Bt.id}`, admin)).status === 204 && (await prisma.score.count({ where: { teamId: Bt.id } })) === 0, 'deleting a team removes its scores too');
r = await call('GET', `${R}/leaderboard`, admin);
ok(r.json.rows.length === 2, 'and it leaves the leaderboard');

// ------------------------------------------------------------------ cleanup
await call('PUT', portalUrl, admin, { hidden: {}, welcome: {}, teams: { enabled: false, maxSize: 4 } });
await prisma.judgingRound.deleteMany({ where: { eventId: ev.id, name: { endsWith: String(stamp) } } });
await prisma.team.deleteMany({ where: { eventId: ev.id, OR: [{ name: { endsWith: String(stamp) } }, { members: { some: { userId: { in: users } } } }] } });
await prisma.qrPass.deleteMany({ where: { subjectType: 'SUBMISSION', subjectId: { in: subs } } });
await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: { in: [...subs, round1.id, final.id, A.id, Bt.id, G.id, alphaId] } }, { actorId: { in: [...users, judge1Id] }, action: { startsWith: 'judging.' } }, { actorId: { in: users } }] } });
await prisma.formSubmission.deleteMany({ where: { id: { in: subs } } });
await prisma.user.deleteMany({ where: { id: { in: users } } });
const left = (await prisma.user.count({ where: { email: { contains: String(stamp) } } })) + (await prisma.team.count({ where: { name: { endsWith: String(stamp) } } })) + (await prisma.judgingRound.count({ where: { name: { endsWith: String(stamp) } } }));
ok(left === 0, 'cleanup removed everything this test created', String(left));
await prisma.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
