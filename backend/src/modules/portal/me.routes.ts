import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { handler, HttpError } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import * as portal from './portal.service';
import * as shifts from '../shifts/shifts.service';
import * as teams from '../teams/teams.service';
import * as judging from '../judging/judging.service';

/** The signed-in person's own view: their registrations, tasks and assignments. Not tied to any organization. */
export const meRouter = Router();
meRouter.use(authenticate);

const currentUser = async (id: string) => {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, name: true, isActive: true } });
  if (!user || !user.isActive) throw HttpError.unauthorized();
  return user;
};

meRouter.get('/participations', handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ participations: await portal.listParticipations(await currentUser(req.user!.id)) });
}));

meRouter.get('/events/:slug', handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await portal.accountView(await currentUser(req.user!.id), req.params.slug as string));
}));

meRouter.patch('/tasks/:taskId', handler(async (req, res) => {
  res.json({ task: await portal.updateMyTask(await currentUser(req.user!.id), req.params.taskId as string, req.body) });
}));

// Volunteers pick and drop their own shifts. Everything is re-checked server-side (approved volunteer, capacity, clashes).
meRouter.put('/shifts/:shiftId', handler(async (req, res) => {
  await shifts.joinMyShift(await currentUser(req.user!.id), req.params.shiftId as string);
  res.status(204).end();
}));

meRouter.delete('/shifts/:shiftId', handler(async (req, res) => {
  await shifts.leaveMyShift(await currentUser(req.user!.id), req.params.shiftId as string);
  res.status(204).end();
}));

// Teams: create, join with a code, leave, and (leader) rename / remove a teammate. Rules live in teams.service.
const eventIdOf = async (slug: string) => {
  const e = await prisma.event.findUnique({ where: { slug }, select: { id: true } });
  if (!e) throw HttpError.notFound('Event not found');
  return e.id;
};

meRouter.post('/events/:slug/team', handler(async (req, res) => {
  await teams.createMyTeam(await currentUser(req.user!.id), await eventIdOf(req.params.slug as string), (req.body as { name?: unknown }).name);
  res.status(201).end();
}));
meRouter.post('/events/:slug/team/join', handler(async (req, res) => {
  await teams.joinMyTeam(await currentUser(req.user!.id), await eventIdOf(req.params.slug as string), (req.body as { code?: unknown }).code);
  res.status(204).end();
}));
meRouter.post('/events/:slug/team/leave', handler(async (req, res) => {
  await teams.leaveMyTeam(await currentUser(req.user!.id), await eventIdOf(req.params.slug as string));
  res.status(204).end();
}));
meRouter.patch('/events/:slug/team', handler(async (req, res) => {
  await teams.renameMyTeam(await currentUser(req.user!.id), await eventIdOf(req.params.slug as string), (req.body as { name?: unknown }).name);
  res.status(204).end();
}));
meRouter.delete('/events/:slug/team/members/:userId', handler(async (req, res) => {
  await teams.removeTeammate(await currentUser(req.user!.id), await eventIdOf(req.params.slug as string), req.params.userId as string);
  res.status(204).end();
}));

// Judging, from the judge's side: only rounds they are assigned to.
meRouter.get('/judging', handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ rounds: await judging.myRounds(req.user!.id) });
}));
meRouter.get('/judging/rounds/:roundId', handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await judging.myRoundDetail(req.user!.id, req.params.roundId as string));
}));
meRouter.put('/judging/rounds/:roundId/teams/:teamId', handler(async (req, res) => {
  await judging.submitScore(req.user!.id, req.params.roundId as string, req.params.teamId as string, req.body);
  res.status(204).end();
}));
