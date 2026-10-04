import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import * as svc from './reviews.service';

/** Mounted at /reviews. Customers review completed bookings; vendors read and answer what they received. */
export const reviewsRouter = Router();
reviewsRouter.use(authenticate);

const writeLimiter = rateLimit({
  windowMs: 60 * 60_000, limit: env.NODE_ENV === 'production' ? 30 : 1000, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'Too many changes in a short time. Please wait a little.' } },
});

reviewsRouter.post('/', writeLimiter, handler(async (req, res) => { res.status(201).json(await svc.createReview(req.user!.id, svc.createReviewSchema.parse(req.body))); }));
reviewsRouter.get('/received', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await svc.listReceived(req.user!.id)); }));
reviewsRouter.post('/:id/reply', writeLimiter, handler(async (req, res) => { res.json(await svc.reply(req.user!.id, req.params.id as string, svc.replySchema.parse(req.body))); }));
