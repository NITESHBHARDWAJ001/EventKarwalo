import { Router, type Response } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { HttpError, handler } from '../../common/utils/http-error';
import { requireMarketplace } from '../vendors/vendors.service';
import * as kyc from './kyc.service';

/** Mounted at /vendors/me/kyc. A vendor fills in their identity details and uploads proof. */
export const kycRouter = Router();
kycRouter.use(authenticate, handler(async (_req, _res, next) => { await requireMarketplace(); next(); }));

const writeLimiter = rateLimit({
  windowMs: 60 * 60_000, limit: env.NODE_ENV === 'production' ? 60 : 1000, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'Too many changes in a short time. Please wait a little.' } },
});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: kyc.MAX_DOC_BYTES, files: 1 } });

/** Sends a stored document. It is never cached and always downloaded or shown inline from this authenticated address, never a public one. */
export function sendFile(res: Response, f: { fileName: string; mimeType: string; bytes: Buffer }) {
  res.setHeader('Content-Type', f.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${f.fileName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(f.bytes);
}

kycRouter.get('/', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await kyc.getMine(req.user!.id)); }));
kycRouter.put('/', writeLimiter, handler(async (req, res) => { res.json(await kyc.saveMine(req.user!.id, kyc.kycInputSchema.parse(req.body))); }));
kycRouter.post('/submit', writeLimiter, handler(async (req, res) => { res.json(await kyc.submit(req.user!.id)); }));

kycRouter.post('/documents', writeLimiter, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) return next(HttpError.badRequest(err.code === 'LIMIT_FILE_SIZE' ? 'The file is too large. The limit is 3 MB' : 'Upload one file'));
    next(err);
  });
}, handler(async (req, res) => {
  const kind = z.enum(['PAN_CARD', 'ADDRESS_PROOF', 'BUSINESS_PROOF', 'GST_CERTIFICATE', 'BANK_PROOF']).parse(req.body?.kind);
  if (!req.file) throw HttpError.badRequest('Choose a file to upload');
  res.status(201).json({ document: await kyc.addDocument(req.user!.id, kind, req.file) });
}));
kycRouter.get('/documents/:docId', handler(async (req, res) => { sendFile(res, await kyc.ownDocument(req.user!.id, req.params.docId as string)); }));
kycRouter.delete('/documents/:docId', writeLimiter, handler(async (req, res) => { await kyc.removeDocument(req.user!.id, req.params.docId as string); res.status(204).end(); }));
