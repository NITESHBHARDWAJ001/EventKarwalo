import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { handler } from '../../common/utils/http-error';
import { signUpload } from '../uploads/cloudinary-sign';
import * as svc from './public-events.service';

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
