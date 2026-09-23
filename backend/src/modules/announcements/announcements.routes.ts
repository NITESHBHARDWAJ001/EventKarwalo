import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { authorize } from '../rbac/rbac.service';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import * as svc from './announcements.service';

/** Mounted at /organizations/:orgId/events/:eventId/announcements */
export const announcementsRouter = Router({ mergeParams: true });
announcementsRouter.use(authenticate, requireEventFeature('announcements_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  id: req.params.announcementId as string,
});

// Anyone who can see the event reads announcements — but only the ones addressed to them (see service).
announcementsRouter.get('/', requirePermission(P.EVENT_VIEW), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const checks = await Promise.all([P.ANNOUNCEMENT_CREATE, P.ANNOUNCEMENT_UPDATE, P.ANNOUNCEMENT_PUBLISH].map((p) => authorize(req.user!.id, p, { orgId, eventId })));
  const staff = checks.some((c) => c.allowed);
  res.json({ announcements: await svc.listAnnouncements(req.user!.id, eventId, staff), canManage: staff });
}));

announcementsRouter.post('/', requirePermission(P.ANNOUNCEMENT_CREATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.status(201).json({ announcement: await svc.createAnnouncement(req.user!.id, orgId, eventId, svc.announcementSchema.parse(req.body)) });
}));

announcementsRouter.put('/:announcementId', requirePermission(P.ANNOUNCEMENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, id } = ids(req);
  res.json({ announcement: await svc.updateAnnouncement(req.user!.id, orgId, eventId, id, svc.announcementSchema.parse(req.body)) });
}));

announcementsRouter.post('/:announcementId/publish', requirePermission(P.ANNOUNCEMENT_PUBLISH), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, id } = ids(req);
  const { publishAt } = z.object({ publishAt: z.coerce.date().optional() }).parse(req.body ?? {});
  res.json({ announcement: await svc.publishAnnouncement(req.user!.id, orgId, eventId, id, publishAt) });
}));

announcementsRouter.post('/:announcementId/unpublish', requirePermission(P.ANNOUNCEMENT_PUBLISH), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, id } = ids(req);
  res.json({ announcement: await svc.unpublishAnnouncement(req.user!.id, orgId, eventId, id) });
}));

announcementsRouter.delete('/:announcementId', requirePermission(P.ANNOUNCEMENT_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, id } = ids(req);
  await svc.deleteAnnouncement(req.user!.id, orgId, eventId, id);
  res.status(204).end();
}));
