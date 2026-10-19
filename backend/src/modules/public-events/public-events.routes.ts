import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { handler } from '../../common/utils/http-error';
import { signUpload } from '../uploads/cloudinary-sign';
import * as portal from '../portal/portal.service';
import * as svc from './public-events.service';
import * as pforms from './public-forms.service';
import * as vendors from '../vendors/public-vendors.service';
import * as reviews from '../reviews/reviews.service';
import * as availability from '../vendors/availability.service';

/**
 * UNAUTHENTICATED. Mounted at /api/v1/public. Everything here is rate-limited and returns
 * whitelisted, non-sensitive data only.
 */
export const publicRouter = Router();

const limit = (windowMs: number, max: number) => rateLimit({ windowMs, limit: max, standardHeaders: true, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again shortly.' } } });
const readLimiter = limit(60_000, 120);
const lookupLimiter = limit(60_000, 30);
// Registration is the abuse target; keep it tight in production but usable in local development/tests.
const registerLimiter = limit(60 * 60_000, env.NODE_ENV === 'production' ? 10 : 500);
const uploadLimiter = limit(60 * 60_000, env.NODE_ENV === 'production' ? 20 : 500);

/** The public directory of events anyone can browse (no account). Whitelisted fields only. */
publicRouter.get('/events', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(await svc.listPublicEvents(svc.directoryQuerySchema.parse(req.query)));
}));

publicRouter.get('/organizations', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(await svc.listPublicOrganizations(svc.orgDirectoryQuerySchema.parse(req.query)));
}));

publicRouter.get('/organizations/:slug', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(await svc.getPublicOrganization(req.params.slug as string));
}));

// The vendor marketplace. All of it 404s while marketplace_enabled is off.
publicRouter.get('/marketplace', readLimiter, handler(async (_req, res) => {
  // An on/off switch the admin flips by hand: never serve it stale from a cache.
  res.setHeader('Cache-Control', 'no-cache');
  res.json(await vendors.marketplaceStatus());
}));

publicRouter.get('/vendor-categories', readLimiter, handler(async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(await vendors.listCategories());
}));

publicRouter.get('/vendors', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(await vendors.listVendors(vendors.vendorQuerySchema.parse(req.query)));
}));

publicRouter.get('/vendors/:slug', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  const pin = z.string().regex(/^\d{6}$/).optional().parse(req.query.pin);
  res.json(await vendors.getVendor(req.params.slug as string, pin));
}));

publicRouter.get('/vendors/:slug/availability', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(await availability.publicMonth(req.params.slug as string, z.string().regex(/^\d{4}-\d{2}$/).parse(req.query.month)));
}));

publicRouter.get('/vendors/:slug/reviews', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  const page = z.coerce.number().int().min(1).max(500).default(1).parse(req.query.page);
  res.json(await reviews.listPublic(req.params.slug as string, page));
}));

publicRouter.get('/events/:slug', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(await svc.getPublicEvent(req.params.slug as string));
}));

const registerSchema = z.object({
  data: z.record(z.string(), z.unknown()),
  /** Honeypot — hidden from people, bots fill it. */
  website: z.string().max(200).optional(),
});

publicRouter.post('/events/:slug/register', registerLimiter, handler(async (req, res) => {
  const result = await svc.registerPublic(req.params.slug as string, registerSchema.parse(req.body), { userAgent: req.get('user-agent') });
  res.status(201).json({ reference: result.reference, status: result.status });
}));

// The guest portal: the same view a signed-in person gets, for ONE registration, read-only.
publicRouter.get('/registrations/:ref/portal', lookupLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await portal.guestView(req.params.ref as string));
}));

publicRouter.get('/registrations/:ref', lookupLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await svc.registrationStatus(req.params.ref as string));
}));

publicRouter.post('/events/:slug/uploads/sign', uploadLimiter, handler(async (req, res) => {
  res.json(signUpload(await svc.publicUploadFolder(req.params.slug as string)));
}));

publicRouter.post('/events/:slug/feedback', registerLimiter, handler(async (req, res) => {
  const result = await svc.submitFeedbackPublic(req.params.slug as string, registerSchema.parse(req.body), { userAgent: req.get('user-agent') });
  res.status(201).json(result);
}));

publicRouter.get('/certificates/:code', lookupLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await svc.verifyPublicCertificate(req.params.code as string));
}));

// ---- shareable forms (/f/:code) ----
const formBodySchema = z.object({
  data: z.record(z.string(), z.unknown()),
  resumeRef: z.string().max(20).optional(),
  website: z.string().max(200).optional(),
});

publicRouter.get('/forms/:code', readLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await pforms.getPublicForm(req.params.code as string));
}));

publicRouter.post('/forms/:code/submit', registerLimiter, handler(async (req, res) => {
  const b = formBodySchema.parse(req.body);
  res.status(201).json(await pforms.submitPublicForm(req.params.code as string, b, { userAgent: req.get('user-agent') }));
}));

publicRouter.post('/forms/:code/drafts', registerLimiter, handler(async (req, res) => {
  const b = formBodySchema.pick({ data: true, website: true }).extend({ ref: z.string().max(20).optional() }).parse(req.body);
  res.status(201).json(await pforms.saveDraft(req.params.code as string, b));
}));

publicRouter.get('/forms/:code/drafts/:ref', lookupLimiter, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await pforms.loadDraftData(req.params.code as string, req.params.ref as string));
}));

publicRouter.post('/forms/:code/uploads/sign', uploadLimiter, handler(async (req, res) => {
  res.json(signUpload(await pforms.sharedFormUploadFolder(req.params.code as string)));
}));
