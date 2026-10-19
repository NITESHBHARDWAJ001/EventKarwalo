import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { inr, notify, notifyMany } from '../notifications/notifications.service';
import { createFromBid } from '../bookings/bookings.service';
import { addStrike, recentStrikes } from '../vendors/strikes';
import { istDay } from '../vendors/availability.service';
import {
  GRACE_DAYS, MAX_BIDDING_DAYS, MAX_OPEN_REQUESTS, MAX_REVISIONS, POSTING_PAUSE_DAYS, STRIKE_LIMIT, STRIKE_WINDOW_DAYS,
  type acceptSchema, type bidSchema, type createRequirementSchema, type updateRequirementSchema,
} from './requirements.schemas';

const DAY = 86_400_000;
const IST_MS = 5.5 * 3_600_000;

// ------------------------------------------------------------------ housekeeping

/**
 * Requests nobody acted on are closed: bidding ended GRACE_DAYS ago and the poster never picked a bid.
 * If vendors had bid, the poster gets a strike (they asked for quotes and wasted the vendors' time).
 * Safe to call often; also run on a timer from main.ts.
 */
export async function sweepRequirements(now = new Date()) {
  const stale = await prisma.serviceRequirement.findMany({
    where: { status: 'OPEN', biddingEndsAt: { lt: new Date(now.getTime() - GRACE_DAYS * DAY) } },
    select: { id: true, posterId: true, _count: { select: { bids: { where: { status: 'ACTIVE' } } } } },
    take: 200,
  });
  for (const r of stale) {
    const ignored = r._count.bids > 0;
    const bidders = await bidderOwners(r.id);
    await prisma.$transaction([
      prisma.serviceRequirement.update({ where: { id: r.id }, data: { status: 'EXPIRED' } }),
      prisma.bid.updateMany({ where: { requirementId: r.id, status: 'ACTIVE' }, data: { status: 'REJECTED' } }),
    ]);
    if (ignored) await addStrike(r.posterId, 'IGNORED_BIDS', r.id);
    await notify(r.posterId, { type: 'REQUEST_EXPIRED', title: 'A request expired', body: ignored ? 'Vendors had bid, but no bid was chosen in time. Requests that are repeatedly ignored can pause new requests.' : 'Nobody was chosen in time.', url: `/requests/${r.id}` });
    await notifyMany(bidders, { type: 'REQUEST_ENDED', title: 'A request you bid on has ended without a choice', url: `/vendor/leads/${r.id}` });
    await audit({ actorId: r.posterId, action: 'requirement.expired', entity: 'ServiceRequirement', entityId: r.id, metadata: { ignoredBids: r._count.bids } });
  }

  // Bidding has closed and the poster has not chosen yet: remind them once, with the deadline that matters.
  const closed = await prisma.serviceRequirement.findMany({
    where: { status: 'OPEN', closedNotifiedAt: null, biddingEndsAt: { lt: now }, bids: { some: { status: 'ACTIVE' } } },
    select: { id: true, posterId: true, title: true, _count: { select: { bids: { where: { status: 'ACTIVE' } } } } }, take: 200,
  });
  for (const c of closed) {
    const claimed = await prisma.serviceRequirement.updateMany({ where: { id: c.id, closedNotifiedAt: null }, data: { closedNotifiedAt: now } });
    if (claimed.count) await notify(c.posterId, { type: 'BIDDING_CLOSED', title: `Bidding closed: ${c.title}`, body: `${c._count.bids} bid${c._count.bids === 1 ? '' : 's'} received. Please choose one within ${GRACE_DAYS} days or the request expires.`, url: `/requests/${c.id}`, email: true });
  }
  return stale.length;
}

/** The owners of vendors with an active bid on a request. */
async function bidderOwners(requirementId: string) {
  const bids = await prisma.bid.findMany({ where: { requirementId, status: 'ACTIVE' }, select: { vendor: { select: { ownerId: true } } } });
  return bids.map((b) => b.vendor.ownerId);
}

/** Tell the vendors who offer this service in this area that a new request is waiting. */
/** The vendors who would be shown a request for this service, place and day. */
export function matchingVendors(categoryId: string, pinCode: string, eventDate: Date | undefined, excludeOwnerId?: string): Prisma.VendorProfileWhereInput {
  return {
    status: 'ACTIVE', ...(excludeOwnerId ? { ownerId: { not: excludeOwnerId } } : {}), categories: { some: { categoryId } },
    OR: [{ areas: { some: { pinCode: { in: [pinCode, pinCode.slice(0, 3)] } } } }, { basePinCode: pinCode }],
    // Free that day: not blocked by the vendor, and no paid job already on it.
    ...(eventDate ? { unavailable: { none: { date: istDay(eventDate) } }, bookings: { none: { status: 'PAID' as const, eventDate: { gte: new Date(istDay(eventDate).getTime() - IST_MS), lt: new Date(istDay(eventDate).getTime() + DAY - IST_MS) } } } } : {}),
  };
}

async function notifyMatchingVendors(posterId: string, requirementId: string, r: { categoryId: string; pinCode: string; title: string; city?: string | null; eventDate: Date }) {
  const vendors = await prisma.vendorProfile.findMany({ where: matchingVendors(r.categoryId, r.pinCode, r.eventDate, posterId), select: { ownerId: true }, take: 100 });
  await notifyMany(vendors.map((v) => v.ownerId), { type: 'NEW_LEAD', title: `New request near you: ${r.title}`, body: r.city ? `In ${r.city} (${r.pinCode}).` : `Pin code ${r.pinCode}.`, url: `/vendor/leads/${requirementId}`, email: true });
}

async function postingPausedUntil(userId: string): Promise<Date | null> {
  // Posting is paused for asking for quotes and not following through (unanswered bids, unpaid bookings), not for vendor-side strikes.
  const strikes = await recentStrikes(userId, ['IGNORED_BIDS', 'UNPAID_BOOKING'], STRIKE_WINDOW_DAYS);
  if (strikes.length < STRIKE_LIMIT) return null;
  const until = new Date(strikes[0]!.createdAt.getTime() + POSTING_PAUSE_DAYS * DAY);
  return until > new Date() ? until : null;
}

// ------------------------------------------------------------------ poster side

export async function createRequirement(userId: string, input: z.infer<typeof createRequirementSchema>) {
  await sweepRequirements();
  const until = await postingPausedUntil(userId);
  if (until) throw new HttpError(403, `New requests are paused until ${until.toLocaleDateString('en-IN')} because earlier requests got bids that were never answered.`, 'POSTING_PAUSED');
  if ((await prisma.serviceRequirement.count({ where: { posterId: userId, status: 'OPEN' } })) >= MAX_OPEN_REQUESTS) {
    throw HttpError.badRequest(`You can have ${MAX_OPEN_REQUESTS} open requests at a time. Close or finish one first.`);
  }
  if (!(await prisma.serviceCategory.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } }))) throw HttpError.badRequest('Pick a service from the list');
  const r = await prisma.serviceRequirement.create({
    data: { ...input, posterId: userId, details: input.details ?? null, city: input.city ?? null, guestCount: input.guestCount ?? null, budgetMin: input.budgetMin ?? null, budgetMax: input.budgetMax ?? null },
    select: { id: true },
  });
  await audit({ actorId: userId, action: 'requirement.created', entity: 'ServiceRequirement', entityId: r.id });
  await notifyMatchingVendors(userId, r.id, input);
  return r;
}

const POSTER_LIST = {
  id: true, title: true, status: true, eventDate: true, pinCode: true, city: true, budgetMin: true, budgetMax: true, biddingEndsAt: true, createdAt: true,
  category: { select: { name: true, slug: true } },
  bids: { where: { status: { in: ['ACTIVE', 'ACCEPTED'] } }, select: { amount: true } },
} satisfies Prisma.ServiceRequirementSelect;

export async function listMine(userId: string) {
  await sweepRequirements();
  const rows = await prisma.serviceRequirement.findMany({ where: { posterId: userId }, orderBy: { createdAt: 'desc' }, take: 100, select: POSTER_LIST });
  return {
    requirements: rows.map(({ bids, ...r }) => ({ ...r, bidCount: bids.length, lowestBid: bids.length ? Math.min(...bids.map((b) => b.amount)) : null })),
  };
}

export async function getMine(userId: string, id: string) {
  await sweepRequirements();
  const r = await prisma.serviceRequirement.findFirst({
    where: { id, posterId: userId },
    include: {
      category: { select: { name: true, slug: true } },
      bids: {
        where: { status: { not: 'WITHDRAWN' } }, orderBy: [{ amount: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true, amount: true, note: true, status: true, updatedAt: true, _count: { select: { revisions: true } },
          vendor: { select: { businessName: true, slug: true, logoUrl: true, verified: true, city: true, ratingAvg: true, ratingCount: true } },
        },
      },
    },
  });
  if (!r) throw HttpError.notFound();
  const { posterId: _p, bids, ...rest } = r;
  const matchedVendors = await prisma.vendorProfile.count({ where: matchingVendors(r.categoryId, r.pinCode, r.eventDate, userId) });
  return { requirement: { ...rest, matchedVendors, bids: bids.map(({ _count, ...b }) => ({ ...b, revisions: Math.max(0, _count.revisions - 1) })) } };
}

export async function accept(userId: string, id: string, input: z.infer<typeof acceptSchema>) {
  const r = await prisma.serviceRequirement.findFirst({ where: { id, posterId: userId }, select: { id: true, title: true, status: true, eventDate: true } });
  if (!r) throw HttpError.notFound();
  if (r.status !== 'OPEN') throw HttpError.conflict(`This request is already ${r.status.toLowerCase()}`);
  const bid = await prisma.bid.findFirst({ where: { id: input.bidId, requirementId: id, status: 'ACTIVE' }, select: { id: true, amount: true, vendor: { select: { id: true, ownerId: true, status: true } } } });
  if (!bid) throw HttpError.notFound('That bid is not available');
  if (bid.vendor.status !== 'ACTIVE') throw HttpError.conflict('This vendor is not available any more');

  const others = (await bidderOwners(id)).filter((o) => o !== bid.vendor.ownerId);
  await prisma.$transaction([
    prisma.bid.update({ where: { id: bid.id }, data: { status: 'ACCEPTED' } }),
    prisma.bid.updateMany({ where: { requirementId: id, status: 'ACTIVE', id: { not: bid.id } }, data: { status: 'REJECTED' } }),
    prisma.serviceRequirement.update({ where: { id }, data: { status: 'AWARDED' } }),
  ]);
  // The price and job are agreed: open a booking that waits for payment on the platform.
  const booking = await createFromBid({ customerId: userId, vendorId: bid.vendor.id, requirementId: id, title: r.title, amount: bid.amount, eventDate: r.eventDate });
  // Hand over to chat: the next step (details, booking) happens in a thread on the platform.
  const convo = await prisma.conversation.upsert({
    where: { vendorId_customerId: { vendorId: bid.vendor.id, customerId: userId } }, update: {}, create: { vendorId: bid.vendor.id, customerId: userId },
  });
  await prisma.$transaction([
    prisma.message.create({ data: { conversationId: convo.id, senderId: userId, body: `I accepted your bid of ₹${bid.amount.toLocaleString('en-IN')} for "${r.title}". Please pay on Event Karwalo to confirm the booking, and we can finalise the details here.` } }),
    prisma.conversation.update({ where: { id: convo.id }, data: { lastMessageAt: new Date(), customerReadAt: new Date() } }),
  ]);
  await notify(bid.vendor.ownerId, { type: 'BID_ACCEPTED', title: `Your bid was accepted: ${r.title}`, body: `${inr(bid.amount)}. The customer has been asked to pay on Event Karwalo.`, url: '/vendor/bookings', email: true });
  await notifyMany(others, { type: 'BID_NOT_CHOSEN', title: `Another vendor was chosen: ${r.title}`, url: `/vendor/leads/${id}` });
  await audit({ actorId: userId, action: 'requirement.awarded', entity: 'ServiceRequirement', entityId: id, metadata: { bidId: bid.id, amount: bid.amount } });
  return { conversationId: convo.id, bookingId: booking.id };
}

export async function close(userId: string, id: string) {
  const r = await prisma.serviceRequirement.findFirst({ where: { id, posterId: userId }, select: { status: true, title: true } });
  if (!r) throw HttpError.notFound();
  if (r.status !== 'OPEN') throw HttpError.conflict(`This request is already ${r.status.toLowerCase()}`);
  const bidders = await bidderOwners(id);
  await prisma.$transaction([
    prisma.serviceRequirement.update({ where: { id }, data: { status: 'CLOSED' } }),
    prisma.bid.updateMany({ where: { requirementId: id, status: 'ACTIVE' }, data: { status: 'REJECTED' } }),
  ]);
  await notifyMany(bidders, { type: 'REQUEST_CLOSED', title: `The customer closed a request you bid on: ${r.title}`, url: `/vendor/leads/${id}` });
  await audit({ actorId: userId, action: 'requirement.closed', entity: 'ServiceRequirement', entityId: id });
}

// ------------------------------------------------------------------ vendor side

async function myVendor(userId: string) {
  const v = await prisma.vendorProfile.findUnique({
    where: { ownerId: userId },
    select: { id: true, status: true, businessName: true, basePinCode: true, categories: { select: { categoryId: true } }, areas: { select: { pinCode: true } }, unavailable: { where: { date: { gte: istDay(new Date()) } }, select: { date: true } }, bookings: { where: { status: 'PAID', eventDate: { gte: new Date() } }, select: { eventDate: true } } },
  });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  return v;
}

type Vendor = Awaited<ReturnType<typeof myVendor>>;

/** A requirement is a lead for a vendor when it is for one of their services and in an area they serve. */
function leadWhere(v: Vendor): Prisma.ServiceRequirementWhereInput {
  const exact = [...v.areas.map((a) => a.pinCode).filter((a) => a.length === 6), ...(v.basePinCode ? [v.basePinCode] : [])];
  const prefixes = v.areas.map((a) => a.pinCode).filter((a) => a.length === 3);
  // A vendor who blocked the day of an event is not shown that request (the event date is noon in India, so a day is a 24-hour window).
  // Days with a paid job count the same as days the vendor blocked.
  const days = new Set([...v.unavailable.map((u) => u.date.getTime()), ...v.bookings.map((b) => istDay(b.eventDate).getTime())]);
  const blocked = [...days].map((t) => ({ eventDate: { gte: new Date(t - IST_MS), lt: new Date(t + DAY - IST_MS) } }));
  return {
    categoryId: { in: v.categories.map((c) => c.categoryId) },
    OR: [{ pinCode: { in: exact } }, ...prefixes.map((p) => ({ pinCode: { startsWith: p } }))],
    ...(blocked.length ? { NOT: { OR: blocked } } : {}),
  };
}

/** What a vendor learns about the competition: how many bids, and the price range. Never who. */
async function competition(requirementIds: string[]) {
  const rows = await prisma.bid.groupBy({ by: ['requirementId'], where: { requirementId: { in: requirementIds }, status: 'ACTIVE' }, _count: true, _min: { amount: true }, _max: { amount: true } });
  return new Map(rows.map((r) => [r.requirementId, { count: r._count, min: r._min.amount, max: r._max.amount }]));
}

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const posterName = (name: string) => { const [first = 'Someone', ...rest] = name.trim().split(/\s+/); return rest.length ? `${cap(first)} ${rest[rest.length - 1]!.charAt(0).toUpperCase()}.` : cap(first); };

const LEAD = {
  id: true, title: true, details: true, eventDate: true, pinCode: true, city: true, guestCount: true, budgetMin: true, budgetMax: true, biddingEndsAt: true, status: true, createdAt: true,
  category: { select: { name: true, slug: true } }, poster: { select: { name: true } },
} satisfies Prisma.ServiceRequirementSelect;

function leadView(r: Prisma.ServiceRequirementGetPayload<{ select: typeof LEAD }>, comp: Map<string, { count: number; min: number | null; max: number | null }>) {
  const { poster, ...rest } = r;
  return { ...rest, postedBy: posterName(poster.name), competition: comp.get(r.id) ?? { count: 0, min: null, max: null } };
}

export async function listLeads(userId: string) {
  await sweepRequirements();
  const v = await myVendor(userId);
  if (v.status !== 'ACTIVE') return { leads: [] };
  const rows = await prisma.serviceRequirement.findMany({
    where: { status: 'OPEN', biddingEndsAt: { gt: new Date() }, posterId: { not: userId }, ...leadWhere(v) },
    orderBy: { biddingEndsAt: 'asc' }, take: 100, select: LEAD,
  });
  const [comp, mine] = await Promise.all([
    competition(rows.map((r) => r.id)),
    prisma.bid.findMany({ where: { vendorId: v.id, requirementId: { in: rows.map((r) => r.id) } }, select: { requirementId: true, amount: true, status: true } }),
  ]);
  const myBids = new Map(mine.map((b) => [b.requirementId, b]));
  return { leads: rows.map((r) => ({ ...leadView(r, comp), myBid: myBids.get(r.id) ?? null })) };
}

export async function listMyBids(userId: string) {
  await sweepRequirements();
  const v = await myVendor(userId);
  const bids = await prisma.bid.findMany({
    where: { vendorId: v.id }, orderBy: { updatedAt: 'desc' }, take: 100,
    select: { id: true, amount: true, status: true, updatedAt: true, requirement: { select: { id: true, title: true, status: true, eventDate: true, biddingEndsAt: true, category: { select: { name: true } } } }, _count: { select: { revisions: true } } },
  });
  return { bids: bids.map(({ _count, ...b }) => ({ ...b, revisions: Math.max(0, _count.revisions - 1) })) };
}

/** One lead, if it is for this vendor (or they already bid on it). 404 otherwise, so requests are invisible to vendors they were not meant for. */
export async function getLead(userId: string, id: string) {
  await sweepRequirements();
  const v = await myVendor(userId);
  const r = await prisma.serviceRequirement.findFirst({
    where: { id, OR: [{ AND: [{ posterId: { not: userId } }, leadWhere(v)] }, { bids: { some: { vendorId: v.id } } }] },
    select: LEAD,
  });
  if (!r) throw HttpError.notFound();
  const [comp, bid] = await Promise.all([
    competition([r.id]),
    prisma.bid.findUnique({ where: { requirementId_vendorId: { requirementId: r.id, vendorId: v.id } }, select: { id: true, amount: true, note: true, status: true, revisions: { orderBy: { createdAt: 'asc' }, select: { amount: true, note: true, createdAt: true } } } }),
  ]);
  const open = r.status === 'OPEN' && r.biddingEndsAt > new Date();
  return { lead: { ...leadView(r, comp), myBid: bid, canBid: open && v.status === 'ACTIVE' && (!bid || bid.status === 'ACTIVE' || bid.status === 'WITHDRAWN') } };
}

/** Place a bid, or revise it. Every price is kept in the bid's history. */
export async function placeBid(userId: string, requirementId: string, input: z.infer<typeof bidSchema>) {
  const v = await myVendor(userId);
  if (v.status !== 'ACTIVE') throw HttpError.forbidden('Your profile must be live to bid');
  const r = await prisma.serviceRequirement.findFirst({ where: { id: requirementId, posterId: { not: userId }, ...leadWhere(v) }, select: { id: true, status: true, biddingEndsAt: true, posterId: true, title: true } });
  if (!r) throw HttpError.notFound();
  if (r.status !== 'OPEN') throw HttpError.conflict('This request is no longer open');
  if (r.biddingEndsAt <= new Date()) throw HttpError.conflict('Bidding on this request has ended');

  const existing = await prisma.bid.findUnique({ where: { requirementId_vendorId: { requirementId, vendorId: v.id } }, select: { id: true, amount: true, note: true, status: true, _count: { select: { revisions: true } } } });
  const note = input.note ?? null;
  if (!existing) {
    const bid = await prisma.bid.create({ data: { requirementId, vendorId: v.id, amount: input.amount, note, revisions: { create: { amount: input.amount, note } } }, select: { id: true, amount: true, note: true, status: true } });
    await audit({ actorId: userId, action: 'bid.placed', entity: 'Bid', entityId: bid.id, metadata: { requirementId, amount: input.amount } });
    await notify(r.posterId, { type: 'NEW_BID', title: `New bid on ${r.title}`, body: `${v.businessName} bid ${inr(input.amount)}.`, url: `/requests/${requirementId}`, email: true });
    return { bid };
  }
  if (existing.status === 'ACCEPTED' || existing.status === 'REJECTED') throw HttpError.conflict(`This bid was already ${existing.status.toLowerCase()}`);
  if (existing.status === 'ACTIVE' && existing.amount === input.amount && existing.note === note) return { bid: { id: existing.id, amount: existing.amount, note: existing.note, status: existing.status } };
  if (existing._count.revisions > MAX_REVISIONS) throw HttpError.badRequest(`A bid can be revised ${MAX_REVISIONS} times`);
  const bid = await prisma.bid.update({
    where: { id: existing.id }, data: { amount: input.amount, note, status: 'ACTIVE', revisions: { create: { amount: input.amount, note } } },
    select: { id: true, amount: true, note: true, status: true },
  });
  await audit({ actorId: userId, action: 'bid.revised', entity: 'Bid', entityId: bid.id, metadata: { requirementId, from: existing.amount, to: input.amount } });
  await notify(r.posterId, { type: 'BID_REVISED', title: `${v.businessName} changed their bid on ${r.title}`, body: `Now ${inr(input.amount)} (was ${inr(existing.amount)}).`, url: `/requests/${requirementId}` });
  return { bid };
}

export async function withdrawBid(userId: string, requirementId: string) {
  const v = await myVendor(userId);
  const bid = await prisma.bid.findUnique({ where: { requirementId_vendorId: { requirementId, vendorId: v.id } }, select: { id: true, status: true, requirement: { select: { status: true } } } });
  if (!bid) throw HttpError.notFound();
  if (bid.status !== 'ACTIVE' || bid.requirement.status !== 'OPEN') throw HttpError.conflict('This bid can no longer be withdrawn');
  await prisma.bid.update({ where: { id: bid.id }, data: { status: 'WITHDRAWN' } });
  await audit({ actorId: userId, action: 'bid.withdrawn', entity: 'Bid', entityId: bid.id });
}


// ------------------------------------------------------------------ new: coverage hint and editing

/** "How many vendors would see this?" Shown while posting, so nobody posts into an empty area without knowing. */
export async function coverage(categoryId: string, pin: string, date?: Date) {
  const [all, free] = await Promise.all([
    prisma.vendorProfile.count({ where: matchingVendors(categoryId, pin, undefined) }),
    date ? prisma.vendorProfile.count({ where: matchingVendors(categoryId, pin, date) }) : Promise.resolve(null),
  ]);
  return { vendors: all, availableOnDate: free };
}

/** Change what was asked: wording, budget, guests, or give vendors more time. Bidders are told, because their price may no longer fit. */
export async function updateRequirement(userId: string, id: string, input: z.infer<typeof updateRequirementSchema>) {
  const r = await prisma.serviceRequirement.findFirst({ where: { id, posterId: userId }, select: { id: true, title: true, status: true, eventDate: true, biddingEndsAt: true, budgetMin: true, budgetMax: true } });
  if (!r) throw HttpError.notFound();
  if (r.status !== 'OPEN') throw HttpError.conflict(`This request is already ${r.status.toLowerCase()}`);
  const now = Date.now();
  const changes: string[] = [];
  const data: Prisma.ServiceRequirementUpdateInput = {};
  if (input.title !== undefined && input.title !== r.title) { data.title = input.title; changes.push('the title'); }
  if (input.details !== undefined) { data.details = input.details; changes.push('the details'); }
  if (input.guestCount !== undefined) { data.guestCount = input.guestCount; changes.push('the guest count'); }
  const min = input.budgetMin !== undefined ? input.budgetMin : r.budgetMin;
  const max = input.budgetMax !== undefined ? input.budgetMax : r.budgetMax;
  if (min != null && max != null && max < min) throw HttpError.badRequest('The top of the budget must not be below the start');
  if (input.budgetMin !== undefined || input.budgetMax !== undefined) { data.budgetMin = min; data.budgetMax = max; changes.push('the budget'); }
  if (input.biddingEndsAt !== undefined) {
    const t = input.biddingEndsAt.getTime();
    if (t < r.biddingEndsAt.getTime()) throw HttpError.badRequest('You can give vendors more time, but not less');
    if (t > r.eventDate.getTime()) throw HttpError.badRequest('Bidding must end before the event');
    if (t > now + MAX_BIDDING_DAYS * DAY) throw HttpError.badRequest(`Bidding can run for at most ${MAX_BIDDING_DAYS} days from now`);
    if (t > r.biddingEndsAt.getTime()) { data.biddingEndsAt = input.biddingEndsAt; data.closedNotifiedAt = null; changes.push('the bidding deadline'); }
  }
  if (changes.length === 0) return { changed: false };
  data.editedAt = new Date();
  await prisma.serviceRequirement.update({ where: { id }, data });
  const bidders = await bidderOwners(id);
  await notifyMany(bidders, { type: 'REQUEST_UPDATED', title: `The customer changed ${changes.join(' and ')}: ${input.title ?? r.title}`, body: 'Have another look and update your bid if you want to.', url: `/vendor/leads/${id}` });
  await audit({ actorId: userId, action: 'requirement.updated', entity: 'ServiceRequirement', entityId: id, metadata: { changes } });
  return { changed: true };
}
