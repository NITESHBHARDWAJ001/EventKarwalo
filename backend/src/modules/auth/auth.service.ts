import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { prisma } from '../../database/prisma';
import { env } from '../../config/env';
import { HttpError } from '../../common/utils/http-error';
import { signAccessToken } from '../../common/middleware/authenticate';
import type { LoginInput, RegisterInput } from './auth.schemas';

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

async function issueRefreshToken(userId: string, userAgent?: string) {
  const token = crypto.randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  await prisma.refreshToken.create({ data: { userId, tokenHash: sha256(token), expiresAt, userAgent } });
  return { token, expiresAt };
}

export async function register(input: RegisterInput, userAgent?: string) {
  const email = input.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw HttpError.conflict('Email already registered');
  const user = await prisma.user.create({
    data: { email, name: input.name, passwordHash: await bcrypt.hash(input.password, 12) },
  });
  return { user: publicUser(user), accessToken: signAccessToken(user.id), refresh: await issueRefreshToken(user.id, userAgent) };
}

export async function login(input: LoginInput, userAgent?: string) {
  const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  // Same error for unknown user / wrong password to avoid account enumeration.
  if (!user || !user.isActive || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw HttpError.unauthorized('Invalid email or password');
  }
  return { user: publicUser(user), accessToken: signAccessToken(user.id), refresh: await issueRefreshToken(user.id, userAgent) };
}

/** Rotating refresh: the presented token is revoked and a new one issued. */
export async function refresh(token: string, userAgent?: string) {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.revokedAt || row.expiresAt < new Date()) throw HttpError.unauthorized('Session expired');
  await prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  const user = await prisma.user.findUnique({ where: { id: row.userId } });
  if (!user || !user.isActive) throw HttpError.unauthorized();
  return { user: publicUser(user), accessToken: signAccessToken(user.id), refresh: await issueRefreshToken(user.id, userAgent) };
}

export async function logout(token: string | undefined) {
  if (!token) return;
  await prisma.refreshToken.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

function publicUser(u: { id: string; email: string; name: string; avatarUrl: string | null }) {
  return { id: u.id, email: u.email, name: u.name, avatarUrl: u.avatarUrl };
}

export async function updateProfile(userId: string, input: { name: string }) {
  const user = await prisma.user.update({ where: { id: userId }, data: { name: input.name } });
  return publicUser(user);
}

/** Verifies the current password, then signs out every other session (the one making the request stays). */
export async function changePassword(userId: string, input: { currentPassword: string; newPassword: string }, keepRefreshToken?: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) throw HttpError.badRequest('Current password is incorrect');
  if (input.currentPassword === input.newPassword) throw HttpError.badRequest('Choose a password different from the current one');
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(input.newPassword, 12) } });
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null, ...(keepRefreshToken ? { tokenHash: { not: sha256(keepRefreshToken) } } : {}) },
    data: { revokedAt: new Date() },
  });
}
