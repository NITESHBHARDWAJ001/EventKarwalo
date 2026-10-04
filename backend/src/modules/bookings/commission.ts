import { prisma } from '../../database/prisma';

const KEY = 'commission_bps';
/** 10% until an admin changes it. Basis points: 1000 = 10.00%. */
export const DEFAULT_COMMISSION_BPS = 1000;
export const MAX_COMMISSION_BPS = 5000;

export async function getDefaultCommissionBps(): Promise<number> {
  const row = await prisma.platformSetting.findUnique({ where: { key: KEY } });
  return typeof row?.value === 'number' ? row.value : DEFAULT_COMMISSION_BPS;
}

export async function setDefaultCommissionBps(bps: number) {
  await prisma.platformSetting.upsert({ where: { key: KEY }, update: { value: bps }, create: { key: KEY, value: bps } });
}

/** The vendor's own rate if an admin set one, otherwise the platform default. */
export async function commissionBpsFor(vendorId: string): Promise<number> {
  const v = await prisma.vendorProfile.findUnique({ where: { id: vendorId }, select: { commissionBps: true } });
  return v?.commissionBps ?? (await getDefaultCommissionBps());
}

/** Rupee split of a price. The platform's share is rounded to the nearest rupee; the vendor gets the rest, so the two always add up. */
export function splitAmount(amount: number, bps: number) {
  const commissionAmount = Math.round((amount * bps) / 10_000);
  return { commissionBps: bps, commissionAmount, vendorAmount: amount - commissionAmount };
}
