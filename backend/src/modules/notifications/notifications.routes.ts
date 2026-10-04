import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import * as svc from './notifications.service';

/** Mounted at /notifications. Everything here is about the signed-in person only. */
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get('/', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await svc.list(req.user!.id)); }));
notificationsRouter.get('/unread-count', handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await svc.unreadCount(req.user!.id)); }));
notificationsRouter.post('/read', handler(async (req, res) => {
  const body = z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(z.string().max(40)).min(1).max(100) })]).parse(req.body);
  await svc.markRead(req.user!.id, 'all' in body ? 'all' : body.ids);
  res.status(204).end();
}));
notificationsRouter.get('/preferences', handler(async (req, res) => { res.json(await svc.getPreferences(req.user!.id)); }));
notificationsRouter.put('/preferences', handler(async (req, res) => { res.json(await svc.setPreferences(req.user!.id, z.object({ email: z.boolean() }).parse(req.body).email)); }));
