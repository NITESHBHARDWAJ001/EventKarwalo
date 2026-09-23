import type { RequestHandler } from 'express';
import { HttpError } from '../utils/http-error';
import { authorize, type Decision } from '../../modules/rbac/rbac.service';
import type { PermissionKey } from '../../modules/permissions/permission-keys';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authz?: Decision;
    }
  }
}

/**
 * Route guard. Org/event context comes from route params, never from the body.
 * Usage: router.get('/:orgId/events', authenticate, requirePermission(PERMISSIONS.EVENT_VIEW), ...)
 */
export const requirePermission =
  (permission: PermissionKey, opts: { orgLevel?: boolean } = {}): RequestHandler =>
  async (req, _res, next) => {
    try {
      if (!req.user) throw HttpError.unauthorized();
      const decision = await authorize(req.user.id, permission, {
        orgId: req.params.orgId as string | undefined,
        eventId: req.params.eventId as string | undefined,
        subEventId: req.params.subEventId as string | undefined,
        ignoreNarrowing: opts.orgLevel,
      });
      if (!decision.allowed) throw HttpError.forbidden();
      req.authz = decision;
      next();
    } catch (e) {
      next(e);
    }
  };
