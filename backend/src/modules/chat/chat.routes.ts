import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import { requireMarketplace } from '../vendors/vendors.service';
import * as chat from './chat.service';

/** Mounted at /conversations. Signed-in users only; a thread is visible to its two sides and nobody else. */
export const chatRouter = Router();
chatRouter.use(authenticate, handler(async (_req, _res, next) => { await requireMarketplace(); next(); }));

const sendLimiter = rateLimit({
  windowMs: 60_000, limit: env.NODE_ENV === 'production' ? 20 : 500, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false },
  message: { error: { code: 'RATE_LIMITED', message: 'You are sending messages too fast. Please wait a moment.' } },
});

const as = z.enum(['customer', 'vendor']).default('customer');
const id = (req: { params: Record<string, unknown> }) => req.params.conversationId as string;

chatRouter.get('/', handler(async (req, res) => { res.json(await chat.list(req.user!.id, as.parse(req.query.as))); }));
chatRouter.get('/unread', handler(async (req, res) => { res.json(await chat.unreadCount(req.user!.id)); }));
chatRouter.post('/', sendLimiter, handler(async (req, res) => { res.status(201).json(await chat.start(req.user!.id, chat.startSchema.parse(req.body))); }));
chatRouter.post('/package-request', sendLimiter, handler(async (req, res) => { res.status(201).json(await chat.requestPackage(req.user!.id, chat.packageRequestSchema.parse(req.body))); }));
chatRouter.get('/:conversationId', handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await chat.open(req.user!.id, id(req), z.string().max(40).optional().parse(req.query.after)));
}));
chatRouter.post('/:conversationId/messages', sendLimiter, handler(async (req, res) => { res.status(201).json(await chat.send(req.user!.id, id(req), chat.messageSchema.parse(req.body))); }));
