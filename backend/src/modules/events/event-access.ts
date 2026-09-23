import type { RequestHandler } from 'express';
import type { Event } from '@prisma/client';
import { HttpError } from '../../common/utils/http-error';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import type { FeatureFlagKey } from '../feature-flags/feature-flags.constants';
import { getEventInOrg } from './events.service';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      event?: Event;
    }
  }
}

/** Run AFTER requirePermission. Confirms the event belongs to the org in the URL (multi-tenancy). */
export const eventInOrg: RequestHandler = async (req, _res, next) => {
  try {
    req.event = await getEventInOrg(req.params.orgId as string, req.params.eventId as string);
    next();
  } catch (e) {
    next(e);
  }
};

/** Modules switched off for an event are refused by the API, not just hidden in the UI. */
export const requireEventFeature =
  (flag: FeatureFlagKey): RequestHandler =>
  async (req, _res, next) => {
    try {
      const flags = await resolveFeatureFlags({ orgId: req.params.orgId as string, eventId: req.params.eventId as string });
      if (!flags[flag]) throw HttpError.forbidden('This module is turned off for the event');
      next();
    } catch (e) {
      next(e);
    }
  };
