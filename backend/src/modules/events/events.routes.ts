import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import * as svc from './events.service';
import { formsRouter } from '../forms/forms.routes';
import { collectionsRouter } from '../collections/collections.routes';
import { tasksRouter } from '../tasks/tasks.routes';
import { shiftsRouter } from '../shifts/shifts.routes';
import { teamsRouter } from '../teams/teams.routes';
import { judgingRouter } from '../judging/judging.routes';
import { portalSettingsRouter } from '../portal/portal-settings.routes';
import { scheduleRouter } from '../schedule/schedule.routes';
import { announcementsRouter } from '../announcements/announcements.routes';
import { publicPageRouter } from '../public-events/public-page.routes';
import { qrRouter } from '../qr/qr.routes';
import { attendanceRouter, liveRouter } from '../attendance/attendance.routes';
import { certificatesRouter } from '../certificates/certificates.routes';
import { analyticsRouter } from '../analytics/analytics.routes';
import { authorize } from '../rbac/rbac.service';
import { HttpError } from '../../common/utils/http-error';
import { eventInOrg } from './event-access';
import { listAssignablePeople } from '../assignments/assignments.service';
import { cloneEvent } from './clone.service';
import {
  createEventSchema, featuresSchema, subEventInputSchema, updateEventSchema, updateSubEventSchema,
} from './events.schemas';

/** Mounted at /organizations/:orgId/events */
export const eventsRouter = Router({ mergeParams: true });
eventsRouter.use(authenticate);
eventsRouter.use('/:eventId/forms', formsRouter);
eventsRouter.use('/:eventId/collections', collectionsRouter);
eventsRouter.use('/:eventId/tasks', tasksRouter);
eventsRouter.use('/:eventId/shifts', shiftsRouter);
eventsRouter.use('/:eventId/teams', teamsRouter);
eventsRouter.use('/:eventId/judging', judgingRouter);
eventsRouter.use('/:eventId/portal', portalSettingsRouter);
eventsRouter.use('/:eventId/schedule', scheduleRouter);
eventsRouter.use('/:eventId/announcements', announcementsRouter);
eventsRouter.use('/:eventId/public-page', publicPageRouter);
eventsRouter.use('/:eventId/qr', qrRouter);
eventsRouter.use('/:eventId/attendance', attendanceRouter);
eventsRouter.use('/:eventId/live', liveRouter);
eventsRouter.use('/:eventId/certificates', certificatesRouter);
eventsRouter.use('/:eventId/analytics', analyticsRouter);

// People who can be picked as assignees. Available to anyone who may assign or schedule.
eventsRouter.get('/:eventId/people', requirePermission(P.EVENT_VIEW), eventInOrg, handler(async (req, res) => {
  const ctx = { orgId: orgId(req), eventId: eventId(req) };
  const checks = await Promise.all([P.TASK_ASSIGN, P.SCHEDULE_UPDATE, P.ANNOUNCEMENT_CREATE].map((p) => authorize(req.user!.id, p, ctx)));
  if (!checks.some((c) => c.allowed)) throw HttpError.forbidden();
  res.json({ people: await listAssignablePeople(ctx.orgId, ctx.eventId) });
}));

const orgId = (req: { params: Record<string, string | string[] | undefined> }) => req.params.orgId as string;
const eventId = (req: { params: Record<string, string | string[] | undefined> }) => req.params.eventId as string;

// Org-level: users whose roles are narrowed to specific events still list — filtered in the service.
eventsRouter.get('/', requirePermission(P.EVENT_VIEW, { orgLevel: true }), handler(async (req, res) => {
  res.json({ events: await svc.listEvents(req.user!.id, orgId(req)) });
}));

eventsRouter.post('/', requirePermission(P.EVENT_CREATE), handler(async (req, res) => {
  const event = await svc.createEvent(req.user!.id, orgId(req), createEventSchema.parse(req.body));
  res.status(201).json({ event });
}));

eventsRouter.get('/:eventId', requirePermission(P.EVENT_VIEW), handler(async (req, res) => {
  const [event, features] = await Promise.all([
    svc.getEventInOrg(orgId(req), eventId(req)),
    svc.getEventFeatures(orgId(req), eventId(req)),
  ]);
  res.json({ event, features });
}));

eventsRouter.patch('/:eventId', requirePermission(P.EVENT_UPDATE), handler(async (req, res) => {
  const event = await svc.updateEvent(req.user!.id, orgId(req), eventId(req), updateEventSchema.parse(req.body));
  res.json({ event });
}));

eventsRouter.delete('/:eventId', requirePermission(P.EVENT_DELETE), handler(async (req, res) => {
  await svc.deleteEvent(req.user!.id, orgId(req), eventId(req));
  res.status(204).end();
}));

eventsRouter.post('/:eventId/clone', requirePermission(P.EVENT_CREATE), handler(async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(3).max(120),
    startsAt: z.coerce.date().nullish(),
    endsAt: z.coerce.date().nullish(),
  }).refine((v) => !v.startsAt || !v.endsAt || v.endsAt >= v.startsAt, { message: 'End must be after start', path: ['endsAt'] }).parse(req.body);
  const event = await cloneEvent(req.user!.id, orgId(req), eventId(req), body);
  res.status(201).json({ event });
}));

// ---- sub-events ----
eventsRouter.get('/:eventId/sub-events', requirePermission(P.EVENT_VIEW), handler(async (req, res) => {
  await svc.getEventInOrg(orgId(req), eventId(req));
  res.json({ subEvents: await svc.listSubEvents(eventId(req)) });
}));

eventsRouter.post('/:eventId/sub-events', requirePermission(P.EVENT_UPDATE), handler(async (req, res) => {
  await svc.getEventInOrg(orgId(req), eventId(req));
  const subEvent = await svc.createSubEvent(req.user!.id, orgId(req), eventId(req), subEventInputSchema.parse(req.body));
  res.status(201).json({ subEvent });
}));

eventsRouter.patch('/:eventId/sub-events/:subEventId', requirePermission(P.EVENT_UPDATE), handler(async (req, res) => {
  await svc.getEventInOrg(orgId(req), eventId(req));
  const subEvent = await svc.updateSubEvent(
    req.user!.id, orgId(req), eventId(req), req.params.subEventId as string, updateSubEventSchema.parse(req.body),
  );
  res.json({ subEvent });
}));

eventsRouter.delete('/:eventId/sub-events/:subEventId', requirePermission(P.EVENT_UPDATE), handler(async (req, res) => {
  await svc.getEventInOrg(orgId(req), eventId(req));
  await svc.deleteSubEvent(req.user!.id, orgId(req), eventId(req), req.params.subEventId as string);
  res.status(204).end();
}));

// ---- modules ----
eventsRouter.put('/:eventId/features', requirePermission(P.EVENT_UPDATE), handler(async (req, res) => {
  await svc.getEventInOrg(orgId(req), eventId(req));
  const { flags } = featuresSchema.parse(req.body);
  res.json({ features: await svc.setEventFeatures(req.user!.id, orgId(req), eventId(req), flags) });
}));
