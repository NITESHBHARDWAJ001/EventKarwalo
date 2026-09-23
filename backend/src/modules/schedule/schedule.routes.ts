import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import * as schedule from './schedule.service';

/** Mounted at /organizations/:orgId/events/:eventId/schedule */
export const scheduleRouter = Router({ mergeParams: true });
scheduleRouter.use(authenticate, requireEventFeature('schedule_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  subEventId: req.params.subEventId as string,
});

scheduleRouter.get('/', requirePermission(P.SCHEDULE_VIEW), eventInOrg, handler(async (req, res) => {
  res.json(await schedule.getSchedule(ids(req).eventId));
}));

scheduleRouter.patch('/:subEventId', requirePermission(P.SCHEDULE_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, subEventId } = ids(req);
  await schedule.setSlot(req.user!.id, orgId, eventId, subEventId, schedule.scheduleTimeSchema.parse(req.body));
  res.json(await schedule.getSchedule(eventId));
}));

scheduleRouter.put('/:subEventId/people/:role', requirePermission(P.SCHEDULE_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, subEventId } = ids(req);
  const role = z.enum(schedule.SCHEDULE_ROLES).parse(req.params.role);
  const { userIds } = z.object({ userIds: z.array(z.string()).max(30) }).parse(req.body);
  await schedule.setPeople(req.user!.id, orgId, eventId, subEventId, role, userIds);
  res.json(await schedule.getSchedule(eventId));
}));
