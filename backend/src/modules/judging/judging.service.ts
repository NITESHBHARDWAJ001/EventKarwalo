import { z } from 'zod';
import type { JudgingStatus } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { assertOrgMembers } from '../assignments/assignments.service';
import { criteriaSchema, leaderboard, judgeTotal, validateValues, type Criterion, type ScoreValues } from './judging-math';

/**
 * Judging: rounds with criteria, judges, the teams in them, scores, and a leaderboard.
 *  - organizers (judging.manage) set a round up while it is a DRAFT, open it for scoring, close it, and publish results;
 *  - judges score only the rounds they are assigned to, only while OPEN, and never a team they belong to;
 *  - teams see results only for rounds the organizer published.
 */

export const roundInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  subEventId: z.string().nullish(),
  criteria: criteriaSchema.default([]),
});
export const roundPatchSchema = z.object({
  name: z.string().trim().min(2).max(80), subEventId: z.string().nullable(), criteria: criteriaSchema, showComments: z.boolean(),
}).partial();

const readCriteria = (raw: unknown): Criterion[] => {
  const r = criteriaSchema.safeParse(raw);
  return r.success ? r.data : [];
};

async function getRound(eventId: string, roundId: string) {
  const r = await prisma.judgingRound.findFirst({ where: { id: roundId, eventId } });
  if (!r) throw HttpError.notFound('Round not found');
  return r;
}
const needDraft = (status: JudgingStatus, what: string) => {
  if (status !== 'DRAFT') throw HttpError.conflict(`${what} can only be changed while the round is a draft`);
};

// ---------------------------------------------------------------- organizer: rounds

export async function listRounds(eventId: string) {
  const rounds = await prisma.judgingRound.findMany({
    where: { eventId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    include: { judges: { include: { user: { select: { id: true, name: true, email: true } } } }, entries: { select: { teamId: true } }, _count: { select: { scores: true } } },
  });
  return rounds.map((r) => ({
    id: r.id, name: r.name, subEventId: r.subEventId, status: r.status, criteria: readCriteria(r.criteria),
    resultsPublished: r.resultsPublished, showComments: r.showComments,
    judges: r.judges.map((j) => j.user), entries: r.entries.length, scoresGiven: r._count.scores,
  }));
}

export async function createRound(actorId: string, orgId: string, eventId: string, input: z.infer<typeof roundInputSchema>) {
  if (input.subEventId && !(await prisma.subEvent.count({ where: { id: input.subEventId, eventId } }))) throw HttpError.badRequest('That competition does not belong to this event');
  const position = await prisma.judgingRound.count({ where: { eventId } });
  const round = await prisma.judgingRound.create({ data: { orgId, eventId, name: input.name, subEventId: input.subEventId ?? null, criteria: input.criteria, position } });
  await audit({ actorId, orgId, eventId, action: 'judging.round_created', entity: 'judging_round', entityId: round.id, metadata: { name: round.name } });
  return round;
}

export async function updateRound(actorId: string, orgId: string, eventId: string, roundId: string, patch: z.infer<typeof roundPatchSchema>) {
  const round = await getRound(eventId, roundId);
  if (patch.criteria) needDraft(round.status, 'Criteria');
  if (patch.subEventId) {
    needDraft(round.status, 'The competition');
    if (!(await prisma.subEvent.count({ where: { id: patch.subEventId, eventId } }))) throw HttpError.badRequest('That competition does not belong to this event');
  }
  await prisma.judgingRound.update({ where: { id: roundId }, data: patch });
  await audit({ actorId, orgId, eventId, action: 'judging.round_updated', entity: 'judging_round', entityId: roundId, metadata: { fields: Object.keys(patch) } });
}

export async function deleteRound(actorId: string, orgId: string, eventId: string, roundId: string) {
  const round = await getRound(eventId, roundId);
  if (await prisma.score.count({ where: { roundId } })) throw HttpError.conflict('This round already has scores: close it instead of deleting it');
  await prisma.judgingRound.delete({ where: { id: roundId } });
  await audit({ actorId, orgId, eventId, action: 'judging.round_deleted', entity: 'judging_round', entityId: roundId, metadata: { name: round.name } });
}

// ---------------------------------------------------------------- organizer: judges and entries

export async function setJudges(actorId: string, orgId: string, eventId: string, roundId: string, userIds: string[]) {
  const round = await getRound(eventId, roundId);
  const wanted = [...new Set(userIds)];
  await assertOrgMembers(orgId, wanted);
  const current = await prisma.judgingRoundJudge.findMany({ where: { roundId } });
  const removing = current.filter((c) => !wanted.includes(c.userId));
  for (const r of removing) {
    if (await prisma.score.count({ where: { roundId, judgeId: r.userId } })) throw HttpError.conflict('A judge who has already scored cannot be removed');
  }
  // A judge can't be on a team they would have to score: keep the panel clean before scoring starts.
  const onTeams = await prisma.teamMember.findMany({ where: { eventId, userId: { in: wanted }, team: { entries: { some: { roundId } } } }, select: { userId: true } });
  if (onTeams.length && round.status !== 'DRAFT') throw HttpError.conflict('A judge on a team in this round cannot be added');
  await prisma.$transaction([
    prisma.judgingRoundJudge.deleteMany({ where: { roundId, userId: { notIn: wanted } } }),
    prisma.judgingRoundJudge.createMany({ data: wanted.filter((id) => !current.some((c) => c.userId === id)).map((userId) => ({ roundId, userId })), skipDuplicates: true }),
  ]);
  await audit({ actorId, orgId, eventId, action: 'judging.judges_set', entity: 'judging_round', entityId: roundId, metadata: { count: wanted.length } });
}

export async function listEntries(eventId: string, roundId: string) {
  await getRound(eventId, roundId);
  const entries = await prisma.roundEntry.findMany({ where: { roundId }, include: { team: { select: { id: true, name: true } } }, orderBy: { team: { name: 'asc' } } });
  return entries.map((e) => e.team);
}

export async function addEntries(actorId: string, orgId: string, eventId: string, roundId: string, teamIds: string[]) {
  const round = await getRound(eventId, roundId);
  needDraft(round.status, 'The teams in a round');
  const teams = await prisma.team.findMany({ where: { id: { in: teamIds }, eventId }, select: { id: true } });
  if (teams.length !== new Set(teamIds).size) throw HttpError.badRequest('Some of those teams are not in this event');
  await prisma.roundEntry.createMany({ data: teams.map((t) => ({ roundId, teamId: t.id })), skipDuplicates: true });
  await audit({ actorId, orgId, eventId, action: 'judging.entries_added', entity: 'judging_round', entityId: roundId, metadata: { count: teams.length } });
}

/** Every team of the event (or of the round's competition). */
export async function addAllTeams(actorId: string, orgId: string, eventId: string, roundId: string) {
  const round = await getRound(eventId, roundId);
  const teams = await prisma.team.findMany({ where: { eventId, ...(round.subEventId ? { subEventId: round.subEventId } : {}), members: { some: {} } }, select: { id: true } });
  await addEntries(actorId, orgId, eventId, roundId, teams.map((t) => t.id));
  return teams.length;
}

/** The top N teams of an earlier round go through to this one. */
export async function shortlist(actorId: string, orgId: string, eventId: string, roundId: string, fromRoundId: string, top: number) {
  if (fromRoundId === roundId) throw HttpError.badRequest('Choose an earlier round');
  const from = await getRound(eventId, fromRoundId);
  if (from.status === 'DRAFT') throw HttpError.conflict('That round has no results yet');
  const board = (await computeBoard(eventId, fromRoundId)).rows.filter((r) => r.rank !== null && r.rank <= top);
  await addEntries(actorId, orgId, eventId, roundId, board.map((r) => r.teamId));
  return board.length;
}

export async function removeEntry(actorId: string, orgId: string, eventId: string, roundId: string, teamId: string) {
  const round = await getRound(eventId, roundId);
  needDraft(round.status, 'The teams in a round');
  const r = await prisma.roundEntry.deleteMany({ where: { roundId, teamId } });
  if (!r.count) throw HttpError.notFound('That team is not in this round');
  await audit({ actorId, orgId, eventId, action: 'judging.entry_removed', entity: 'judging_round', entityId: roundId, metadata: { teamId } });
}

// ---------------------------------------------------------------- organizer: lifecycle

export async function setStatus(actorId: string, orgId: string, eventId: string, roundId: string, status: JudgingStatus) {
  const round = await getRound(eventId, roundId);
  if (round.status === status) return;
  if (status === 'OPEN') {
    if (round.status === 'CLOSED' && round.resultsPublished) throw HttpError.conflict('Unpublish the results before reopening the round');
    if (round.status === 'DRAFT') {
      const criteria = readCriteria(round.criteria);
      const [judges, entries] = await Promise.all([prisma.judgingRoundJudge.count({ where: { roundId } }), prisma.roundEntry.count({ where: { roundId } })]);
      if (!criteria.length) throw HttpError.conflict('Add at least one scoring criterion first');
      if (!judges) throw HttpError.conflict('Add at least one judge first');
      if (!entries) throw HttpError.conflict('Add at least one team first');
    }
  }
  if (status === 'DRAFT') {
    if (await prisma.score.count({ where: { roundId } })) throw HttpError.conflict('This round has scores, so it cannot go back to a draft');
  }
  await prisma.judgingRound.update({ where: { id: roundId }, data: { status, ...(status !== 'CLOSED' ? { resultsPublished: false } : {}) } });
  await audit({ actorId, orgId, eventId, action: `judging.round_${status.toLowerCase()}`, entity: 'judging_round', entityId: roundId, metadata: { from: round.status } });
}

export async function setPublished(actorId: string, orgId: string, eventId: string, roundId: string, published: boolean) {
  const round = await getRound(eventId, roundId);
  if (published && round.status !== 'CLOSED') throw HttpError.conflict('Close the round before publishing its results');
  await prisma.judgingRound.update({ where: { id: roundId }, data: { resultsPublished: published } });
  await audit({ actorId, orgId, eventId, action: published ? 'judging.results_published' : 'judging.results_unpublished', entity: 'judging_round', entityId: roundId });
}

// ---------------------------------------------------------------- the leaderboard

async function computeBoard(eventId: string, roundId: string) {
  const round = await getRound(eventId, roundId);
  const criteria = readCriteria(round.criteria);
  const [entries, scores, judges] = await Promise.all([
    prisma.roundEntry.findMany({ where: { roundId }, include: { team: { select: { id: true, name: true, members: { select: { userId: true } } } } } }),
    prisma.score.findMany({ where: { roundId }, include: { judge: { select: { id: true, name: true } } } }),
    prisma.judgingRoundJudge.findMany({ where: { roundId }, select: { userId: true } }),
  ]);
  const byTeam = new Map<string, typeof scores>();
  for (const s of scores) byTeam.set(s.teamId, [...(byTeam.get(s.teamId) ?? []), s]);
  const rows = leaderboard(criteria, entries.map((e) => ({
    teamId: e.teamId,
    scores: (byTeam.get(e.teamId) ?? []).map((s) => ({ judgeId: s.judgeId, values: s.values as ScoreValues, comment: s.comment })),
  })));
  const teamName = new Map(entries.map((e) => [e.teamId, e.team.name]));
  // How many judges are expected to score each team (a judge on the team itself is excluded).
  const expected = (teamId: string) => {
    const members = new Set(entries.find((e) => e.teamId === teamId)!.team.members.map((m) => m.userId));
    return judges.filter((j) => !members.has(j.userId)).length;
  };
  return { round, criteria, rows: rows.map((r) => ({ ...r, name: teamName.get(r.teamId)!, expectedJudges: expected(r.teamId) })), byTeam };
}

/** Organizer's full view: per-team results plus each judge's scores and comments. */
export async function leaderboardFor(eventId: string, roundId: string) {
  const { round, criteria, rows, byTeam } = await computeBoard(eventId, roundId);
  return {
    round: { id: round.id, name: round.name, status: round.status, resultsPublished: round.resultsPublished, showComments: round.showComments },
    criteria,
    rows: rows.map((r) => ({
      ...r,
      scores: (byTeam.get(r.teamId) ?? []).map((s) => ({ judge: s.judge.name, total: judgeTotal(criteria, s.values as ScoreValues), values: s.values as ScoreValues, comment: s.comment })),
    })),
  };
}

const csvCell = (v: unknown) => {
  const t = String(v ?? '');
  // Guard against spreadsheet formula injection from team names/comments, then quote.
  const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function leaderboardCsv(eventId: string, roundId: string) {
  const board = await leaderboardFor(eventId, roundId);
  const head = ['Rank', 'Team', 'Score (%)', 'Judges', ...board.criteria.map((c) => `${c.label} (%)`)];
  const lines = [head, ...board.rows.map((r) => [r.rank ?? '', r.name, r.total ?? '', `${r.judges}/${r.expectedJudges}`, ...board.criteria.map((c) => r.criteria[c.id] ?? '')])];
  return lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- the judge's own side

export async function myRounds(userId: string) {
  const assigned = await prisma.judgingRoundJudge.findMany({
    where: { userId, round: { status: { not: 'DRAFT' } } },
    include: { round: { include: { entries: { select: { teamId: true, team: { select: { members: { select: { userId: true } } } } } }, scores: { where: { judgeId: userId }, select: { id: true } } } } },
    orderBy: { round: { createdAt: 'desc' } },
  });
  const events = await prisma.event.findMany({ where: { id: { in: [...new Set(assigned.map((a) => a.round.eventId))] } }, select: { id: true, name: true, slug: true } });
  const ev = new Map(events.map((e) => [e.id, e]));
  return assigned.map((a) => ({
    roundId: a.roundId, name: a.round.name, status: a.round.status, event: ev.get(a.round.eventId) ?? null,
    teams: a.round.entries.filter((e) => !e.team.members.some((m) => m.userId === userId)).length, scored: a.round.scores.length,
  }));
}

async function judgeContext(userId: string, roundId: string) {
  const assignment = await prisma.judgingRoundJudge.findUnique({ where: { roundId_userId: { roundId, userId } }, include: { round: true } });
  // Not assigned, or still a draft: the round does not exist as far as this person is concerned.
  if (!assignment || assignment.round.status === 'DRAFT') throw HttpError.notFound('Round not found');
  return assignment.round;
}

export async function myRoundDetail(userId: string, roundId: string) {
  const round = await judgeContext(userId, roundId);
  const criteria = readCriteria(round.criteria);
  const [entries, mine, event] = await Promise.all([
    prisma.roundEntry.findMany({ where: { roundId }, include: { team: { select: { id: true, name: true, members: { select: { userId: true, user: { select: { name: true } } } } } } }, orderBy: { team: { name: 'asc' } } }),
    prisma.score.findMany({ where: { roundId, judgeId: userId } }),
    prisma.event.findUnique({ where: { id: round.eventId }, select: { name: true, slug: true } }),
  ]);
  const scoreOf = new Map(mine.map((s) => [s.teamId, s]));
  return {
    round: { id: round.id, name: round.name, status: round.status }, event, criteria,
    teams: entries
      // A judge never sees (or scores) a team they belong to.
      .filter((e) => !e.team.members.some((m) => m.userId === userId))
      .map((e) => {
        const s = scoreOf.get(e.teamId);
        return { teamId: e.teamId, name: e.team.name, members: e.team.members.map((m) => m.user.name), values: (s?.values as ScoreValues | undefined) ?? null, comment: s?.comment ?? '', total: s ? judgeTotal(criteria, s.values as ScoreValues) : null };
      }),
  };
}

export async function submitScore(userId: string, roundId: string, teamId: string, body: unknown) {
  const round = await judgeContext(userId, roundId);
  if (round.status !== 'OPEN') throw new HttpError(409, 'This round is closed for scoring', 'ROUND_CLOSED');
  const entry = await prisma.roundEntry.findUnique({ where: { roundId_teamId: { roundId, teamId } }, include: { team: { select: { members: { select: { userId: true } } } } } });
  if (!entry) throw HttpError.notFound('That team is not in this round');
  if (entry.team.members.some((m) => m.userId === userId)) throw HttpError.forbidden('You cannot score a team you belong to');
  const parsed = z.object({ values: z.unknown(), comment: z.string().trim().max(1000).nullish() }).parse(body);
  const checked = validateValues(readCriteria(round.criteria), parsed.values);
  if (!checked.ok) throw new HttpError(422, 'Please check the scores', 'SCORE_INVALID', checked.errors);
  const comment = parsed.comment || null;
  await prisma.score.upsert({
    where: { roundId_teamId_judgeId: { roundId, teamId, judgeId: userId } },
    update: { values: checked.values, comment },
    create: { roundId, teamId, judgeId: userId, values: checked.values, comment },
  });
  await audit({ actorId: userId, orgId: round.orgId, eventId: round.eventId, action: 'judging.score_submitted', entity: 'judging_round', entityId: roundId, metadata: { teamId } });
}

// ---------------------------------------------------------------- what a team may see

/** Results of the rounds an organizer has published, for the rounds this team was in. */
export async function resultsForTeam(eventId: string, teamId: string) {
  const rounds = await prisma.judgingRound.findMany({ where: { eventId, resultsPublished: true, status: 'CLOSED', entries: { some: { teamId } } }, orderBy: { position: 'asc' } });
  const out = [];
  for (const r of rounds) {
    const { rows, criteria, byTeam } = await computeBoard(eventId, r.id);
    const mine = rows.find((x) => x.teamId === teamId);
    if (!mine || mine.rank === null) continue;
    out.push({
      round: r.name, rank: mine.rank, of: rows.filter((x) => x.rank !== null).length, total: mine.total,
      criteria: criteria.map((c) => ({ label: c.label, percent: mine.criteria[c.id] ?? 0 })),
      comments: r.showComments ? (byTeam.get(teamId) ?? []).map((s) => s.comment).filter((c): c is string => !!c) : [],
    });
  }
  return out;
}
