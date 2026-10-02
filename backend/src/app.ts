import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler } from './common/filters/error-handler';
import { authRouter } from './modules/auth/auth.routes';
import { organizationsRouter } from './modules/organizations/organizations.routes';
import { eventsRouter } from './modules/events/events.routes';
import { uploadsRouter } from './modules/uploads/uploads.routes';
import { publicRouter } from './modules/public-events/public-events.routes';
import { platformRouter } from './modules/platform/platform.routes';
import { meRouter } from './modules/portal/me.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  const v1 = express.Router();
  v1.use('/auth', authRouter);
  v1.use('/public', publicRouter); // unauthenticated, rate-limited, whitelisted data only
  v1.use('/organizations/:orgId/events', eventsRouter);
  v1.use('/organizations/:orgId/uploads', uploadsRouter);
  v1.use('/organizations', organizationsRouter);
  v1.use('/platform', platformRouter);
  v1.use('/me', meRouter);
  app.use('/api/v1', v1);

  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
  app.use(errorHandler);
  return app;
}
