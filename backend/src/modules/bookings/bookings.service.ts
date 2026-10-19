import type { Booking, BookingInstallment, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { inr, notify, notifyMany, platformAdminIds } from '../notifications/notifications.service';
import { addStrike, recentStrikes } from '../vendors/strikes';
import { commissionBpsFor, splitAmount } from './commission';
import { getProvider, paymentStatus, requireProvider } from './payments';
import { hasPayoutAccount } from '../vendors/payout-account.service';
import { assertKycApproved } from '../kyc/kyc.service';
import { getRules, refundPercentFor, type MarketplaceRules } from '../marketplace/marketplace-rules';
import { buildDetails, buildInstallments, defaultSchedule, type QuotationDetails } from '../requirements/quotation';
import {
  AUTO_COMPLETE_DAYS, OFFER_VALID_DAYS, PAY_WITHIN_HOURS, REVIEW_WINDOW_DAYS, VENDOR_STRIKE_LIMIT, VENDOR_STRIKE_WINDOW_DAYS,
  type offerSchema,
} from './bookings.schemas';

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** How long before a payment falls due the customer gets a reminder. */
const REMINDER_BEFORE_HOURS = 24;
/** A later payment can be this late before the booking is cancelled. */
const INSTALLMENT_GRACE_HOURS = 24;

type Role = 'customer' | 'vendor';
const PAID_STATES = ['SUCCEEDED', 'PARTIALLY_REFUNDED'] as const;

const INCLUDE = {
  vendor: { select: { id: true, ownerId: true, businessName: true, slug: true, logoUrl: true } },
  customer: { select: { id: true, name: true } },
  payout: { select: { status: true } },
  review: { select: { rating: true, comment: true, vendorReply: true, hidden: true } },
  installments: { orderBy: { seq: 'asc' } },
  payments: { select: { amount: true, refundedAmount: true, status: true } },
} satisfies Prisma.BookingInclude;
type Full = Prisma.BookingGetPayload<{ include: typeof INCLUDE }>;

/** What a customer has actually paid so far, after any refunds. */
export const netPaid = (payments: { amount: number; refundedAmount: number; status: string }[]) =>
  payments.filter((p) => (PAID_STATES as readonly string[]).includes(p.status)).reduce((n, p) => n + p.amount - p.refundedAmount, 0);

/** The vendor's share (after commission) of an amount the customer has paid. Everything paid gives exactly `vendorAmount`. */
export const vendorShare = (b: Pick<Booking, 'amount' | 'vendorAmount'>, paid: number) => (b.amount > 0 ? Math.round((b.vendorAmount * Math.min(paid, b.amount)) / b.amount) : 0);

const daysUntil = (when: Date, now = Date.now()) => Math.floor((when.getTime() - now) / DAY);

/** Each side sees what concerns them: the customer the price and what they would get back, the vendor the price, the platform's cut and what they will receive. */
export function bookingView(b: Full, role: Role, rules: MarketplaceRules) {
  const paid = netPaid(b.payments);
  const next = b.installments.find((i) => i.status === 'PENDING') ?? null;
  const committed = b.status === 'CONFIRMED' || b.status === 'PAID';
  const refundPercent = committed ? (role === 'vendor' ? 100 : refundPercentFor(rules, Math.max(0, daysUntil(b.eventDate)))) : null;
  return {
    id: b.id, title: b.title, description: b.description, amount: b.amount, eventDate: b.eventDate, status: b.status, expiresAt: b.expiresAt,
    cancelReason: b.cancelReason, cancelledBy: b.cancelledBy, disputeReason: b.disputeReason, disputedBy: b.disputedBy, completedAt: b.completedAt, createdAt: b.createdAt,
    fromRequest: b.requirementId !== null,
    details: b.details as QuotationDetails | null,
    paid, balance: Math.max(0, b.amount - paid),
    installments: b.installments.map((i) => ({ id: i.id, seq: i.seq, label: i.label, percent: i.percent, amount: i.amount, dueAt: i.dueAt, status: i.status, paidAt: i.paidAt })),
    nextPayment: next && (b.status === 'AWAITING_PAYMENT' || b.status === 'CONFIRMED') ? { id: next.id, seq: next.seq, label: next.label, amount: next.amount, dueAt: next.dueAt, overdue: next.dueAt ? next.dueAt.getTime() < Date.now() : false } : null,
    /** What a customer would get back if they cancelled right now. */
    cancelPreview: committed ? { percent: refundPercent, amount: Math.floor((paid * (refundPercent ?? 0)) / 100) } : null,
    review: b.review && !b.review.hidden ? { rating: b.review.rating, comment: b.review.comment, vendorReply: b.review.vendorReply } : null,
    canReview: role === 'customer' && b.status === 'COMPLETED' && !b.review && b.completedAt !== null && b.completedAt.getTime() > Date.now() - REVIEW_WINDOW_DAYS * DAY,
    vendor: { name: b.vendor.businessName, slug: b.vendor.slug, logoUrl: b.vendor.logoUrl },
    customer: { name: b.customer.name },
    role,
    ...(role === 'vendor' ? { commissionBps: b.commissionBps, commissionAmount: b.commissionAmount, vendorAmount: b.vendorAmount, payoutStatus: b.payout?.status ?? null, receivedSoFar: vendorShare(b, paid) } : {}),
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

const refetch = async (id: string, role: Role, extra: Record<string, unknown> = {}) => ({ booking: bookingView(await load(id), role, await getRules()), ...extra });

// ------------------------------------------------------------------ reading

export async function listFor(userId: string, as: Role) {
  await sweepBookings();
  const where: Prisma.BookingWhereInput = as === 'customer' ? { customerId: userId } : { vendor: { ownerId: userId } };
  const [rows, rules] = await Promise.all([prisma.booking.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100, include: INCLUDE }), getRules()]);
  return { bookings: rows.map((b) => bookingView(b, as, rules)), payments: await publicPaymentStatus() };
}

export async function publicPaymentStatus() {
  const s = await paymentStatus();
  return { open: s.open, test: s.test, provider: s.provider };
}

/** The bookings between one customer and one vendor, for the chat thread. */
export async function forPair(viewerId: string, vendorId: string, customerId: string, role: Role) {
  const [rows, rules] = await Promise.all([prisma.booking.findMany({ where: { vendorId, customerId }, orderBy: { createdAt: 'desc' }, take: 20, include: INCLUDE }), getRules()]);
  void viewerId;
  return rows.map((b) => bookingView(b, role, rules));
}

// ------------------------------------------------------------------ creating

/** Writes a booking's payment phases: the quotation's own schedule, or the platform default. Later phases that would already be due fold into the first. */
async function openInstallments(bookingId: string, amount: number, eventDate: Date, details: QuotationDetails | null, now = new Date()) {
  const rules = await getRules();
  const rows = buildInstallments(amount, details?.schedule ?? defaultSchedule(rules), eventDate, new Date(now.getTime() + PAY_WITHIN_HOURS * HOUR));
  await prisma.bookingInstallment.createMany({ data: rows.map((r) => ({ bookingId, ...r })) });
}

/** A vendor puts a price on a job inside a chat: a full quotation, or just a price. Nothing is owed until the customer accepts. */
export async function createOffer(userId: string, input: z.infer<typeof offerSchema>) {
  const convo = await prisma.conversation.findUnique({ where: { id: input.conversationId }, select: { id: true, customerId: true, vendor: { select: { id: true, ownerId: true, status: true, businessName: true } } } });
  if (!convo || convo.vendor.ownerId !== userId) throw HttpError.notFound();
  if (convo.vendor.status !== 'ACTIVE') throw HttpError.forbidden('Your profile must be live to send offers');
  await assertKycApproved(convo.vendor.id);
  if ((await prisma.booking.count({ where: { vendorId: convo.vendor.id, customerId: convo.customerId, status: 'OFFERED' } })) >= 3) {
    throw HttpError.badRequest('You already have 3 offers waiting for this customer');
  }
  let amount = input.amount ?? 0;
  let details: QuotationDetails | null = null;
  if (input.items) {
    try {
      const built = buildDetails({ items: input.items, discount: input.discount ?? 0, inclusions: input.inclusions ?? [], exclusions: input.exclusions ?? [], terms: input.terms, validUntil: input.validUntil, schedule: input.schedule }, await getRules());
      amount = built.amount; details = built.details;
    } catch (e) { throw HttpError.badRequest(e instanceof Error ? e.message : 'Check the quotation'); }
  }
  if (amount < 1) throw HttpError.badRequest('Enter the price');
  const split = splitAmount(amount, await commissionBpsFor(convo.vendor.id));
  const expires = new Date(Math.min(Date.now() + OFFER_VALID_DAYS * DAY, details?.validUntil ? new Date(details.validUntil).getTime() : Infinity));
  const b = await prisma.booking.create({
    data: {
      customerId: convo.customerId, vendorId: convo.vendor.id, title: input.title, description: input.description ?? null, amount, eventDate: input.eventDate,
      status: 'OFFERED', expiresAt: expires, details: details ? (details as unknown as Prisma.InputJsonValue) : undefined, ...split,
    },
  });
  await audit({ actorId: userId, action: 'booking.offered', entity: 'Booking', entityId: b.id, metadata: { amount, items: details?.items.length ?? 0 } });
  await notify(convo.customerId, { type: 'OFFER_RECEIVED', title: `${convo.vendor.businessName} sent you an offer`, body: `${input.title}: ${inr(amount)}`, url: '/bookings', email: true });
  return refetch(b.id, 'vendor');
}

/** Called when a poster accepts a bid: the job and price are already agreed, so it goes straight to "waiting for payment". */
export async function createFromBid(input: { customerId: string; vendorId: string; requirementId: string; title: string; amount: number; eventDate: Date; details?: QuotationDetails | null }) {
  const { details, ...rest } = input;
  const split = splitAmount(input.amount, await commissionBpsFor(input.vendorId));
  const b = await prisma.booking.create({
    data: { ...rest, status: 'AWAITING_PAYMENT', expiresAt: new Date(Date.now() + PAY_WITHIN_HOURS * HOUR), details: details ? (details as unknown as Prisma.InputJsonValue) : undefined, ...split },
    select: { id: true },
  });
  await openInstallments(b.id, input.amount, input.eventDate, details ?? null);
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
  await openInstallments(id, b.amount, b.eventDate, b.details as QuotationDetails | null);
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

// ------------------------------------------------------------------ money in

/** After an instalment is paid: the booking becomes confirmed (advance paid) or fully paid, and the vendor hears about it. */
async function afterInstallmentPaid(bookingId: string, inst: Pick<BookingInstallment, 'seq' | 'label' | 'amount'>, providerName: string, actorId: string | null) {
  const remaining = await prisma.bookingInstallment.findMany({ where: { bookingId, status: 'PENDING' }, orderBy: { seq: 'asc' }, select: { label: true, amount: true, dueAt: true } });
  await prisma.booking.updateMany({ where: { id: bookingId, status: { in: ['AWAITING_PAYMENT', 'CONFIRMED'] } }, data: { status: remaining.length === 0 ? 'PAID' : 'CONFIRMED', expiresAt: null } });
  const b = await prisma.booking.findUnique({ where: { id: bookingId }, select: { title: true, vendorAmount: true, amount: true, customer: { select: { name: true } }, vendor: { select: { ownerId: true } } } });
  await audit({ actorId: actorId ?? undefined, action: 'booking.paid', entity: 'Booking', entityId: bookingId, metadata: { seq: inst.seq, label: inst.label, amount: inst.amount, provider: providerName, fullyPaid: remaining.length === 0 } });
  if (!b) return;
  const next = remaining[0];
  if (remaining.length === 0) {
    await notify(b.vendor.ownerId, { type: 'BOOKING_PAID', title: `${b.customer.name} paid in full for ${b.title}`, body: `${inr(b.amount)} is held by Event Karwalo. You receive ${inr(b.vendorAmount)} once the work is done.`, url: '/vendor/bookings', email: true });
  } else if (inst.seq === 1) {
    await notify(b.vendor.ownerId, { type: 'BOOKING_CONFIRMED', title: `${b.title} is confirmed`, body: `${b.customer.name} paid ${inr(inst.amount)} (${inst.label}), held by Event Karwalo. Next: ${inr(next!.amount)}${next!.dueAt ? ` by ${next!.dueAt.toLocaleDateString('en-IN')}` : ''}.`, url: '/vendor/bookings', email: true });
  } else {
    await notify(b.vendor.ownerId, { type: 'INSTALLMENT_PAID', title: `Payment received for ${b.title}`, body: `${inr(inst.amount)} (${inst.label}). ${remaining.length} more to come.`, url: '/vendor/bookings' });
  }
}

/** The next payment due on a booking the customer can pay. */
async function nextDue(b: Full, installmentId?: string) {
  if (b.status !== 'AWAITING_PAYMENT' && b.status !== 'CONFIRMED') throw HttpError.conflict('This booking is not waiting for a payment');
  const next = b.installments.find((i) => i.status === 'PENDING');
  if (!next) throw HttpError.conflict('There is nothing left to pay');
  if (installmentId && installmentId !== next.id) throw HttpError.conflict('Payments are made in order. Please pay the next one first.');
  return next;
}

/**
 * Pay the next instalment. With a direct provider the money is taken at once. With a checkout provider this opens an order and the
 * browser finishes the payment in the gateway's window; it is confirmed by verifyCheckout and by the webhook.
 */
export async function pay(userId: string, id: string, installmentId?: string) {
  const { b, role } = await mine(userId, id);
  if (role !== 'customer') throw HttpError.forbidden();
  const next = await nextDue(b, installmentId);
  const provider = await requireProvider();

  if (provider.mode === 'checkout') {
    // Any earlier unpaid order for this instalment is dropped, so only the newest one can be paid.
    await prisma.payment.updateMany({ where: { installmentId: next.id, status: 'PENDING' }, data: { status: 'FAILED' } });
    const order = await provider.createOrder!({ bookingId: id, installmentId: next.id, amount: next.amount, receipt: `ek_${next.id}` });
    await prisma.payment.create({ data: { bookingId: id, installmentId: next.id, amount: next.amount, provider: provider.name, providerRef: order.orderId, gatewayOrderId: order.orderId, status: 'PENDING' } });
    return { checkout: { ...order, bookingId: id, installmentId: next.id, label: next.label, description: `${b.title} · ${next.label}`, test: provider.test }, booking: bookingView(await load(id), 'customer', await getRules()) };
  }

  // Claim it first so a double click cannot charge twice.
  const claimed = await prisma.bookingInstallment.updateMany({ where: { id: next.id, status: 'PENDING' }, data: { status: 'PAID', paidAt: new Date() } });
  if (claimed.count === 0) throw HttpError.conflict('This payment was just made');
  try {
    const charge = await provider.charge({ bookingId: id, installmentId: next.id, amount: next.amount });
    await prisma.payment.create({ data: { bookingId: id, installmentId: next.id, amount: next.amount, provider: provider.name, providerRef: charge.providerRef, status: 'SUCCEEDED' } });
  } catch (e) {
    await prisma.bookingInstallment.update({ where: { id: next.id }, data: { status: 'PENDING', paidAt: null } });
    throw e instanceof HttpError ? e : new HttpError(502, 'The payment did not go through. You have not been charged.', 'PAYMENT_FAILED');
  }
  await afterInstallmentPaid(id, next, provider.name, userId);
  return refetch(id, 'customer');
}

/**
 * Marks a checkout payment as paid. Safe to call twice (the browser and the webhook both do): the instalment is claimed atomically,
 * and if it was already paid by another payment, or the booking was cancelled in the meantime, the extra money is refunded at once.
 */
export async function confirmCheckoutPayment(orderId: string, gatewayPaymentId: string) {
  const payment = await prisma.payment.findFirst({ where: { gatewayOrderId: orderId }, orderBy: { createdAt: 'desc' }, include: { installment: true, booking: { select: { id: true, status: true, customerId: true } } } });
  if (!payment || !payment.installment) throw HttpError.notFound('Unknown payment');
  if (payment.status === 'SUCCEEDED' || payment.status === 'PARTIALLY_REFUNDED' || payment.status === 'REFUNDED') return { already: true, bookingId: payment.bookingId };
  const open = payment.booking.status === 'AWAITING_PAYMENT' || payment.booking.status === 'CONFIRMED';
  const claimed = open ? await prisma.bookingInstallment.updateMany({ where: { id: payment.installment.id, status: 'PENDING' }, data: { status: 'PAID', paidAt: new Date() } }) : { count: 0 };
  await prisma.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED', providerRef: gatewayPaymentId } });
  if (claimed.count === 0) {
    // Money arrived that nothing needs: give it straight back.
    await refundPayment(payment.id, payment.amount);
    await audit({ actorId: payment.booking.customerId, action: 'payment.duplicate_refunded', entity: 'Booking', entityId: payment.bookingId, metadata: { orderId, amount: payment.amount } });
    return { already: true, bookingId: payment.bookingId };
  }
  await afterInstallmentPaid(payment.bookingId, payment.installment, payment.provider, payment.booking.customerId);
  return { already: false, bookingId: payment.bookingId };
}

/** The browser reports that the customer paid: the signature proves it, then it is confirmed like any other payment. */
export async function verifyCheckout(userId: string, id: string, input: { orderId: string; paymentId: string; signature: string }) {
  const { role } = await mine(userId, id);
  if (role !== 'customer') throw HttpError.forbidden();
  const provider = getProvider();
  if (!provider?.verifyPayment || !provider.verifyPayment(input)) throw new HttpError(400, 'We could not confirm that payment. If money was taken, it will be matched shortly.', 'PAYMENT_NOT_VERIFIED');
  const own = await prisma.payment.findFirst({ where: { gatewayOrderId: input.orderId, bookingId: id }, select: { id: true } });
  if (!own) throw HttpError.notFound('Unknown payment');
  await confirmCheckoutPayment(input.orderId, input.paymentId);
  return refetch(id, 'customer');
}

/** A gateway webhook. It is trusted only after its signature is checked against the raw body. */
export async function handleGatewayWebhook(rawBody: string, signature: string) {
  const provider = getProvider();
  if (!provider?.verifyWebhook || !provider.verifyWebhook(rawBody, signature)) throw HttpError.unauthorized('Bad signature');
  const event = JSON.parse(rawBody) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string } } } };
  const p = event.payload?.payment?.entity;
  if (!p?.id || !p.order_id) return { ignored: true };
  if (event.event === 'payment.captured' || event.event === 'order.paid') return confirmCheckoutPayment(p.order_id, p.id).catch(() => ({ ignored: true }));
  if (event.event === 'payment.failed') { await prisma.payment.updateMany({ where: { gatewayOrderId: p.order_id, status: 'PENDING' }, data: { status: 'FAILED' } }); return { failed: true }; }
  return { ignored: true };
}

// ------------------------------------------------------------------ money back

/** Gives back up to `amount` of one payment (through the gateway when there is one) and records it. */
async function refundPayment(paymentId: string, amount: number) {
  const p = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!p) return 0;
  const give = Math.min(amount, p.amount - p.refundedAmount);
  if (give <= 0) return 0;
  const provider = getProvider();
  // A real gateway is asked to return the money; if none is configured the record is still marked so an admin can settle it by hand.
  if (provider && provider.name === p.provider) await provider.refund({ providerRef: p.providerRef, amount: give });
  const refundedAmount = p.refundedAmount + give;
  await prisma.payment.update({ where: { id: p.id }, data: { refundedAmount, status: refundedAmount >= p.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
  return give;
}

/** Gives back `percent` of what the customer has paid, newest payment first. Returns the rupees returned. */
async function refundPayments(bookingId: string, percent: number) {
  const payments = await prisma.payment.findMany({ where: { bookingId, status: { in: [...PAID_STATES] } }, orderBy: { createdAt: 'desc' } });
  let left = Math.floor((payments.reduce((n, p) => n + p.amount - p.refundedAmount, 0) * percent) / 100);
  let total = 0;
  for (const p of payments) {
    if (left <= 0) break;
    const given = await refundPayment(p.id, Math.min(left, p.amount - p.refundedAmount));
    left -= given; total += given;
  }
  return total;
}

/** Instalments nobody will pay any more are closed; when everything came back, the paid ones are marked refunded too. */
async function closeInstallments(bookingId: string, refundedAll: boolean) {
  await prisma.bookingInstallment.updateMany({ where: { bookingId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  if (refundedAll) await prisma.bookingInstallment.updateMany({ where: { bookingId, status: 'PAID' }, data: { status: 'REFUNDED' } });
}

/** If the vendor has not said where to send money, ask (at most once a week). */
async function remindPayoutDetails(vendorId: string) {
  if (await hasPayoutAccount(vendorId)) return;
  const owner = await prisma.vendorProfile.findUnique({ where: { id: vendorId }, select: { ownerId: true } });
  if (!owner) return;
  const recent = await prisma.notification.findFirst({ where: { userId: owner.ownerId, type: 'PAYOUT_DETAILS_NEEDED', createdAt: { gte: new Date(Date.now() - 7 * DAY) } }, select: { id: true } });
  if (!recent) await notify(owner.ownerId, { type: 'PAYOUT_DETAILS_NEEDED', title: 'Add your payout details to get paid', body: 'A job was completed but we do not know where to send the money yet.', url: '/vendor/earnings', email: true });
}

/** The money goes to the vendor (minus commission): record what the platform now owes them, for what was actually paid. */
async function releaseToVendor(b: Pick<Booking, 'id' | 'vendorId' | 'amount' | 'vendorAmount'>) {
  const paid = netPaid(await prisma.payment.findMany({ where: { bookingId: b.id }, select: { amount: true, refundedAmount: true, status: true } }));
  const owed = vendorShare(b, paid);
  await prisma.$transaction([
    prisma.booking.update({ where: { id: b.id }, data: { status: 'COMPLETED', completedAt: new Date() } }),
    ...(owed > 0 ? [prisma.payout.upsert({ where: { bookingId: b.id }, update: {}, create: { bookingId: b.id, vendorId: b.vendorId, amount: owed } })] : []),
  ]);
  await closeInstallments(b.id, false);
  if (owed > 0) await remindPayoutDetails(b.vendorId);
  return owed;
}

export async function complete(userId: string, id: string) {
  const { b, role } = await mine(userId, id);
  if (role !== 'customer') throw HttpError.forbidden('Only the customer confirms that the work was done');
  if (b.status === 'CONFIRMED') throw HttpError.conflict('Pay the remaining balance first. The work can be confirmed once everything is paid');
  if (b.status !== 'PAID') throw HttpError.conflict('Only a paid booking can be completed');
  if (b.eventDate > new Date()) throw HttpError.conflict('You can confirm once the event date has arrived');
  const owed = await releaseToVendor(b);
  await audit({ actorId: userId, action: 'booking.completed', entity: 'Booking', entityId: id });
  await notify(b.vendor.ownerId, { type: 'BOOKING_COMPLETED', title: `${b.title} is marked complete`, body: `${inr(owed)} will be paid out to you.`, url: '/vendor/bookings', email: true });
  return refetch(id, 'customer');
}

export async function cancel(userId: string, id: string, reason: string | null | undefined) {
  const { b, role } = await mine(userId, id);
  if (!['OFFERED', 'AWAITING_PAYMENT', 'CONFIRMED', 'PAID'].includes(b.status)) throw HttpError.conflict(`This booking is already ${b.status.toLowerCase().replace('_', ' ')}`);
  const wasPaid = b.status === 'CONFIRMED' || b.status === 'PAID';
  let percent = 100;
  if (wasPaid && role === 'customer') {
    if (b.eventDate.getTime() <= Date.now()) throw HttpError.conflict('The event day has arrived. Please open a dispute and the platform will help.');
    percent = refundPercentFor(await getRules(), daysUntil(b.eventDate));
  }
  const claimed = await prisma.booking.updateMany({ where: { id, status: b.status }, data: { status: 'CANCELLED', cancelledBy: role, cancelReason: reason ?? null, expiresAt: null } });
  if (claimed.count === 0) throw HttpError.conflict('This booking just changed. Please refresh.');
  const refunded = wasPaid ? await refundPayments(id, percent) : 0;
  await closeInstallments(id, wasPaid && percent === 100);
  if (wasPaid && role === 'vendor') await vendorCancelled(b.vendor.ownerId, b.vendorId, id);
  await audit({ actorId: userId, action: 'booking.cancelled', entity: 'Booking', entityId: id, metadata: { by: role, wasPaid, refundPercent: wasPaid ? percent : null, refunded } });
  const body = reason ? `Reason: ${reason}` : wasPaid && role === 'vendor' ? 'You have been refunded in full.' : wasPaid ? `The customer was refunded ${inr(refunded)}.` : null;
  await notify(role === 'customer' ? b.vendor.ownerId : b.customerId, { type: 'BOOKING_CANCELLED', title: `${b.title} was cancelled`, body, url: role === 'customer' ? '/vendor/bookings' : '/bookings', email: wasPaid });
  return refetch(id, role, { refund: wasPaid ? { percent, amount: refunded } : null });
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
  if (b.status !== 'PAID' && b.status !== 'CONFIRMED') throw HttpError.conflict('A dispute can be raised on a paid booking that is not completed yet');
  const claimed = await prisma.booking.updateMany({ where: { id, status: b.status }, data: { status: 'DISPUTED', disputeReason: reason, disputedBy: role } });
  if (claimed.count === 0) throw HttpError.conflict('This booking just changed. Please refresh.');
  await audit({ actorId: userId, action: 'booking.disputed', entity: 'Booking', entityId: id, metadata: { by: role } });
  await notify(role === 'customer' ? b.vendor.ownerId : b.customerId, { type: 'BOOKING_DISPUTED', title: `A problem was reported on ${b.title}`, body: 'The money stays held while the platform reviews it.', url: role === 'customer' ? '/vendor/bookings' : '/bookings', email: true });
  await notifyMany(await platformAdminIds(), { type: 'ADMIN_DISPUTE', title: `Dispute to decide: ${b.title}`, body: inr(netPaid(b.payments)) + ' is held.', email: true });
  return refetch(id, role);
}

// ------------------------------------------------------------------ housekeeping

/**
 * Offers lapse after a week. An unpaid first payment lapses after 48 hours, and a later payment a day after it falls due
 * (only counted while payments are open, so nobody is penalised for a switch the platform has not turned on); either costs the
 * customer a strike. A booking that is fully paid completes by itself a few days after the event unless someone disputes it.
 */
export async function sweepBookings(now = new Date()) {
  await prisma.booking.updateMany({ where: { status: 'OFFERED', expiresAt: { lt: now } }, data: { status: 'CANCELLED', cancelledBy: 'system', cancelReason: 'Offer expired' } });

  if ((await paymentStatus()).open) {
    // A day before a payment falls due, tell the customer once.
    const soonFirst = await prisma.booking.findMany({
      where: { status: 'AWAITING_PAYMENT', reminderSentAt: null, expiresAt: { gt: now, lt: new Date(now.getTime() + REMINDER_BEFORE_HOURS * HOUR) } },
      select: { id: true, customerId: true, title: true, amount: true, expiresAt: true, vendor: { select: { businessName: true } }, installments: { where: { seq: 1 }, select: { amount: true } } }, take: 200,
    });
    for (const b of soonFirst) {
      const claimed = await prisma.booking.updateMany({ where: { id: b.id, reminderSentAt: null, status: 'AWAITING_PAYMENT' }, data: { reminderSentAt: now } });
      if (claimed.count) {
        const hours = Math.max(1, Math.round((b.expiresAt!.getTime() - now.getTime()) / HOUR));
        await notify(b.customerId, { type: 'PAYMENT_REMINDER', title: `Pay for ${b.title} within ${hours} hour${hours === 1 ? '' : 's'}`, body: `${inr(b.installments[0]?.amount ?? b.amount)} to ${b.vendor.businessName}. Unpaid bookings are cancelled automatically.`, url: '/bookings', email: true });
      }
    }
    const soonLater = await prisma.bookingInstallment.findMany({
      where: { seq: { gt: 1 }, status: 'PENDING', reminderSentAt: null, dueAt: { gt: now, lt: new Date(now.getTime() + REMINDER_BEFORE_HOURS * HOUR) }, booking: { status: 'CONFIRMED' } },
      select: { id: true, label: true, amount: true, dueAt: true, booking: { select: { id: true, title: true, customerId: true } } }, take: 200,
    });
    for (const i of soonLater) {
      const claimed = await prisma.bookingInstallment.updateMany({ where: { id: i.id, reminderSentAt: null }, data: { reminderSentAt: now } });
      if (claimed.count) await notify(i.booking.customerId, { type: 'PAYMENT_REMINDER', title: `${i.label} for ${i.booking.title} is due tomorrow`, body: `${inr(i.amount)}. If it is not paid in time the booking is cancelled and you may not get everything back.`, url: `/bookings/${i.booking.id}`, email: true });
    }

    const unpaid = await prisma.booking.findMany({ where: { status: 'AWAITING_PAYMENT', expiresAt: { lt: now } }, select: { id: true, customerId: true, title: true, vendor: { select: { ownerId: true } } }, take: 200 });
    for (const u of unpaid) {
      const claimed = await prisma.booking.updateMany({ where: { id: u.id, status: 'AWAITING_PAYMENT' }, data: { status: 'CANCELLED', cancelledBy: 'system', cancelReason: 'Not paid in time', expiresAt: null } });
      if (claimed.count) {
        await closeInstallments(u.id, false);
        await addStrike(u.customerId, 'UNPAID_BOOKING', u.id);
        await audit({ actorId: u.customerId, action: 'booking.expired_unpaid', entity: 'Booking', entityId: u.id });
        await notify(u.customerId, { type: 'BOOKING_EXPIRED', title: `${u.title} was cancelled because it was not paid in time`, url: '/bookings' });
        await notify(u.vendor.ownerId, { type: 'BOOKING_EXPIRED', title: `${u.title} was cancelled: the customer did not pay in time`, url: '/vendor/bookings' });
      }
    }

    // A later payment that is a day late: the customer has walked away from the booking, so the refund policy applies as if they cancelled.
    const late = await prisma.bookingInstallment.findMany({
      where: { seq: { gt: 1 }, status: 'PENDING', dueAt: { lt: new Date(now.getTime() - INSTALLMENT_GRACE_HOURS * HOUR) }, booking: { status: 'CONFIRMED' } },
      select: { booking: { select: { id: true, customerId: true, title: true, eventDate: true, vendor: { select: { ownerId: true } } } } }, take: 200,
    });
    const rules = late.length ? await getRules() : null;
    for (const l of new Map(late.map((x) => [x.booking.id, x.booking])).values()) {
      const claimed = await prisma.booking.updateMany({ where: { id: l.id, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledBy: 'system', cancelReason: 'A payment was not made in time', expiresAt: null } });
      if (!claimed.count) continue;
      const percent = refundPercentFor(rules!, Math.max(0, daysUntil(l.eventDate, now.getTime())));
      const refunded = await refundPayments(l.id, percent);
      await closeInstallments(l.id, percent === 100);
      await addStrike(l.customerId, 'UNPAID_BOOKING', l.id);
      await audit({ actorId: l.customerId, action: 'booking.installment_overdue', entity: 'Booking', entityId: l.id, metadata: { refundPercent: percent, refunded } });
      await notify(l.customerId, { type: 'BOOKING_EXPIRED', title: `${l.title} was cancelled: a payment was not made in time`, body: refunded ? `${inr(refunded)} was returned to you.` : 'Under the cancellation policy nothing was returned.', url: '/bookings', email: true });
      await notify(l.vendor.ownerId, { type: 'BOOKING_EXPIRED', title: `${l.title} was cancelled: the customer missed a payment`, url: '/vendor/bookings' });
    }
  }

  const due = await prisma.booking.findMany({ where: { status: 'PAID', eventDate: { lt: new Date(now.getTime() - AUTO_COMPLETE_DAYS * DAY) } }, select: { id: true, vendorId: true, amount: true, vendorAmount: true, title: true, customerId: true, vendor: { select: { ownerId: true } } }, take: 200 });
  for (const d of due) {
    const claimed = await prisma.booking.updateMany({ where: { id: d.id, status: 'PAID' }, data: { status: 'COMPLETED', completedAt: now } });
    if (claimed.count) {
      const paid = netPaid(await prisma.payment.findMany({ where: { bookingId: d.id }, select: { amount: true, refundedAmount: true, status: true } }));
      const owed = vendorShare(d, paid);
      if (owed > 0) await prisma.payout.upsert({ where: { bookingId: d.id }, update: {}, create: { bookingId: d.id, vendorId: d.vendorId, amount: owed } });
      await remindPayoutDetails(d.vendorId);
      await audit({ action: 'booking.auto_completed', entity: 'Booking', entityId: d.id });
      await notify(d.vendor.ownerId, { type: 'BOOKING_COMPLETED', title: `${d.title} was completed automatically`, body: `${inr(owed)} will be paid out to you.`, url: '/vendor/bookings', email: true });
      await notify(d.customerId, { type: 'BOOKING_COMPLETED', title: `${d.title} was completed`, body: 'You can now leave a review.', url: '/bookings' });
    }
  }
}

// ------------------------------------------------------------------ platform admin

export async function adminList(status?: string) {
  const rows = await prisma.booking.findMany({
    where: status ? { status: status as never } : {}, orderBy: { createdAt: 'desc' }, take: 200,
    include: INCLUDE,
  });
  return {
    bookings: rows.map((b) => ({
      id: b.id, title: b.title, amount: b.amount, commissionAmount: b.commissionAmount, commissionBps: b.commissionBps, vendorAmount: b.vendorAmount, status: b.status, eventDate: b.eventDate,
      createdAt: b.createdAt, vendor: b.vendor.businessName, customer: b.customer.name, disputeReason: b.disputeReason, disputedBy: b.disputedBy, cancelReason: b.cancelReason, payoutStatus: b.payout?.status ?? null,
      paid: netPaid(b.payments), payments: b.payments.map((p) => ({ status: p.status, amount: p.amount })),
      installments: b.installments.map((i) => ({ seq: i.seq, label: i.label, amount: i.amount, status: i.status, dueAt: i.dueAt })),
    })),
  };
}

export async function adminResolve(adminId: string, id: string, action: 'RELEASE' | 'REFUND', note: string | null | undefined) {
  const b = await load(id);
  if (b.status !== 'DISPUTED') throw HttpError.conflict('Only a disputed booking can be resolved');
  // The status is claimed first (back to a held state) so two admins cannot both decide.
  const claimed = await prisma.booking.updateMany({ where: { id, status: 'DISPUTED' }, data: { status: 'PAID' } });
  if (claimed.count === 0) throw HttpError.conflict('This booking just changed');
  if (action === 'RELEASE') {
    await releaseToVendor(b);
  } else {
    await prisma.booking.update({ where: { id }, data: { status: 'CANCELLED', cancelledBy: 'admin', cancelReason: note ?? 'Refunded after a dispute', expiresAt: null } });
    await refundPayments(id, 100);
    await closeInstallments(id, true);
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

/** The platform's numbers: what has been paid in and is held, what has been earned and what is owed to vendors. */
export async function adminFinance() {
  const heldFor = async (statuses: ('CONFIRMED' | 'PAID' | 'DISPUTED')[]) => {
    const a = await prisma.payment.aggregate({ where: { status: { in: [...PAID_STATES] }, booking: { status: { in: statuses } } }, _sum: { amount: true, refundedAmount: true } });
    return (a._sum.amount ?? 0) - (a._sum.refundedAmount ?? 0);
  };
  const sum = async (where: Prisma.BookingWhereInput, field: 'amount' | 'commissionAmount') =>
    (await prisma.booking.aggregate({ where, _sum: { [field]: true } }))._sum[field] ?? 0;
  const [held, disputed, completedGross, earned, pendingPayouts, paidPayouts, counts] = await Promise.all([
    heldFor(['CONFIRMED', 'PAID']),
    heldFor(['DISPUTED']),
    sum({ status: 'COMPLETED' }, 'amount'),
    sum({ status: 'COMPLETED' }, 'commissionAmount'),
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
  'booking.offered': 'Offer sent', 'booking.created_from_bid': 'Quote accepted. Booking created', 'booking.accepted': 'Offer accepted',
  'booking.declined': 'Offer declined', 'booking.offer_withdrawn': 'Offer withdrawn',
  'booking.completed': 'Work confirmed complete', 'booking.auto_completed': 'Completed automatically after the event',
  'booking.expired_unpaid': 'Cancelled: not paid in time', 'booking.installment_overdue': 'Cancelled: a payment was not made in time', 'booking.disputed': 'A problem was reported',
  'booking.dispute_released': 'Dispute decided: money released to the vendor', 'booking.dispute_refunded': 'Dispute decided: customer refunded',
};

export async function getOne(userId: string, id: string) {
  const { b, role } = await mine(userId, id);
  const [events, payments, payout] = await Promise.all([
    prisma.auditLog.findMany({ where: { entity: 'Booking', entityId: id }, orderBy: { createdAt: 'asc' }, select: { action: true, createdAt: true, metadata: true } }),
    role === 'customer' ? prisma.payment.findMany({ where: { bookingId: id, status: { not: 'PENDING' } }, orderBy: { createdAt: 'asc' }, select: { amount: true, refundedAmount: true, status: true, provider: true, createdAt: true, installment: { select: { label: true, seq: true } } } }) : Promise.resolve([]),
    role === 'vendor' ? prisma.payout.findUnique({ where: { bookingId: id }, select: { amount: true, status: true, reference: true, paidAt: true } }) : Promise.resolve(null),
  ]);
  const timeline = events.flatMap((e) => {
    const m = (e.metadata ?? {}) as { by?: string; label?: string; amount?: number; seq?: number; refundPercent?: number | null };
    if (e.action === 'booking.paid') return [{ at: e.createdAt, label: `${m.label ?? 'Payment'} received${m.amount ? ` (${inr(m.amount)})` : ''}, held by Event Karwalo` }];
    if (e.action === 'booking.cancelled') return [{ at: e.createdAt, label: `Cancelled by the ${m.by === 'vendor' ? 'vendor' : 'customer'}${m.refundPercent != null ? `, ${m.refundPercent}% refunded` : ''}` }];
    return TIMELINE[e.action] ? [{ at: e.createdAt, label: TIMELINE[e.action]! }] : [];
  });
  const paidRow = b.payments.length > 0;
  const issued = paidRow || ['COMPLETED', 'DISPUTED'].includes(b.status);
  const paidAt = payments.find((p) => p.status !== 'FAILED')?.createdAt ?? null;
  return {
    booking: bookingView(b, role, await getRules()),
    timeline,
    ...(role === 'customer' ? { payments } : { payout }),
    receipt: issued ? {
      number: `EK-${b.createdAt.getFullYear()}-${b.id.slice(-6).toUpperCase()}`,
      customer: b.customer.name, vendor: b.vendor.businessName, title: b.title, amount: b.amount, eventDate: b.eventDate,
      paid: netPaid(b.payments), paidAt, refunded: b.payments.some((p) => p.refundedAmount > 0),
      ...(role === 'vendor' ? { platformFee: b.commissionAmount, youReceive: b.vendorAmount } : {}),
    } : null,
  };
}
