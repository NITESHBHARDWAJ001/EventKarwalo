import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import { requireMarketplace } from '../vendors/vendors.service';
import * as svc from './reports.service';

/** Mounted at /reports. Anyone signed in can flag a vendor, request, review or chat they can see. */
export const reportsRouter = Router();
reportsRouter.use(authenticate, handler(async (_req, _res, next) => { await requireMarketplace(); next(); }));

const limiter = rateLimit({
  windowMs: 60 * 60_000, limit: env.NODE_ENV === 'production' ? 10 : 500, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'You have sent several reports. Please wait a little.' } },
});

reportsRouter.get('/reasons', handler(async (_req, res) => { res.json({ reasons: svc.REPORT_REASONS.map((id) => ({ id, label: svc.REASON_LABEL[id] })) }); }));
reportsRouter.post('/', limiter, handler(async (req, res) => { res.status(201).json(await svc.create(req.user!.id, svc.reportSchema.parse(req.body))); }));
