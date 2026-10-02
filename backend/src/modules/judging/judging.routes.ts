import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg } from '../events/event-access';
import * as judging from './judging.service';

/** Mounted at /organizations/:orgId/events/:eventId/judging. Organizer side; judges score through /me/judging. */
export const judgingRouter = Router({ mergeParams: true });
judgingRouter.use(authenticate);
const guard = [requirePermission(P.JUDGING_MANAGE), eventInOrg];

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  roundId: req.params.roundId as string,
});
const rounds = async (eventId: string) => ({ rounds: await judging.listRounds(eventId) });

judgingRouter.get('/rounds', ...guard, handler(async (req, res) => { res.json(await rounds(ids(req).eventId)); }));

judgingRouter.post('/rounds', ...guard, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  await judging.createRound(req.user!.id, orgId, eventId, judging.roundInputSchema.parse(req.body));
  res.status(201).json(await rounds(eventId));
}));

judgingRouter.patch('/rounds/:roundId', ...guard, handler(async (req, res) => {
  const { orgId, eventId, roundId } = ids(req);
  await judging.updateRound(req.user!.id, orgId, eventId, roundId, judging.roundPatchSchema.parse(req.body));
  res.json(await rounds(eventId));
}));

judgingRouter.delete('/rounds/:roundId', ...guard, handler(async (req, res) => {
  const { orgId, eventId, roundId } = ids(req);
  await judging.deleteRound(req.user!.id, orgId, eventId, roundId);
  res.status(204).end();
}));

judgingRouter.put('/rounds/:roundId/judges', ...guard, handler(async (req, res) => {
  const { orgId, eventId, roundId } = ids(req);
  const { userIds } = z.object({ userIds: z.array(z.string()).max(50) }).parse(req.body);
  await judging.setJudges(req.user!.id, orgId, eventId, roundId, userIds);
  res.json(await rounds(eventId));
}));

judgingRouter.get('/rounds/:roundId/entries', ...guard, handler(async (req, res) => {
  const { eventId, roundId } = ids(req);
  res.json({ teams: await judging.listEntries(eventId, roundId) });
}));

judgingRouter.post('/rounds/:roundId/entries', ...guard, handler(async (req, res) => {
  const { orgId, eventId, roundId } = ids(req);
  const body = z.union([
    z.object({ teamIds: z.array(z.string()).min(1).max(500) }),
    z.object({ all: z.literal(true) }),
    z.object({ fromRoundId: z.string(), top: z.number().int().min(1).max(500) }),
  ]).parse(req.body);
  let added = 0;
  if ('teamIds' in body) { await judging.addEntries(req.user!.id, orgId, eventId, roundId, body.teamIds); added = body.teamIds.length; }
  else if ('all' in body) added = await judging.addAllTeams(req.user!.id, orgId, eventId, roundId);
  else added = await judging.shortlist(req.user!.id, orgId, eventId, roundId, body.fromRoundId, body.top);
  res.status(201).json({ added, ...(await rounds(eventId)) });
}));

judgingRouter.delete('/rounds/:roundId/entries/:teamId', ...guard, handler(async (req, res) => {
  const { orgId, eventId, roundId } = ids(req);
  await judging.removeEntry(req.user!.id, orgId, eventId, roundId, req.params.teamId as string);
  res.json(await rounds(eventId));
}));

judgingRouter.put('/rounds/:roundId/status', ...guard, handler(async (req, res) => {
  const { orgId, eventId, roundId } = ids(req);
  const { status } = z.object({ status: z.enum(['DRAFT', 'OPEN', 'CLOSED']) }).parse(req.body);
  await judging.setStatus(req.user!.id, orgId, eventId, roundId, status);
  res.json(await rounds(eventId));
}));

judgingRouter.put('/rounds/:roundId/publish', ...guard, handler(async (req, res) => {
  const { orgId, eventId, roundId } = ids(req);
  const { published } = z.object({ published: z.boolean() }).parse(req.body);
  await judging.setPublished(req.user!.id, orgId, eventId, roundId, published);
  res.json(await rounds(eventId));
}));

judgingRouter.get('/rounds/:roundId/leaderboard', ...guard, handler(async (req, res) => {
  const { eventId, roundId } = ids(req);
  res.setHeader('Cache-Control', 'no-store');
  res.json(await judging.leaderboardFor(eventId, roundId));
}));

judgingRouter.get('/rounds/:roundId/leaderboard.csv', ...guard, handler(async (req, res) => {
  const { eventId, roundId } = ids(req);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="leaderboard.csv"');
  res.send(await judging.leaderboardCsv(eventId, roundId));
}));
