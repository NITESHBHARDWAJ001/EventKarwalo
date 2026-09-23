import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { signUpload } from './cloudinary-sign';

/** Mounted at /organizations/:orgId/uploads */
export const uploadsRouter = Router({ mergeParams: true });

/** Signed direct-to-Cloudinary upload for signed-in staff. Files never pass through the API or PostgreSQL. */
uploadsRouter.post('/sign', authenticate, requirePermission(P.ORGANIZATION_VIEW, { orgLevel: true }), handler(async (req, res) => {
  const { eventId } = z.object({ eventId: z.string().max(40).optional() }).parse(req.body ?? {});
  res.json(signUpload(`event-karwalo/${req.params.orgId}${eventId ? `/${eventId}` : ''}`));
}));
