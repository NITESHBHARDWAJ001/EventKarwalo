import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { unreadCount } from '../chat/chat.service';

async function vendorOf(userId: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true, ratingAvg: true, ratingCount: true, status: true } });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  return v;
}

/** The vendor's share (after the platform's commission) of what a customer has actually paid so far on a booking. */
const shareOf = (b: { amount: number; vendorAmount: number; payments: { amount: number; refundedAmount: number }[] }) => {
  const paid = b.payments.reduce((n, p) => n + p.amount - p.refundedAmount, 0);
  return b.amount > 0 ? Math.round((b.vendorAmount * Math.min(paid, b.amount)) / b.amount) : 0;
};

/** What the vendor has earned, what is on its way, and what is held until the work is done. All figures are after the platform's commission. */
export async function earnings(userId: string) {
  const v = await vendorOf(userId);
  const [payouts, held, awaiting, account] = await Promise.all([
    prisma.payout.findMany({ where: { vendorId: v.id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, amount: true, status: true, reference: true, paidAt: true, createdAt: true, booking: { select: { title: true, amount: true, commissionAmount: true, eventDate: true } } } }),
    prisma.booking.findMany({ where: { vendorId: v.id, status: { in: ['CONFIRMED', 'PAID', 'DISPUTED'] } }, orderBy: { eventDate: 'asc' }, take: 100, select: { id: true, title: true, amount: true, vendorAmount: true, eventDate: true, status: true, payments: { where: { status: { in: ['SUCCEEDED', 'PARTIALLY_REFUNDED'] } }, select: { amount: true, refundedAmount: true } } } }),
    prisma.booking.findMany({ where: { vendorId: v.id, status: { in: ['AWAITING_PAYMENT', 'CONFIRMED'] } }, take: 200, select: { amount: true, vendorAmount: true, payments: { where: { status: { in: ['SUCCEEDED', 'PARTIALLY_REFUNDED'] } }, select: { amount: true, refundedAmount: true } } } }),
    prisma.vendorPayoutAccount.findUnique({ where: { vendorId: v.id }, select: { hint: true, method: true } }),
  ]);
  const sum = (s: 'PENDING' | 'PAID') => payouts.filter((p) => p.status === s).reduce((a, p) => a + p.amount, 0);
  return {
    totals: {
      paidOut: sum('PAID'),
      onItsWay: sum('PENDING'),
      held: held.reduce((a, b) => a + shareOf(b), 0),
      awaitingCustomerPayment: awaiting.reduce((a, b) => a + (b.vendorAmount - shareOf(b)), 0),
      lifetimeEarned: sum('PAID') + sum('PENDING'),
      platformFees: payouts.reduce((a, p) => a + p.booking.commissionAmount, 0),
    },
    payoutAccount: account,
    payouts: payouts.map((p) => ({ id: p.id, title: p.booking.title, amount: p.amount, jobPrice: p.booking.amount, platformFee: p.booking.commissionAmount, status: p.status, reference: p.reference, paidAt: p.paidAt, createdAt: p.createdAt })),
    held: held.map((b) => ({ id: b.id, title: b.title, amount: shareOf(b), eventDate: b.eventDate, disputed: b.status === 'DISPUTED', balanceDue: b.status === 'CONFIRMED' })),
  };
}

/** The numbers on the vendor's overview: what needs attention today. */
export async function summary(userId: string) {
  const v = await vendorOf(userId);
  const now = new Date();
  const [bids, upcoming, awaiting, pendingPayout, unread] = await Promise.all([
    prisma.bid.count({ where: { vendorId: v.id, status: 'ACTIVE', requirement: { status: 'OPEN' } } }),
    prisma.booking.count({ where: { vendorId: v.id, status: { in: ['CONFIRMED', 'PAID'] }, eventDate: { gte: now } } }),
    prisma.booking.count({ where: { vendorId: v.id, status: { in: ['OFFERED', 'AWAITING_PAYMENT', 'CONFIRMED'] } } }),
    prisma.payout.aggregate({ where: { vendorId: v.id, status: 'PENDING' }, _sum: { amount: true } }),
    unreadCount(userId),
  ]);
  return { activeBids: bids, upcomingJobs: upcoming, waitingOnCustomers: awaiting, payoutOnItsWay: pendingPayout._sum.amount ?? 0, rating: v.ratingAvg, reviews: v.ratingCount, unreadChats: unread.vendor };
}
