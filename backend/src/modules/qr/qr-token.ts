import crypto from 'node:crypto';

/**
 * QR content is an opaque random token, "EK1-" + 22 base64url chars (128 bits).
 * It carries no name, id, email or event data; it is only a key into our database.
 */
export const TOKEN_PATTERN = /^EK1-[A-Za-z0-9_-]{22}$/;

export function generateToken(): string {
  return `EK1-${crypto.randomBytes(16).toString('base64url')}`;
}

/** What scanner devices store instead of the token itself. */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Scanners (and keyboard-wedge readers) may add whitespace or a trailing newline. */
export function normalizeToken(raw: string): string {
  return raw.trim();
}
