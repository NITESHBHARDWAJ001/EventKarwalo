import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { notify } from '../notifications/notifications.service';
import { CONTACT_MESSAGE, findContactDetails } from '../vendors/contact-guard';
import { requireMarketplace } from '../vendors/vendors.service';
import { REVIEW_WINDOW_DAYS } from '../bookings/bookings.schemas';

const DAY = 86_400_000;
const PAGE_SIZE = 10;

const text = (max: number) => z.string().trim().max(max).refine((v) => !findContactDetails(v), CONTACT_MESSAGE);
export const createReviewSchema = z.object({
  bookingId: z.string().max(40),
  rating: z.number().int().min(1, 'Choose a rating from 1 to 5').max(5, 'Choose a rating from 1 to 5'),
  comment: text(1500).nullable().optional(),
});
export const replySchema = z.object({ reply: text(800).refine((v) => v.length >= 2, 'Write a reply') });
export const hideSchema = z.object({ hidden: z.boolean(), reason: z.string().trim().max(300).nullable().optional() });

/** "Aarav Singh" -> "Aarav S.". Reviews show a first name and an initial, never an email. */
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const shortName = (name: string) => { const [first = 'Customer', ...rest] = name.trim().split(/\s+/); return rest.length ? `${cap(first)} ${rest[rest.length - 1]!.charAt(0).toUpperCase()}.` : cap(first); };

/** The vendor's average and count over their visible reviews, kept on the profile so lists can sort and show it cheaply. */
export async function refreshRating(vendorId: string) {
  const agg = await prisma.review.aggregate({ where: { vendorId, hidden: false }, _avg: { rating: true }, _count: true });
  await prisma.vendorProfile.update({ where: { id: vendorId }, data: { ratingAvg: agg._count ? Math.round((agg._avg.rating ?? 0) * 10) / 10 : null, ratingCount: agg._count } });
}

export async function createReview(userId: string, input: z.infer<typeof createReviewSchema>) {
  await requireMarketplace();
  const b = await prisma.booking.findUnique({ where: { id: input.bookingId }, select: { id: true, title: true, customerId: true, vendorId: true, status: true, completedAt: true, vendor: { select: { ownerId: true } }, review: { select: { id: true } } } });
  if (!b || b.customerId !== userId) throw HttpError.notFound();
  if (b.status !== 'COMPLETED' || !b.completedAt) throw HttpError.conflict('You can review a booking once the work is completed');
  if (b.review) throw HttpError.conflict('You already reviewed this booking');
  if (b.completedAt.getTime() < Date.now() - REVIEW_WINDOW_DAYS * DAY) throw HttpError.conflict(`Reviews can be left within ${REVIEW_WINDOW_DAYS} days of completion`);
  const review = await prisma.review.create({ data: { bookingId: b.id, vendorId: b.vendorId, customerId: userId, rating: input.rating, comment: input.comment || null }, select: { id: true, rating: true, comment: true } });
  await refreshRating(b.vendorId);
  await audit({ actorId: userId, action: 'review.created', entity: 'Review', entityId: review.id, metadata: { rating: input.rating } });
  await notify(b.vendor.ownerId, { type: 'NEW_REVIEW', title: `New ${input.rating}-star review`, body: `For ${b.title}.`, url: '/vendor/reviews', email: true });
  return { review };
}

/** The vendor answers a review once, in public. */
export async function reply(userId: string, reviewId: string, input: z.infer<typeof replySchema>) {
  await requireMarketplace();
  const r = await prisma.review.findUnique({ where: { id: reviewId }, select: { id: true, customerId: true, vendorReply: true, hidden: true, vendor: { select: { ownerId: true, businessName: true } } } });
  if (!r || r.vendor.ownerId !== userId) throw HttpError.notFound();
  if (r.vendorReply) throw HttpError.conflict('You have already replied to this review');
  if (r.hidden) throw HttpError.conflict('This review is hidden');
  const updated = await prisma.review.update({ where: { id: reviewId }, data: { vendorReply: input.reply, vendorRepliedAt: new Date() }, select: { id: true, vendorReply: true } });
  await audit({ actorId: userId, action: 'review.replied', entity: 'Review', entityId: reviewId });
  await notify(r.customerId, { type: 'REVIEW_REPLY', title: `${r.vendor.businessName} replied to your review`, url: '/bookings' });
  return { review: updated };
}

/** Reviews of this vendor, newest first, plus how the ratings are spread. */
export async function listPublic(slug: string, page: number) {
  await requireMarketplace();
  const v = await prisma.vendorProfile.findFirst({ where: { slug, status: 'ACTIVE' }, select: { id: true, ratingAvg: true, ratingCount: true } });
  if (!v) throw HttpError.notFound('Vendor not found');
  const where = { vendorId: v.id, hidden: false };
  const [rows, spread] = await Promise.all([
    prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: { id: true, rating: true, comment: true, vendorReply: true, vendorRepliedAt: true, createdAt: true, customer: { select: { name: true } } } }),
    prisma.review.groupBy({ by: ['rating'], where, _count: true }),
  ]);
  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const s of spread) distribution[s.rating] = s._count;
  return {
    summary: { average: v.ratingAvg, count: v.ratingCount, distribution },
    page, pageSize: PAGE_SIZE,
    reviews: rows.map(({ customer, ...r }) => ({ ...r, reviewer: shortName(customer.name) })),
  };
}

/** What the signed-in vendor has received (visible ones), so they can answer them. */
export async function listReceived(userId: string) {
  await requireMarketplace();
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true, ratingAvg: true, ratingCount: true } });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  const rows = await prisma.review.findMany({
    where: { vendorId: v.id, hidden: false }, orderBy: { createdAt: 'desc' }, take: 100,
    select: { id: true, rating: true, comment: true, vendorReply: true, vendorRepliedAt: true, createdAt: true, customer: { select: { name: true } }, booking: { select: { title: true } } },
  });
  return { average: v.ratingAvg, count: v.ratingCount, reviews: rows.map(({ customer, booking, ...r }) => ({ ...r, reviewer: shortName(customer.name), job: booking.title })) };
}

// ------------------------------------------------------------------ platform admin

export async function adminList(hidden?: boolean) {
  const rows = await prisma.review.findMany({
    where: hidden === undefined ? {} : { hidden }, orderBy: { createdAt: 'desc' }, take: 200,
    select: { id: true, rating: true, comment: true, vendorReply: true, hidden: true, hiddenReason: true, createdAt: true, vendor: { select: { businessName: true } }, customer: { select: { name: true } }, booking: { select: { title: true } } },
  });
  return { reviews: rows.map(({ vendor, customer, booking, ...r }) => ({ ...r, vendor: vendor.businessName, customer: customer.name, job: booking.title })) };
}

export async function adminSetHidden(adminId: string, id: string, input: z.infer<typeof hideSchema>) {
  const r = await prisma.review.findUnique({ where: { id }, select: { vendorId: true } });
  if (!r) throw HttpError.notFound();
  if (input.hidden && !input.reason) throw HttpError.badRequest('Say why it is being hidden');
  await prisma.review.update({ where: { id }, data: { hidden: input.hidden, hiddenReason: input.hidden ? input.reason ?? null : null } });
  await refreshRating(r.vendorId);
  await audit({ actorId: adminId, action: input.hidden ? 'review.hidden' : 'review.restored', entity: 'Review', entityId: id, metadata: { reason: input.reason ?? null } });
}
