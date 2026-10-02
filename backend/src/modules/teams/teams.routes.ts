import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg } from '../events/event-access';
import * as teams from './teams.service';

/** Mounted at /organizations/:orgId/events/:eventId/teams. */
export const teamsRouter = Router({ mergeParams: true });
teamsRouter.use(authenticate);

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  teamId: req.params.teamId as string,
});

teamsRouter.get('/', requirePermission(P.JUDGING_MANAGE), eventInOrg, handler(async (req, res) => {
  res.json({ teams: await teams.listTeams(ids(req).eventId) });
}));

teamsRouter.get('/unassigned', requirePermission(P.JUDGING_MANAGE), eventInOrg, handler(async (req, res) => {
  res.json({ people: await teams.unassignedParticipants(ids(req).eventId) });
}));

teamsRouter.post('/', requirePermission(P.JUDGING_MANAGE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.status(201).json({ team: await teams.createTeamAsOrganizer(req.user!.id, orgId, eventId, teams.teamInputSchema.parse(req.body)) });
}));

teamsRouter.patch('/:teamId', requirePermission(P.JUDGING_MANAGE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, teamId } = ids(req);
  await teams.updateTeamAsOrganizer(req.user!.id, orgId, eventId, teamId, teams.teamPatchSchema.parse(req.body));
  res.json({ teams: await teams.listTeams(eventId) });
}));

teamsRouter.delete('/:teamId', requirePermission(P.JUDGING_MANAGE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, teamId } = ids(req);
  await teams.deleteTeamAsOrganizer(req.user!.id, orgId, eventId, teamId);
  res.status(204).end();
}));

teamsRouter.post('/:teamId/members', requirePermission(P.JUDGING_MANAGE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, teamId } = ids(req);
  const { userId } = z.object({ userId: z.string().min(1) }).parse(req.body);
  await teams.addMemberAsOrganizer(req.user!.id, orgId, eventId, teamId, userId);
  res.status(201).json({ teams: await teams.listTeams(eventId) });
}));

teamsRouter.delete('/:teamId/members/:userId', requirePermission(P.JUDGING_MANAGE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, teamId } = ids(req);
  await teams.removeMemberAsOrganizer(req.user!.id, orgId, eventId, teamId, req.params.userId as string);
  res.json({ teams: await teams.listTeams(eventId) });
}));
