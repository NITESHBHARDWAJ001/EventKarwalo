import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg } from '../events/event-access';
import { eventAnalytics } from './analytics.service';

/** Mounted at /organizations/:orgId/events/:eventId/analytics */
export const analyticsRouter = Router({ mergeParams: true });

analyticsRouter.get('/', authenticate, requirePermission(P.ANALYTICS_VIEW), eventInOrg, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await eventAnalytics(req.params.eventId as string));
}));
