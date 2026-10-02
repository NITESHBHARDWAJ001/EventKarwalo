import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import * as shifts from './shifts.service';

/** Mounted at /organizations/:orgId/events/:eventId/shifts. Shifts are duty assignments, so they use the task permissions. */
export const shiftsRouter = Router({ mergeParams: true });
shiftsRouter.use(authenticate, requireEventFeature('tasks_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  shiftId: req.params.shiftId as string,
});

shiftsRouter.get('/', requirePermission(P.TASK_VIEW), eventInOrg, handler(async (req, res) => {
  res.json({ shifts: await shifts.listShifts(ids(req).eventId) });
}));

shiftsRouter.get('/eligible', requirePermission(P.TASK_ASSIGN), eventInOrg, handler(async (req, res) => {
  res.json({ volunteers: await shifts.eligibleVolunteers(ids(req).eventId) });
}));

shiftsRouter.post('/', requirePermission(P.TASK_CREATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.status(201).json({ shift: await shifts.createShift(req.user!.id, orgId, eventId, shifts.shiftInputSchema.parse(req.body)) });
}));

shiftsRouter.patch('/:shiftId', requirePermission(P.TASK_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, shiftId } = ids(req);
  res.json({ shift: await shifts.updateShift(req.user!.id, orgId, eventId, shiftId, shifts.shiftPatchSchema.parse(req.body)) });
}));

shiftsRouter.delete('/:shiftId', requirePermission(P.TASK_DELETE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, shiftId } = ids(req);
  await shifts.deleteShift(req.user!.id, orgId, eventId, shiftId);
  res.status(204).end();
}));

shiftsRouter.post('/:shiftId/people', requirePermission(P.TASK_ASSIGN), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, shiftId } = ids(req);
  const { userId } = z.object({ userId: z.string().min(1) }).parse(req.body);
  await shifts.assignVolunteer(req.user!.id, orgId, eventId, shiftId, userId);
  res.status(201).json({ shifts: await shifts.listShifts(eventId) });
}));

shiftsRouter.delete('/:shiftId/people/:userId', requirePermission(P.TASK_ASSIGN), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, shiftId } = ids(req);
  await shifts.removeVolunteer(req.user!.id, orgId, eventId, shiftId, req.params.userId as string);
  res.json({ shifts: await shifts.listShifts(eventId) });
}));
