import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { env } from '../../config/env';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';

/**
 * Where the platform sends a vendor's money. The account number or UPI id is encrypted at rest (AES-256-GCM) and is never sent
 * back to the vendor or listed anywhere: the vendor sees a short hint, and a platform admin can open the full details only
 * for a payout they are about to send (each look is written to the audit log).
 */
const key = () => crypto.createHash('sha256').update(`ek-payout:${env.PAYOUT_ENCRYPTION_KEY ?? env.JWT_ACCESS_SECRET}`).digest();

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}

export function decrypt(blob: string): string {
  const raw = Buffer.from(blob, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

const holder = z.string().trim().min(2, 'Enter the name on the account').max(80);
export const payoutAccountSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('UPI'), holderName: holder, upiId: z.string().trim().regex(/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/, 'Enter a UPI id like name@bank') }),
  z.object({
    method: z.literal('BANK'), holderName: holder,
    accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'An account number has 9 to 18 digits'),
    ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter the 11-character IFSC code, e.g. HDFC0001234'),
    bankName: z.string().trim().min(2).max(60).optional(),
  }),
]);
type Input = z.infer<typeof payoutAccountSchema>;

function hintFor(i: Input): string {
  if (i.method === 'UPI') { const [name = '', bank = ''] = i.upiId.split('@'); return `UPI ${name.slice(0, 2)}***@${bank}`; }
  return `A/c ending ${i.accountNumber.slice(-4)} · ${i.ifsc}`;
}

async function vendorOf(userId: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true } });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  return v;
}

export async function getMine(userId: string) {
  const v = await vendorOf(userId);
  const a = await prisma.vendorPayoutAccount.findUnique({ where: { vendorId: v.id }, select: { method: true, holderName: true, hint: true, updatedAt: true } });
  return { account: a };
}

export async function saveMine(userId: string, input: Input) {
  // In production a dedicated key is required: deriving it from the login secret would make saved details unreadable whenever that secret is rotated.
  if (env.NODE_ENV === 'production' && !env.PAYOUT_ENCRYPTION_KEY) throw new HttpError(503, 'Payout details cannot be saved right now. Please try again later.', 'UNAVAILABLE');
  const v = await vendorOf(userId);
  const secret = input.method === 'UPI' ? { upiId: input.upiId } : { accountNumber: input.accountNumber, ifsc: input.ifsc, bankName: input.bankName ?? null };
  const data = { method: input.method, holderName: input.holderName, payload: encrypt(JSON.stringify(secret)), hint: hintFor(input) };
  await prisma.vendorPayoutAccount.upsert({ where: { vendorId: v.id }, update: data, create: { vendorId: v.id, ...data } });
  await audit({ actorId: userId, action: 'vendor.payout_account_saved', entity: 'VendorProfile', entityId: v.id, metadata: { method: input.method } });
  return getMine(userId);
}

export async function removeMine(userId: string) {
  const v = await vendorOf(userId);
  await prisma.vendorPayoutAccount.deleteMany({ where: { vendorId: v.id } });
  await audit({ actorId: userId, action: 'vendor.payout_account_removed', entity: 'VendorProfile', entityId: v.id });
}

/** For a platform admin sending a payout: the full details, once asked for, and logged. */
export async function revealForPayout(adminId: string, payoutId: string) {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId }, select: { id: true, amount: true, status: true, vendorId: true } });
  if (!payout) throw HttpError.notFound();
  const a = await prisma.vendorPayoutAccount.findUnique({ where: { vendorId: payout.vendorId } });
  await audit({ actorId: adminId, action: 'payout.account_viewed', entity: 'Payout', entityId: payoutId });
  if (!a) return { account: null };
  return { account: { method: a.method, holderName: a.holderName, ...(JSON.parse(decrypt(a.payload)) as Record<string, string | null>) } };
}

/** True when this vendor has told us where to send money. */
export async function hasPayoutAccount(vendorId: string) {
  return (await prisma.vendorPayoutAccount.count({ where: { vendorId } })) > 0;
}
