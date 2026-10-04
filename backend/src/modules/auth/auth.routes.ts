import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { handler } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import { changePasswordSchema, loginSchema, registerSchema, updateProfileSchema } from './auth.schemas';
import * as auth from './auth.service';

const COOKIE = 'ek_refresh';

function setRefreshCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/api/v1/auth',
    expires: expiresAt,
  });
}

/** The Android app can't use a cross-origin httpOnly cookie, so it opts in with this header and keeps the token itself. */
const isNative = (req: Request) => req.get('x-client') === 'native';
const nativeToken = (req: Request) => (isNative(req) && typeof req.body?.refreshToken === 'string' ? (req.body.refreshToken as string) : undefined);

const limiter = rateLimit({ windowMs: 15 * 60_000, limit: env.NODE_ENV === 'production' ? 30 : 500, standardHeaders: true, legacyHeaders: false });

export const authRouter = Router();

authRouter.post('/register', limiter, handler(async (req, res) => {
  const r = await auth.register(registerSchema.parse(req.body), req.get('user-agent'));
  setRefreshCookie(res, r.refresh.token, r.refresh.expiresAt);
  res.status(201).json({ user: r.user, accessToken: r.accessToken, ...(isNative(req) ? { refreshToken: r.refresh.token } : {}) });
}));

authRouter.post('/login', limiter, handler(async (req, res) => {
  const r = await auth.login(loginSchema.parse(req.body), req.get('user-agent'));
  setRefreshCookie(res, r.refresh.token, r.refresh.expiresAt);
  res.json({ user: r.user, accessToken: r.accessToken, ...(isNative(req) ? { refreshToken: r.refresh.token } : {}) });
}));

authRouter.post('/refresh', handler(async (req, res) => {
  const r = await auth.refresh(nativeToken(req) ?? req.cookies?.[COOKIE] ?? '', req.get('user-agent'));
  setRefreshCookie(res, r.refresh.token, r.refresh.expiresAt);
  res.json({ user: r.user, accessToken: r.accessToken, ...(isNative(req) ? { refreshToken: r.refresh.token } : {}) });
}));

authRouter.post('/logout', handler(async (req, res) => {
  await auth.logout(nativeToken(req) ?? req.cookies?.[COOKIE]);
  res.clearCookie(COOKIE, { path: '/api/v1/auth' });
  res.status(204).end();
}));

authRouter.get('/me', authenticate, handler(async (req, res) => {
  const userId = req.user!.id;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const platform = await prisma.userRoleAssignment.findFirst({
    where: { userId, orgId: null, role: { key: 'super_admin', isSystem: true } },
  });
  const isSuperAdmin = Boolean(platform);
  const organizations = await prisma.organization.findMany({
    where: isSuperAdmin ? {} : { members: { some: { userId } } },
    select: { id: true, name: true, slug: true, type: true, logoUrl: true, description: true, website: true, city: true },
    orderBy: { name: 'asc' },
  });
  const vendor = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true, slug: true, businessName: true, status: true, logoUrl: true } });
  res.json({
    user: { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl },
    isSuperAdmin,
    organizations,
    vendor,
  });
}));

authRouter.patch('/me', authenticate, handler(async (req, res) => {
  res.json({ user: await auth.updateProfile(req.user!.id, updateProfileSchema.parse(req.body)) });
}));

authRouter.post('/change-password', authenticate, limiter, handler(async (req, res) => {
  await auth.changePassword(req.user!.id, changePasswordSchema.parse(req.body), req.cookies?.[COOKIE]);
  res.status(204).end();
}));
