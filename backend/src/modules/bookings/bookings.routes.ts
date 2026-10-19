import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import { requireMarketplace } from '../vendors/vendors.service';
import * as svc from './bookings.service';
import * as s from './bookings.schemas';

/** Mounted at /bookings. Only the customer and the vendor of a booking can see or change it; anyone else gets 404. */
export const bookingsRouter = Router();
bookingsRouter.use(authenticate, handler(async (_req, _res, next) => { await requireMarketplace(); next(); }));

const writeLimiter = rateLimit({
  windowMs: 60 * 60_000, limit: env.NODE_ENV === 'production' ? 60 : 1000, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'Too many changes in a short time. Please wait a little.' } },
});
const id = (req: { params: Record<string, unknown> }) => req.params.id as string;

bookingsRouter.get('/', handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await svc.listFor(req.user!.id, z.enum(['customer', 'vendor']).default('customer').parse(req.query.as)));
}));
bookingsRouter.get('/:id', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await svc.getOne(req.user!.id, id(req))); }));
bookingsRouter.post('/offers', writeLimiter, handler(async (req, res) => { res.status(201).json(await svc.createOffer(req.user!.id, s.offerSchema.parse(req.body))); }));
bookingsRouter.post('/:id/respond', writeLimiter, handler(async (req, res) => { res.json(await svc.respond(req.user!.id, id(req), s.respondSchema.parse(req.body).accept)); }));
bookingsRouter.post('/:id/withdraw', writeLimiter, handler(async (req, res) => { res.json(await svc.withdrawOffer(req.user!.id, id(req))); }));
bookingsRouter.post('/:id/pay', writeLimiter, handler(async (req, res) => { res.json(await svc.pay(req.user!.id, id(req), z.object({ installmentId: z.string().max(40).optional() }).parse(req.body ?? {}).installmentId)); }));
bookingsRouter.post('/:id/pay/verify', writeLimiter, handler(async (req, res) => {
  res.json(await svc.verifyCheckout(req.user!.id, id(req), z.object({ orderId: z.string().max(80), paymentId: z.string().max(80), signature: z.string().max(200) }).parse(req.body)));
}));
bookingsRouter.post('/:id/complete', writeLimiter, handler(async (req, res) => { res.json(await svc.complete(req.user!.id, id(req))); }));
bookingsRouter.post('/:id/cancel', writeLimiter, handler(async (req, res) => { res.json(await svc.cancel(req.user!.id, id(req), s.optionalReasonSchema.parse(req.body ?? {}).reason)); }));
bookingsRouter.post('/:id/dispute', writeLimiter, handler(async (req, res) => { res.json(await svc.dispute(req.user!.id, id(req), s.reasonSchema.parse(req.body).reason)); }));
