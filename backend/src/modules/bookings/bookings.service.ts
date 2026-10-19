import type { Booking, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { inr, notify, notifyMany, platformAdminIds } from '../notifications/notifications.service';
import { addStrike, recentStrikes } from '../vendors/strikes';
import { commissionBpsFor, splitAmount } from './commission';
import { getProvider, paymentStatus, requireProvider } from './payments';
import { hasPayoutAccount } from '../vendors/payout-account.service';
import {
  AUTO_COMPLETE_DAYS, FREE_CANCEL_DAYS, OFFER_VALID_DAYS, PAY_WITHIN_HOURS, REVIEW_WINDOW_DAYS, VENDOR_STRIKE_LIMIT, VENDOR_STRIKE_WINDOW_DAYS,
  type offerSchema,
} from './bookings.schemas';

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** How long before an unpaid booking lapses the customer gets a reminder. */
const REMINDER_BEFORE_HOURS = 24;

type Role = 'customer' | 'vendor';

const INCLUDE = {
  vendor: { select: { id: true, ownerId: true, businessName: true, slug: true, logoUrl: true } },
  customer: { select: { id: true, name: true } },
  payout: { select: { status: true } },
  review: { select: { rating: true, comment: true, vendorReply: true, hidden: true } },
} satisfies Prisma.BookingInclude;
type Full = Prisma.BookingGetPayload<{ include: typeof INCLUDE }>;

/** Each side sees what concerns them: the customer the price, the vendor the price, the platform's cut and what they will receive. */
export function bookingView(b: Full, role: Role) {
  return {
    id: b.id, title: b.title, description: b.description, amount: b.amount, eventDate: b.eventDate, status: b.status, expiresAt: b.expiresAt,
    cancelReason: b.cancelReason, cancelledBy: b.cancelledBy, disputeReason: b.disputeReason, disputedBy: b.disputedBy, completedAt: b.completedAt, createdAt: b.createdAt,
    fromRequest: b.requirementId !== null,
    review: b.review && !b.review.hidden ? { rating: b.review.rating, comment: b.review.comment, vendorReply: b.review.vendorReply } : null,
    canReview: role === 'customer' && b.status === 'COMPLETED' && !b.review && b.completedAt !== null && b.completedAt.getTime() > Date.now() - REVIEW_WINDOW_DAYS * DAY,
    vendor: { name: b.vendor.businessName, slug: b.vendor.slug, logoUrl: b.vendor.logoUrl },
    customer: { name: b.customer.name },
    role,
    ...(role === 'vendor' ? { commissionBps: b.commissionBps, commissionAmount: b.commissionAmount, vendorAmount: b.vendorAmount, payoutStatus: b.payout?.status ?? null } : {}),
  };
}

async function load(id: string) {
  const b = await prisma.booking.findUnique({ where: { id }, include: INCLUDE });
  if (!b) throw HttpError.notFound();
  return b;
}

/** Which side of the booking this person is, or 404: a booking is invisible to anyone else. */
async function mine(userId: string, id: string) {
  const b = await load(id);
  const role: Role | null = b.customerId === userId ? 'customer' : b.vendor.ownerId === userId ? 'vendor' : null;
  if (!role) throw HttpError.notFound();
  return { b, role };
}

const refetch = async (id: string, role: Role) => ({ booking: bookingView(await load(id), role) });

// ------------------------------------------------------------------ reading

export async function listFor(userId: string, as: Role) {
  await sweepBookings();
  const where: Prisma.BookingWhereInput = as === 'customer' ? { customerId: userId } : { vendor: { ownerId: userId } };
  const rows = await prisma.booking.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100, include: INCLUDE });
  return { bookings: rows.map((b) => bookingView(b, as)), payments: await publicPaymentStatus() };
}

export async function publicPaymentStatus() {
  const s = await paymentStatus();
  return { open: s.open, test: s.test };
}

/** The bookings between one customer and one vendor, for the chat thread. */
export async function forPair(viewerId: string, vendorId: string, customerId: string, role: Role) {
  const rows = await prisma.booking.findMany({ where: { vendorId, customerId }, orderBy: { createdAt: 'desc' }, take: 20, include: INCLUDE });
  void viewerId;
  return rows.map((b) => bookingView(b, role));
}

// ------------------------------------------------------------------ creating

/** A vendor puts a price on a job inside a chat. Nothing is owed until the customer accepts. */
export async function createOffer(userId: string, input: z.infer<typeof offerSchema>) {
  const convo = await prisma.conversation.findUnique({ where: { id: input.conversationId }, select: { id: true, customerId: true, vendor: { select: { id: true, ownerId: true, status: true, businessName: true } } } });
  if (!convo || convo.vendor.ownerId !== userId) throw HttpError.notFound();
  if (convo.vendor.status !== 'ACTIVE') throw HttpError.forbidden('Your profile must be live to send offers');
  if ((await prisma.booking.count({ where: { vendorId: convo.vendor.id, customerId: convo.customerId, status: 'OFFERED' } })) >= 3) {
    throw HttpError.badRequest('You already have 3 offers waiting for this customer');
  }
  const split = splitAmount(input.amount, await commissionBpsFor(convo.vendor.id));
  const b = await prisma.booking.create({
    data: {
      customerId: convo.customerId, vendorId: convo.vendor.id, title: input.title, description: input.description ?? null, amount: input.amount, eventDate: input.eventDate,
      status: 'OFFERED', expiresAt: new Date(Date.now() + OFFER_VALID_DAYS * DAY), ...split,
    },
  });
  await audit({ actorId: userId, action: 'booking.offered', entity: 'Booking', entityId: b.id, metadata: { amount: input.amount } });
  await notify(convo.customerId, { type: 'OFFER_RECEIVED', title: `${convo.vendor.businessName} sent you an offer`, body: `${input.title}: ${inr(input.amount)}`, url: '/bookings', email: true });
  return refetch(b.id, 'vendor');
}

/** Called when a poster accepts a bid: the job and price are already agreed, so it goes straight to "waiting for payment". */
export async function createFromBid(input: { customerId: string; vendorId: string; requirementId: string; title: string; amount: number; eventDate: Date }) {
  const split = splitAmount(input.amount, await commissionBpsFor(input.vendorId));
  const b = await prisma.booking.create({
    data: { ...input, status: 'AWAITING_PAYMENT', expiresAt: new Date(Date.now() + PAY_WITHIN_HOURS * HOUR), ...split },
    select: { id: true },
  });
  await audit({ actorId: input.customerId, action: 'booking.created_from_bid', entity: 'Booking', entityId: b.id, metadata: { amount: input.amount } });
  return b;
}

export async function respond(userId: string, id: string, accept: boolean) {
  const { b, role } = await mine(userId, id);
  if (role !== 'customer') throw HttpError.forbidden();
  if (b.status !== 'OFFERED') throw HttpError.conflict(`This offer is already ${b.status.toLowerCase().replace('_', ' ')}`);
  if (b.expiresAt && b.expiresAt < new Date()) throw HttpError.conflict('This offer has expired');
  if (!accept) {
    await prisma.booking.update({ where: { id }, data: { status: 'CANCELLED', cancelledBy: 'customer', cancelReason: 'Offer declined' } });
    await audit({ actorId: userId, action: 'booking.declined', entity: 'Booking', entityId: id });
    await notify(b.vendor.ownerId, { type: 'OFFER_DECLINED', title: `${b.customer.name} declined your offer`, body: b.title, url: '/vendor/bookings' });
    return refetch(id, 'customer');
  }
  // The price is frozen now, at today's commission rate.
  const split = splitAmount(b.amount, await commissionBpsFor(b.vendorId));
  const claimed = await prisma.booking.updateMany({ where: { id, status: 'OFFERED' }, data: { status: 'AWAITING_PAYMENT', expiresAt: new Date(Date.now() + PAY_WITHIN_HOURS * HOUR), ...split } });
  if (claimed.count === 0) throw HttpError.conflict('This offer changed. Please refresh.');
  await audit({ actorId: userId, action: 'booking.accepted', entity: 'Booking', entityId: id });
  await notify(b.vendor.ownerId, { type: 'OFFER_ACCEPTED', title: `${b.customer.name} accepted your offer`, body: `${b.title}. Waiting for them to pay on Event Karwalo.`, url: '/vendor/bookings', email: true });
  return refetch(id, 'customer');
}

export async function withdrawOffer(userId: string, id: string) {
  const { b, role } = await mine(userId, id);
  if (role !== 'vendor') throw HttpError.forbidden();
  if (b.status !== 'OFFERED') throw HttpError.conflict('Only an offer waiting for the customer can be withdrawn');
  await prisma.booking.update({ where: { id }, data: { status: 'CANCELLED', cancelledBy: 'vendor', cancelReason: 'Offer withdrawn' } });
  await audit({ actorId: userId, action: 'booking.offer_withdrawn', entity: 'Booking', entityId: id });
  await notify(b.customerId, { type: 'OFFER_WITHDRAWN', title: `${b.vendor.businessName} withdrew an offer`, body: b.title, url: '/bookings' });
  return refetch(id, 'vendor');
}

// ------------------------------------------------------------------ money

export async function pay(userId: string, id: string) {
  const { b, role } = await mine(userId, id);
  if (role !== 'customer') throw HttpError.forbidden();
  if (b.status !== 'AWAITING_PAYMENT') throw HttpError.conflict('This booking is not waiting for payment');
  const provider = await requireProvider();
  // Claim it first so a double click cannot charge twice.
  const claimed = await prisma.booking.updateMany({ where: { id, status: 'AWAITING_PAYMENT' }, data: { status: 'PAID', expiresAt: null } });
  if (claimed.count === 0) throw HttpError.conflict('This booking was just paid');
  try {
    const charge = await provider.charge({ bookingId: id, amount: b.amount });
    await prisma.payment.create({ data: { bookingId: id, amount: b.amount, provider: provider.name, providerRef: charge.providerRef, status: 'SUCCEEDED' } });
  } catch (e) {
    await prisma.booking.update({ where: { id }, data: { status: 'AWAITING_PAYMENT', expiresAt: b.expiresAt } });
    throw e instanceof HttpError ? e : new HttpError(502, 'The payment did not go through. You have not been charged.', 'PAYMENT_FAILED');
  }
  await audit({ actorId: userId, action: 'booking.paid', entity: 'Booking', entityId: id, metadata: { amount: b.amount, provider: provider.name } });
  await notify(b.vendor.ownerId, { type: 'BOOKING_PAID', title: `${b.customer.name} paid for ${b.title}`, body: `${inr(b.amount)} is held by Event Karwalo. You receive ${inr(b.vendorAmount)} once the work is done.`, url: '/vendor/bookings', email: true });
  return refetch(id, 'customer');
}

async function refundPayments(bookingId: string) {
  const payments = await prisma.payment.findMany({ where: { bookingId, status: 'SUCCEEDED' } });
  const provider = getProvider();
  for (const p of payments) {
    // A real gateway is asked to return the money; if none is configured the record is still marked so an admin can settle it by hand.
    if (provider && provider.name === p.provider) await provider.refund({ providerRef: p.providerRef, amount: p.amount });
    await prisma.payment.update({ where: { id: p.id }, data: { status: 'REFUNDED' } });
  }
}

/** If the vendor has not said where to send money, ask (at most once a week). */
async function remindPayoutDetails(vendorId: string) {
  if (await hasPayoutAccount(vendorId)) return;
  const owner = await prisma.vendorProfile.findUnique({ where: { id: vendorId }, select: { ownerId: true } });
  if (!owner) return;
  const recent = await prisma.notification.findFirst({ where: { userId: owner.ownerId, type: 'PAYOUT_DETAILS_NEEDED', createdAt: { gte: new Date(Date.now() - 7 * DAY) } }, select: { id: true } });
  if (!recent) await notify(owner.ownerId, { type: 'PAYOUT_DETAILS_NEEDED', title: 'Add your payout details to get paid', body: 'A job was completed but we do not know where to send the money yet.', url: '/vendor/earnings', email: true });
}

/** The money goes to the vendor (minus commission): record what the platform now owes them. */
async function releaseToVendor(b: Pick<Booking, 'id' | 'vendorId' | 'vendorAmount'>) {
  await prisma.$transaction([
    prisma.booking.update({ where: { id: b.id }, data: { status: 'COMPLETED', completedAt: new Date() } }),
    prisma.payout.upsert({ where: { bookingId: b.id }, update: {}, create: { bookingId: b.id, vendorId: b.vendorId, amount: b.vendorAmount } }),
  ]);
  await remindPayoutDetails(b.vendorId);
}

export async function complete(userId: string, id: string) {
  const { b, role } = await mine(userId, id);
  if (role !== 'customer') throw HttpError.forbidden('Only the customer confirms that the work was done');
  if (b.status !== 'PAID') throw HttpError.conflict('Only a paid booking can be completed');
  if (b.eventDate > new Date()) throw HttpError.conflict('You can confirm once the event date has arrived');
  await releaseToVendor(b);
  await audit({ actorId: userId, action: 'booking.completed', entity: 'Booking', entityId: id });
  await notify(b.vendor.ownerId, { type: 'BOOKING_COMPLETED', title: `${b.title} is marked complete`, body: `${inr(b.vendorAmount)} will be paid out to you.`, url: '/vendor/bookings', email: true });
  return refetch(id, 'customer');
}

export async function cancel(userId: string, id: string, reason: string | null | undefined) {
  const { b, role } = await mine(userId, id);
  if (b.status !== 'OFFERED' && b.status !== 'AWAITING_PAYMENT' && b.status !== 'PAID') throw HttpError.conflict(`This booking is already ${b.status.toLowerCase().replace('_', ' ')}`);
  const wasPaid = b.status === 'PAID';
  if (wasPaid && role === 'customer' && b.eventDate.getTime() < Date.now() + FREE_CANCEL_DAYS * DAY) {
    throw HttpError.conflict(`A paid booking can be cancelled up to ${FREE_CANCEL_DAYS} days before the event. After that, please open a dispute and the platform will help.`);
  }
  const claimed = await prisma.booking.updateMany({ where: { id, status: b.status }, data: { status: 'CANCELLED', cancelledBy: role, cancelReason: reason ?? null, expiresAt: null } });
  if (claimed.count === 0) throw HttpError.conflict('This booking just changed. Please refresh.');
  if (wasPaid) await refundPayments(id);
  if (wasPaid && role === 'vendor') await vendorCancelled(b.vendor.ownerId, b.vendorId, id);
  await audit({ actorId: userId, action: 'booking.cancelled', entity: 'Booking', entityId: id, metadata: { by: role, wasPaid } });
  await notify(role === 'customer' ? b.vendor.ownerId : b.customerId, { type: 'BOOKING_CANCELLED', title: `${b.title} was cancelled`, body: reason ? `Reason: ${reason}` : wasPaid && role === 'vendor' ? 'You have been refunded in full.' : null, url: role === 'customer' ? '/vendor/bookings' : '/bookings', email: wasPaid });
  return refetch(id, role);
}

/** A vendor who walks away from a paid job gets a strike; repeated cancellations suspend the profile until an admin looks. */
async function vendorCancelled(ownerId: string, vendorId: string, bookingId: string) {
  await addStrike(ownerId, 'VENDOR_CANCELLED', bookingId);
  const strikes = await recentStrikes(ownerId, ['VENDOR_CANCELLED'], VENDOR_STRIKE_WINDOW_DAYS);
  if (strikes.length >= VENDOR_STRIKE_LIMIT) {
    await prisma.vendorProfile.update({ where: { id: vendorId }, data: { status: 'SUSPENDED', statusNote: 'Hidden automatically after repeatedly cancelling paid bookings. Contact the platform to be reviewed.' } });
    await audit({ actorId: ownerId, action: 'vendor.auto_suspended', entity: 'VendorProfile', entityId: vendorId, metadata: { strikes: strikes.length } });
  }
}

export async function dispute(userId: string, id: string, reason: string) {
  const { b, role } = await mine(userId, id);
  if (b.status !== 'PAID') throw HttpError.conflict('A dispute can be raised on a paid booking that is not completed yet');
  const claimed = await prisma.booking.updateMany({ where: { id, status: 'PAID' }, data: { status: 'DISPUTED', disputeReason: reason, disputedBy: role } });
  if (claimed.count === 0) throw HttpError.conflict('This booking just changed. Please refresh.');
  await audit({ actorId: userId, action: 'booking.disputed', entity: 'Booking', entityId: id, metadata: { by: role } });
  await notify(role === 'customer' ? b.vendor.ownerId : b.customerId, { type: 'BOOKING_DISPUTED', title: `A problem was reported on ${b.title}`, body: 'The money stays held while the platform reviews it.', url: role === 'customer' ? '/vendor/bookings' : '/bookings', email: true });
  await notifyMany(await platformAdminIds(), { type: 'ADMIN_DISPUTE', title: `Dispute to decide: ${b.title}`, body: inr(b.amount) + ' is held.', email: true });
  return refetch(id, role);
}

// ------------------------------------------------------------------ housekeeping

/**
 * Offers lapse after a week. Unpaid bookings lapse after 48 hours (only counted while payments are open, so nobody is
 * penalised for a switch the platform has not turned on) and cost the customer a strike. Paid bookings complete by
 * themselves a few days after the event unless someone disputes them.
 */
export async function sweepBookings(now = new Date()) {
  await prisma.booking.updateMany({ where: { status: 'OFFERED', expiresAt: { lt: now } }, data: { status: 'CANCELLED', cancelledBy: 'system', cancelReason: 'Offer expired' } });

  if ((await paymentStatus()).open) {
    // A day before an unpaid booking lapses, tell the customer once (they lose the slot and earn a strike if it lapses).
    const soon = await prisma.booking.findMany({
      where: { status: 'AWAITING_PAYMENT', reminderSentAt: null, expiresAt: { gt: now, lt: new Date(now.getTime() + REMINDER_BEFORE_HOURS * HOUR) } },
      select: { id: true, customerId: true, title: true, amount: true, expiresAt: true, vendor: { select: { businessName: true } } }, take: 200,
    });
    for (const b of soon) {
      const claimed = await prisma.booking.updateMany({ where: { id: b.id, reminderSentAt: null, status: 'AWAITING_PAYMENT' }, data: { reminderSentAt: now } });
      if (claimed.count) {
        const hours = Math.max(1, Math.round((b.expiresAt!.getTime() - now.getTime()) / HOUR));
        await notify(b.customerId, { type: 'PAYMENT_REMINDER', title: `Pay for ${b.title} within ${hours} hour${hours === 1 ? '' : 's'}`, body: `${inr(b.amount)} to ${b.vendor.businessName}. Unpaid bookings are cancelled automatically.`, url: '/bookings', email: true });
      }
    }

    const unpaid = await prisma.booking.findMany({ where: { status: 'AWAITING_PAYMENT', expiresAt: { lt: now } }, select: { id: true, customerId: true, title: true, vendor: { select: { ownerId: true } } }, take: 200 });
    for (const u of unpaid) {
      const claimed = await prisma.booking.updateMany({ where: { id: u.id, status: 'AWAITING_PAYMENT' }, data: { status: 'CANCELLED', cancelledBy: 'system', cancelReason: 'Not paid in time', expiresAt: null } });
      if (claimed.count) {
        await addStrike(u.customerId, 'UNPAID_BOOKING', u.id);
        await audit({ actorId: u.customerId, action: 'booking.expired_unpaid', entity: 'Booking', entityId: u.id });
        await notify(u.customerId, { type: 'BOOKING_EXPIRED', title: `${u.title} was cancelled because it was not paid in time`, url: '/bookings' });
        await notify(u.vendor.ownerId, { type: 'BOOKING_EXPIRED', title: `${u.title} was cancelled: the customer did not pay in time`, url: '/vendor/bookings' });
      }
    }
  }

  const due = await prisma.booking.findMany({ where: { status: 'PAID', eventDate: { lt: new Date(now.getTime() - AUTO_COMPLETE_DAYS * DAY) } }, select: { id: true, vendorId: true, vendorAmount: true, title: true, customerId: true, vendor: { select: { ownerId: true } } }, take: 200 });
  for (const d of due) {
    const claimed = await prisma.booking.updateMany({ where: { id: d.id, status: 'PAID' }, data: { status: 'COMPLETED', completedAt: now } });
    if (claimed.count) {
      await prisma.payout.upsert({ where: { bookingId: d.id }, update: {}, create: { bookingId: d.id, vendorId: d.vendorId, amount: d.vendorAmount } });
      await remindPayoutDetails(d.vendorId);
      await audit({ action: 'booking.auto_completed', entity: 'Booking', entityId: d.id });
      await notify(d.vendor.ownerId, { type: 'BOOKING_COMPLETED', title: `${d.title} was completed automatically`, body: `${inr(d.vendorAmount)} will be paid out to you.`, url: '/vendor/bookings', email: true });
      await notify(d.customerId, { type: 'BOOKING_COMPLETED', title: `${d.title} was completed`, body: 'You can now leave a review.', url: '/bookings' });
    }
  }
}

// ------------------------------------------------------------------ platform admin

export async function adminList(status?: string) {
  const rows = await prisma.booking.findMany({
    where: status ? { status: status as never } : {}, orderBy: { createdAt: 'desc' }, take: 200,
    include: { ...INCLUDE, payments: { select: { status: true, provider: true, amount: true } } },
  });
  return {
    bookings: rows.map((b) => ({
      id: b.id, title: b.title, amount: b.amount, commissionAmount: b.commissionAmount, commissionBps: b.commissionBps, vendorAmount: b.vendorAmount, status: b.status, eventDate: b.eventDate,
      createdAt: b.createdAt, vendor: b.vendor.businessName, customer: b.customer.name, disputeReason: b.disputeReason, disputedBy: b.disputedBy, cancelReason: b.cancelReason, payoutStatus: b.payout?.status ?? null,
      payments: b.payments,
    })),
  };
}

export async function adminResolve(adminId: string, id: string, action: 'RELEASE' | 'REFUND', note: string | null | undefined) {
  const b = await load(id);
  if (b.status !== 'DISPUTED') throw HttpError.conflict('Only a disputed booking can be resolved');
  const claimed = await prisma.booking.updateMany({ where: { id, status: 'DISPUTED' }, data: { status: 'PAID' } });
  if (claimed.count === 0) throw HttpError.conflict('This booking just changed');
  if (action === 'RELEASE') {
    await releaseToVendor(b);
  } else {
    await prisma.booking.update({ where: { id }, data: { status: 'CANCELLED', cancelledBy: 'admin', cancelReason: note ?? 'Refunded after a dispute', expiresAt: null } });
    await refundPayments(id);
  }
  await audit({ actorId: adminId, action: action === 'RELEASE' ? 'booking.dispute_released' : 'booking.dispute_refunded', entity: 'Booking', entityId: id, metadata: { note: note ?? null } });
  const outcome = action === 'RELEASE' ? 'The money was released to the vendor.' : 'The customer was refunded.';
  await notify(b.customerId, { type: 'DISPUTE_RESOLVED', title: `Dispute decided: ${b.title}`, body: outcome, url: '/bookings', email: true });
  await notify(b.vendor.ownerId, { type: 'DISPUTE_RESOLVED', title: `Dispute decided: ${b.title}`, body: outcome, url: '/vendor/bookings', email: true });
}

export async function adminPayouts(status?: 'PENDING' | 'PAID') {
  const rows = await prisma.payout.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 200, include: { booking: { select: { title: true, vendor: { select: { businessName: true } } } } } });
  return { payouts: rows.map((p) => ({ id: p.id, amount: p.amount, status: p.status, reference: p.reference, paidAt: p.paidAt, createdAt: p.createdAt, title: p.booking.title, vendor: p.booking.vendor.businessName })) };
}

export async function adminMarkPayoutPaid(adminId: string, payoutId: string, reference: string) {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId }, select: { amount: true, booking: { select: { title: true, vendor: { select: { ownerId: true } } } } } });
  const claimed = await prisma.payout.updateMany({ where: { id: payoutId, status: 'PENDING' }, data: { status: 'PAID', reference, paidAt: new Date() } });
  if (claimed.count === 0) throw HttpError.conflict('This payout is not pending');
  await audit({ actorId: adminId, action: 'payout.paid', entity: 'Payout', entityId: payoutId, metadata: { reference } });
  if (payout) await notify(payout.booking.vendor.ownerId, { type: 'PAYOUT_SENT', title: `Payout sent: ${inr(payout.amount)}`, body: `For ${payout.booking.title}. Bank reference: ${reference}.`, url: '/vendor/bookings', email: true });
}

/** The platform's numbers: what has been paid in, what is held, what has been earned and what is owed to vendors. */
export async function adminFinance() {
  const sum = async (where: Prisma.BookingWhereInput, field: 'amount' | 'commissionAmount' | 'vendorAmount') =>
    (await prisma.booking.aggregate({ where, _sum: { [field]: true } }))._sum[field] ?? 0;
  const [held, completedGross, earned, disputed, pendingPayouts, paidPayouts, counts] = await Promise.all([
    sum({ status: 'PAID' }, 'amount'),
    sum({ status: 'COMPLETED' }, 'amount'),
    sum({ status: 'COMPLETED' }, 'commissionAmount'),
    sum({ status: 'DISPUTED' }, 'amount'),
    prisma.payout.aggregate({ where: { status: 'PENDING' }, _sum: { amount: true } }),
    prisma.payout.aggregate({ where: { status: 'PAID' }, _sum: { amount: true } }),
    prisma.booking.groupBy({ by: ['status'], _count: true }),
  ]);
  return {
    heldInEscrow: held, disputedAmount: disputed, completedVolume: completedGross, commissionEarned: earned,
    payoutsPending: pendingPayouts._sum.amount ?? 0, payoutsPaid: paidPayouts._sum.amount ?? 0,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
  };
}


// ------------------------------------------------------------------ one booking: detail, receipt and timeline

const TIMELINE: Record<string, string> = {
  'booking.offered': 'Offer sent', 'booking.created_from_bid': 'Bid accepted. Booking created', 'booking.accepted': 'Offer accepted',
  'booking.declined': 'Offer declined', 'booking.offer_withdrawn': 'Offer withdrawn', 'booking.paid': 'Payment received and held by Event Karwalo',
  'booking.completed': 'Work confirmed complete', 'booking.auto_completed': 'Completed automatically after the event',
  'booking.expired_unpaid': 'Cancelled: not paid in time', 'booking.disputed': 'A problem was reported',
  'booking.dispute_released': 'Dispute decided: money released to the vendor', 'booking.dispute_refunded': 'Dispute decided: customer refunded',
};

export async function getOne(userId: string, id: string) {
  const { b, role } = await mine(userId, id);
  const [events, payments, payout] = await Promise.all([
    prisma.auditLog.findMany({ where: { entity: 'Booking', entityId: id }, orderBy: { createdAt: 'asc' }, select: { action: true, createdAt: true, metadata: true } }),
    role === 'customer' ? prisma.payment.findMany({ where: { bookingId: id }, orderBy: { createdAt: 'asc' }, select: { amount: true, status: true, provider: true, createdAt: true } }) : Promise.resolve([]),
    role === 'vendor' ? prisma.payout.findUnique({ where: { bookingId: id }, select: { amount: true, status: true, reference: true, paidAt: true } }) : Promise.resolve(null),
  ]);
  const timeline = events.flatMap((e) => {
    if (e.action === 'booking.cancelled') {
      const by = (e.metadata as { by?: string } | null)?.by;
      return [{ at: e.createdAt, label: `Cancelled by the ${by === 'vendor' ? 'vendor' : 'customer'}` }];
    }
    return TIMELINE[e.action] ? [{ at: e.createdAt, label: TIMELINE[e.action]! }] : [];
  });
  const paid = payments.find((p) => p.status === 'SUCCEEDED' || p.status === 'REFUNDED');
  const issued = ['PAID', 'COMPLETED', 'DISPUTED'].includes(b.status) || (b.status === 'CANCELLED' && payments.some((p) => p.status === 'REFUNDED'));
  return {
    booking: bookingView(b, role),
    timeline,
    ...(role === 'customer' ? { payments } : { payout }),
    receipt: issued ? {
      number: `EK-${b.createdAt.getFullYear()}-${b.id.slice(-6).toUpperCase()}`,
      customer: b.customer.name, vendor: b.vendor.businessName, title: b.title, amount: b.amount, eventDate: b.eventDate,
      paidAt: paid?.createdAt ?? null, refunded: payments.some((p) => p.status === 'REFUNDED'),
      ...(role === 'vendor' ? { platformFee: b.commissionAmount, youReceive: b.vendorAmount } : {}),
    } : null,
  };
}
