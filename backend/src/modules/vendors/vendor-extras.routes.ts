import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import * as availability from './availability.service';
import * as earnings from './earnings.service';
import * as payout from './payout-account.service';
import { loadVendor } from './public-vendors.service';
import * as saved from './saved.service';
import { requireMarketplace } from './vendors.service';

/**
 * More of /vendors, for the signed-in person: money, availability, a preview of their own page, and their shortlist.
 * Mounted before the main vendors router, at the same prefix.
 */
export const vendorExtrasRouter = Router();
vendorExtrasRouter.use(authenticate, handler(async (_req, _res, next) => { await requireMarketplace(); next(); }));

const writeLimiter = rateLimit({
  windowMs: 60 * 60_000, limit: env.NODE_ENV === 'production' ? 120 : 2000, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'Too many changes in a short time. Please wait a little.' } },
});

// The vendor's own page, exactly as the public would see it, even before it is approved.
vendorExtrasRouter.get('/me/preview', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await loadVendor({ ownerId: req.user!.id })); }));
vendorExtrasRouter.get('/me/summary', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await earnings.summary(req.user!.id)); }));
vendorExtrasRouter.get('/me/earnings', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await earnings.earnings(req.user!.id)); }));

// Where to send the money. The details are write-only: the API only ever answers with a hint.
vendorExtrasRouter.get('/me/payout-account', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await payout.getMine(req.user!.id)); }));
vendorExtrasRouter.put('/me/payout-account', writeLimiter, handler(async (req, res) => { res.json(await payout.saveMine(req.user!.id, payout.payoutAccountSchema.parse(req.body))); }));
vendorExtrasRouter.delete('/me/payout-account', writeLimiter, handler(async (req, res) => { await payout.removeMine(req.user!.id); res.status(204).end(); }));

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
vendorExtrasRouter.get('/me/availability', handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await availability.getMine(req.user!.id, day.parse(req.query.from), day.parse(req.query.to)));
}));
vendorExtrasRouter.put('/me/availability', writeLimiter, handler(async (req, res) => { res.json(await availability.setMine(req.user!.id, availability.availabilitySchema.parse(req.body))); }));

// A person's shortlist of vendors.
vendorExtrasRouter.get('/saved', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await saved.list(req.user!.id)); }));
vendorExtrasRouter.get('/saved/slugs', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await saved.slugs(req.user!.id)); }));
vendorExtrasRouter.put('/saved/:slug', writeLimiter, handler(async (req, res) => { await saved.save(req.user!.id, req.params.slug as string); res.status(204).end(); }));
vendorExtrasRouter.delete('/saved/:slug', writeLimiter, handler(async (req, res) => { await saved.unsave(req.user!.id, req.params.slug as string); res.status(204).end(); }));
