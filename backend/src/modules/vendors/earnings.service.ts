import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { unreadCount } from '../chat/chat.service';

async function vendorOf(userId: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true, ratingAvg: true, ratingCount: true, status: true } });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  return v;
}

/** What the vendor has earned, what is on its way, and what is held until the work is done. All figures are after the platform's commission. */
export async function earnings(userId: string) {
  const v = await vendorOf(userId);
  const [payouts, held, awaiting, account] = await Promise.all([
    prisma.payout.findMany({ where: { vendorId: v.id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, amount: true, status: true, reference: true, paidAt: true, createdAt: true, booking: { select: { title: true, amount: true, commissionAmount: true, eventDate: true } } } }),
    prisma.booking.findMany({ where: { vendorId: v.id, status: { in: ['PAID', 'DISPUTED'] } }, orderBy: { eventDate: 'asc' }, take: 100, select: { id: true, title: true, vendorAmount: true, eventDate: true, status: true } }),
    prisma.booking.aggregate({ where: { vendorId: v.id, status: 'AWAITING_PAYMENT' }, _sum: { vendorAmount: true }, _count: true }),
    prisma.vendorPayoutAccount.findUnique({ where: { vendorId: v.id }, select: { hint: true, method: true } }),
  ]);
  const sum = (s: 'PENDING' | 'PAID') => payouts.filter((p) => p.status === s).reduce((a, p) => a + p.amount, 0);
  return {
    totals: {
      paidOut: sum('PAID'),
      onItsWay: sum('PENDING'),
      held: held.reduce((a, b) => a + b.vendorAmount, 0),
      awaitingCustomerPayment: awaiting._sum.vendorAmount ?? 0,
      lifetimeEarned: sum('PAID') + sum('PENDING'),
      platformFees: payouts.reduce((a, p) => a + p.booking.commissionAmount, 0),
    },
    payoutAccount: account,
    payouts: payouts.map((p) => ({ id: p.id, title: p.booking.title, amount: p.amount, jobPrice: p.booking.amount, platformFee: p.booking.commissionAmount, status: p.status, reference: p.reference, paidAt: p.paidAt, createdAt: p.createdAt })),
    held: held.map((b) => ({ id: b.id, title: b.title, amount: b.vendorAmount, eventDate: b.eventDate, disputed: b.status === 'DISPUTED' })),
  };
}

/** The numbers on the vendor's overview: what needs attention today. */
export async function summary(userId: string) {
  const v = await vendorOf(userId);
  const now = new Date();
  const [bids, upcoming, awaiting, pendingPayout, unread] = await Promise.all([
    prisma.bid.count({ where: { vendorId: v.id, status: 'ACTIVE', requirement: { status: 'OPEN' } } }),
    prisma.booking.count({ where: { vendorId: v.id, status: 'PAID', eventDate: { gte: now } } }),
    prisma.booking.count({ where: { vendorId: v.id, status: { in: ['OFFERED', 'AWAITING_PAYMENT'] } } }),
    prisma.payout.aggregate({ where: { vendorId: v.id, status: 'PENDING' }, _sum: { amount: true } }),
    unreadCount(userId),
  ]);
  return { activeBids: bids, upcomingJobs: upcoming, waitingOnCustomers: awaiting, payoutOnItsWay: pendingPayout._sum.amount ?? 0, rating: v.ratingAvg, reviews: v.ratingCount, unreadChats: unread.vendor };
}
