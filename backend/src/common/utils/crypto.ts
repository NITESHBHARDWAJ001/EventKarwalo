import crypto from 'node:crypto';
import { env } from '../../config/env';

/**
 * Encryption at rest for sensitive values (identity numbers, KYC documents). AES-256-GCM with a key derived from the
 * environment and a "purpose" label, so a key used for one kind of data cannot decrypt another.
 * In production a dedicated PAYOUT_ENCRYPTION_KEY is required: deriving from the login secret would make saved data
 * unreadable whenever that secret is rotated.
 */
const key = (purpose: string) => crypto.createHash('sha256').update(`ek-${purpose}:${env.PAYOUT_ENCRYPTION_KEY ?? env.JWT_ACCESS_SECRET}`).digest();

export const encryptionReady = () => env.NODE_ENV !== 'production' || Boolean(env.PAYOUT_ENCRYPTION_KEY);

export function encryptBytes(purpose: string, plain: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(purpose), iv);
  const enc = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]);
}

export function decryptBytes(purpose: string, blob: Buffer): Buffer {
  const d = crypto.createDecipheriv('aes-256-gcm', key(purpose), blob.subarray(0, 12));
  d.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([d.update(blob.subarray(28)), d.final()]);
}

export const encryptText = (purpose: string, plain: string) => encryptBytes(purpose, Buffer.from(plain, 'utf8')).toString('base64');
export const decryptText = (purpose: string, blob: string) => decryptBytes(purpose, Buffer.from(blob, 'base64')).toString('utf8');
