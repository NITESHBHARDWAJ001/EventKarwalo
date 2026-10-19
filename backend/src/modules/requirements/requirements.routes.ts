import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import { requireMarketplace } from '../vendors/vendors.service';
import * as svc from './requirements.service';
import * as s from './requirements.schemas';

/**
 * Mounted at /requirements. Posters manage their own requests; vendors see only the requests meant for them
 * (their service, their area) and never learn who else bid, only how many and the price range.
 */
export const requirementsRouter = Router();
requirementsRouter.use(authenticate, handler(async (_req, _res, next) => { await requireMarketplace(); next(); }));

const writeLimiter = rateLimit({
  windowMs: 60 * 60_000, limit: env.NODE_ENV === 'production' ? 30 : 1000, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'Too many changes in a short time. Please wait a little.' } },
});
const id = (req: { params: Record<string, unknown> }) => req.params.id as string;

// Poster
requirementsRouter.post('/', writeLimiter, handler(async (req, res) => { res.status(201).json(await svc.createRequirement(req.user!.id, s.createRequirementSchema.parse(req.body))); }));
requirementsRouter.get('/mine', handler(async (req, res) => { res.json(await svc.listMine(req.user!.id)); }));

// How many vendors would see a request (declared before /:id)
requirementsRouter.get('/coverage', handler(async (req, res) => { const q = s.coverageSchema.parse(req.query); res.json(await svc.coverage(q.categoryId, q.pin, q.date)); }));

// Vendor (declared before /:id so "leads" is not read as an id)
requirementsRouter.get('/quote-rules', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await svc.quoteRules(req.user!.id)); }));
requirementsRouter.get('/leads', handler(async (req, res) => { res.json(await svc.listLeads(req.user!.id)); }));
requirementsRouter.get('/leads/:id', handler(async (req, res) => { res.json(await svc.getLead(req.user!.id, id(req))); }));
requirementsRouter.get('/my-bids', handler(async (req, res) => { res.json(await svc.listMyBids(req.user!.id)); }));
requirementsRouter.put('/:id/bid', writeLimiter, handler(async (req, res) => { res.json(await svc.placeBid(req.user!.id, id(req), s.bidSchema.parse(req.body))); }));
requirementsRouter.delete('/:id/bid', writeLimiter, handler(async (req, res) => { await svc.withdrawBid(req.user!.id, id(req)); res.status(204).end(); }));

// Poster, one request
requirementsRouter.get('/:id', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await svc.getMine(req.user!.id, id(req))); }));
requirementsRouter.patch('/:id', writeLimiter, handler(async (req, res) => { res.json(await svc.updateRequirement(req.user!.id, id(req), s.updateRequirementSchema.parse(req.body))); }));
requirementsRouter.post('/:id/accept', writeLimiter, handler(async (req, res) => { res.json(await svc.accept(req.user!.id, id(req), s.acceptSchema.parse(req.body))); }));
requirementsRouter.post('/:id/close', writeLimiter, handler(async (req, res) => { await svc.close(req.user!.id, id(req)); res.status(204).end(); }));
