import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg } from '../events/event-access';
import * as settings from './portal-settings';

/** Mounted at /organizations/:orgId/events/:eventId/portal. */
export const portalSettingsRouter = Router({ mergeParams: true });
portalSettingsRouter.use(authenticate);

portalSettingsRouter.get('/', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  res.json({ settings: await settings.getPortalSettings(req.params.eventId as string) });
}));

portalSettingsRouter.put('/', requirePermission(P.EVENT_UPDATE), eventInOrg, handler(async (req, res) => {
  res.json({ settings: await settings.savePortalSettings(req.user!.id, req.params.orgId as string, req.params.eventId as string, req.body) });
}));
