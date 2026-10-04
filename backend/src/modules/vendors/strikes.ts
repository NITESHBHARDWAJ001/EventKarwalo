import { prisma } from '../../database/prisma';

const DAY = 86_400_000;

/** A mark against someone who broke a marketplace rule. What counts, and what it costs, is decided by the caller. */
export type StrikeKind = 'IGNORED_BIDS' | 'UNPAID_BOOKING' | 'VENDOR_CANCELLED';

export async function addStrike(userId: string, kind: StrikeKind, refId?: string) {
  await prisma.marketplaceStrike.create({ data: { userId, kind, refId: refId ?? null } });
}

export async function recentStrikes(userId: string, kinds: StrikeKind[], days: number) {
  return prisma.marketplaceStrike.findMany({
    where: { userId, kind: { in: kinds }, createdAt: { gte: new Date(Date.now() - days * DAY) } },
    orderBy: { createdAt: 'desc' }, select: { createdAt: true },
  });
}
