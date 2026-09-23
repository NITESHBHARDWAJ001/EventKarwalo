import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import * as att from './attendance.service';

/** Mounted at /organizations/:orgId/events/:eventId/attendance */
export const attendanceRouter = Router({ mergeParams: true });
attendanceRouter.use(authenticate, requireEventFeature('attendance_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  attendanceId: req.params.attendanceId as string,
});
const ctx = (req: Parameters<typeof ids>[0] & { user?: { id: string } }) => {
  const { orgId, eventId } = ids(req);
  return { orgId, eventId, actorId: req.user!.id };
};

// Scanning also needs the QR module.
const scanGuard = [requireEventFeature('qr_enabled')];

attendanceRouter.get('/roster', ...scanGuard, requirePermission(P.QR_SCAN), eventInOrg, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await att.buildRoster(ids(req).eventId));
}));

attendanceRouter.post('/scan', ...scanGuard, requirePermission(P.QR_SCAN), eventInOrg, handler(async (req, res) => {
  res.json(await att.processScan({ ...ctx(req), late: false }, att.scanSchema.parse(req.body)));
}));

attendanceRouter.post('/sync', ...scanGuard, requirePermission(P.QR_SCAN), eventInOrg, handler(async (req, res) => {
  const { operations } = z.object({ operations: z.array(att.scanSchema).min(1).max(500) }).parse(req.body);
  res.json({ results: await att.syncScans(ctx(req), operations) });
}));

attendanceRouter.post('/manual', requirePermission(P.ATTENDANCE_MANAGE), eventInOrg, handler(async (req, res) => {
  const body = z.object({ passId: z.string().max(40), subEventId: z.string().max(40).nullish(), operationId: z.string().min(8).max(64) }).parse(req.body);
  res.json(await att.manualCheckIn(ctx(req), body));
}));

attendanceRouter.get('/', requirePermission(P.ATTENDANCE_VIEW), eventInOrg, handler(async (req, res) => {
  const q = z.object({
    scope: z.string().max(40).optional(),
    q: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  }).parse(req.query);
  res.json(await att.listAttendance(ids(req).eventId, q));
}));

attendanceRouter.delete('/:attendanceId', requirePermission(P.ATTENDANCE_MANAGE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, attendanceId } = ids(req);
  await att.undoCheckIn(req.user!.id, orgId, eventId, attendanceId);
  res.status(204).end();
}));

/** Mounted at /organizations/:orgId/events/:eventId/live: the event-day command centre. */
export const liveRouter = Router({ mergeParams: true });
liveRouter.use(authenticate, requireEventFeature('attendance_enabled'));
liveRouter.get('/', requirePermission(P.ATTENDANCE_VIEW), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.setHeader('Cache-Control', 'no-store');
  res.json(await att.liveSummary(orgId, eventId));
}));
