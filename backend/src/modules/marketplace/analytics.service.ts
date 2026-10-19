import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { toCsv } from '../../common/utils/csv';

const DAY = 86_400_000;
const dayStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

/** Fills in zero days so a chart always has one column per day. */
function series(since: Date, days: number, rows: { d: Date; v: bigint | number | null }[]) {
  const by = new Map(rows.map((r) => [isoDay(r.d), Number(r.v ?? 0)]));
  return Array.from({ length: days }, (_, i) => { const date = isoDay(new Date(since.getTime() + i * DAY)); return { date, count: by.get(date) ?? 0 }; });
}

/**
 * The platform's view of how the marketplace is doing, for one period ending now.
 * Everything is derived from existing tables; nothing here changes data. Cohort figures (the funnel) follow the requests
 * posted in the period through to what became of them.
 */
export async function marketplaceAnalytics(days: number) {
  const now = new Date();
  const since = dayStart(new Date(now.getTime() - (days - 1) * DAY));

  const [
    vendorStatus, newVendors, verifiedVendors,
    reqTotal, reqWithBids, reqAwarded, reqNoBidsEnded, bidsPlaced,
    paidFromBids, completedFromBids,
    bookingsByStatus, bookingGross, completedAgg, grossPaid,
    reviewAgg, allReviewAgg,
    daily,
  ] = await Promise.all([
    prisma.vendorProfile.groupBy({ by: ['status'], _count: true }),
    prisma.vendorProfile.count({ where: { createdAt: { gte: since } } }),
    prisma.vendorProfile.count({ where: { status: 'ACTIVE', verified: true } }),
    prisma.serviceRequirement.count({ where: { createdAt: { gte: since } } }),
    prisma.serviceRequirement.count({ where: { createdAt: { gte: since }, bids: { some: {} } } }),
    prisma.serviceRequirement.count({ where: { createdAt: { gte: since }, status: 'AWARDED' } }),
    prisma.serviceRequirement.count({ where: { createdAt: { gte: since }, biddingEndsAt: { lt: now }, bids: { none: {} } } }),
    prisma.bid.count({ where: { createdAt: { gte: since } } }),
    prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS n FROM "Booking" b JOIN "ServiceRequirement" r ON r.id = b."requirementId" WHERE r."createdAt" >= ${since} AND b.status IN ('CONFIRMED','PAID','COMPLETED','DISPUTED')`),
    prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS n FROM "Booking" b JOIN "ServiceRequirement" r ON r.id = b."requirementId" WHERE r."createdAt" >= ${since} AND b.status = 'COMPLETED'`),
    prisma.booking.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true }),
    prisma.booking.aggregate({ where: { createdAt: { gte: since }, status: { not: 'CANCELLED' } }, _avg: { amount: true }, _count: true }),
    prisma.booking.aggregate({ where: { status: 'COMPLETED', completedAt: { gte: since } }, _sum: { amount: true, commissionAmount: true }, _count: true }),
    prisma.payment.aggregate({ where: { status: 'SUCCEEDED', createdAt: { gte: since } }, _sum: { amount: true } }),
    prisma.review.aggregate({ where: { hidden: false, createdAt: { gte: since } }, _avg: { rating: true }, _count: true }),
    prisma.review.aggregate({ where: { hidden: false }, _avg: { rating: true }, _count: true }),
    Promise.all([
      prisma.$queryRaw<{ d: Date; v: bigint }[]>(Prisma.sql`SELECT date_trunc('day', "createdAt") AS d, COUNT(*) AS v FROM "ServiceRequirement" WHERE "createdAt" >= ${since} GROUP BY 1`),
      prisma.$queryRaw<{ d: Date; v: bigint }[]>(Prisma.sql`SELECT date_trunc('day', "createdAt") AS d, COUNT(*) AS v FROM "Bid" WHERE "createdAt" >= ${since} GROUP BY 1`),
      prisma.$queryRaw<{ d: Date; v: bigint }[]>(Prisma.sql`SELECT date_trunc('day', "createdAt") AS d, COUNT(*) AS v FROM "Booking" WHERE "createdAt" >= ${since} AND status <> 'CANCELLED' GROUP BY 1`),
      prisma.$queryRaw<{ d: Date; v: bigint }[]>(Prisma.sql`SELECT date_trunc('day', "createdAt") AS d, COALESCE(SUM(amount),0) AS v FROM "Payment" WHERE "createdAt" >= ${since} AND status = 'SUCCEEDED' GROUP BY 1`),
      prisma.$queryRaw<{ d: Date; v: bigint }[]>(Prisma.sql`SELECT date_trunc('day', "createdAt") AS d, COUNT(*) AS v FROM "VendorProfile" WHERE "createdAt" >= ${since} GROUP BY 1`),
    ]),
  ]);

  const statusCount = (rows: { status: string; _count: number }[], s: string) => rows.find((r) => r.status === s)?._count ?? 0;
  const bookingTotal = bookingsByStatus.reduce((a, r) => a + r._count, 0);
  const vendors = { total: vendorStatus.reduce((a, r) => a + r._count, 0), active: statusCount(vendorStatus, 'ACTIVE'), pending: statusCount(vendorStatus, 'PENDING'), suspended: statusCount(vendorStatus, 'SUSPENDED'), blocked: statusCount(vendorStatus, 'BLOCKED'), verified: verifiedVendors, new: newVendors };

  // ---------------------------------------------------------------- supply and demand by service, and areas nobody serves
  const [categories, requests, activeVendors] = await Promise.all([
    prisma.serviceCategory.findMany({ where: { isActive: true }, select: { id: true, name: true, _count: { select: { vendors: { where: { vendor: { status: 'ACTIVE' } } } } } } }),
    prisma.serviceRequirement.findMany({ where: { createdAt: { gte: since } }, select: { categoryId: true, pinCode: true, biddingEndsAt: true, _count: { select: { bids: true } } }, take: 5000 }),
    prisma.vendorProfile.findMany({ where: { status: 'ACTIVE' }, select: { basePinCode: true, areas: { select: { pinCode: true } } }, take: 5000 }),
  ]);
  const byCategory = categories.map((c) => {
    const rs = requests.filter((r) => r.categoryId === c.id);
    const bids = rs.reduce((a, r) => a + r._count.bids, 0);
    return {
      name: c.name, vendors: c._count.vendors, requests: rs.length, bids,
      avgBidsPerRequest: rs.length ? Math.round((bids / rs.length) * 10) / 10 : null,
      unanswered: rs.filter((r) => r._count.bids === 0 && r.biddingEndsAt < now).length,
    };
  }).filter((c) => c.requests > 0 || c.vendors > 0).sort((a, b) => b.requests - a.requests || b.vendors - a.vendors);

  const serves = (prefix: string) => activeVendors.filter((v) => (v.basePinCode ?? '').startsWith(prefix) || v.areas.some((a) => a.pinCode.startsWith(prefix) || prefix.startsWith(a.pinCode))).length;
  const byPrefix = new Map<string, { requests: number; bids: number }>();
  for (const r of requests) { const k = r.pinCode.slice(0, 3); const c = byPrefix.get(k) ?? { requests: 0, bids: 0 }; c.requests += 1; c.bids += r._count.bids; byPrefix.set(k, c); }
  const coverage = [...byPrefix.entries()]
    .map(([prefix, c]) => ({ prefix, ...c, vendors: serves(prefix) }))
    .filter((c) => c.vendors === 0 || c.bids < c.requests)
    .sort((a, b) => b.requests - a.requests).slice(0, 10);

  // ---------------------------------------------------------------- who to look at: contact-sharing attempts and chats that never become bookings
  const flagSince = new Date(now.getTime() - 30 * DAY);
  const staleBefore = new Date(now.getTime() - 14 * DAY);
  const [flagsByVendor, flagsByKind, convosByVendor, bookingsByVendor, oldConvos, strikes, topVendors] = await Promise.all([
    prisma.contactFlag.groupBy({ by: ['vendorId'], where: { createdAt: { gte: flagSince }, vendorId: { not: null } }, _count: true, orderBy: { _count: { vendorId: 'desc' } }, take: 10 }),
    prisma.contactFlag.groupBy({ by: ['kind'], where: { createdAt: { gte: flagSince } }, _count: true }),
    prisma.conversation.groupBy({ by: ['vendorId'], _count: true }),
    prisma.booking.groupBy({ by: ['vendorId'], where: { status: { not: 'CANCELLED' } }, _count: true }),
    prisma.conversation.groupBy({ by: ['vendorId'], where: { createdAt: { lt: staleBefore } }, _count: true }),
    prisma.marketplaceStrike.groupBy({ by: ['kind'], where: { createdAt: { gte: new Date(now.getTime() - 90 * DAY) } }, _count: true }),
    prisma.booking.groupBy({ by: ['vendorId'], where: { status: 'COMPLETED', completedAt: { gte: since } }, _sum: { amount: true, commissionAmount: true }, _count: true, orderBy: { _sum: { amount: 'desc' } }, take: 5 }),
  ]);
  const bookingCount = new Map(bookingsByVendor.map((b) => [b.vendorId, b._count]));
  const oldCount = new Map(oldConvos.map((c) => [c.vendorId, c._count]));
  const quietChats = convosByVendor
    .filter((c) => (oldCount.get(c.vendorId) ?? 0) >= 5 && (bookingCount.get(c.vendorId) ?? 0) === 0)
    .map((c) => ({ vendorId: c.vendorId, conversations: c._count, bookings: 0 })).sort((a, b) => b.conversations - a.conversations).slice(0, 10);

  const vendorIds = [...new Set([...flagsByVendor.map((f) => f.vendorId!), ...quietChats.map((q) => q.vendorId), ...topVendors.map((t) => t.vendorId)])];
  const names = new Map((await prisma.vendorProfile.findMany({ where: { id: { in: vendorIds } }, select: { id: true, businessName: true, status: true } })).map((v) => [v.id, v]));
  const nameOf = (id: string) => names.get(id)?.businessName ?? 'Removed vendor';

  const [rq, bd, bk, gmv, nv] = daily;
  return {
    period: { days, since: since.toISOString(), until: now.toISOString() },
    vendors,
    kpis: {
      requests: reqTotal, bids: bidsPlaced, bookings: bookingTotal,
      bidsPerRequest: reqTotal ? Math.round((bidsPlaced / reqTotal) * 10) / 10 : null,
      grossPaid: grossPaid._sum.amount ?? 0,
      completedVolume: completedAgg._sum.amount ?? 0,
      commissionEarned: completedAgg._sum.commissionAmount ?? 0,
      avgBookingValue: Math.round(bookingGross._avg.amount ?? 0),
      cancelRate: pct(statusCount(bookingsByStatus, 'CANCELLED'), bookingTotal),
      disputeRate: pct(statusCount(bookingsByStatus, 'DISPUTED'), bookingTotal),
      avgRating: allReviewAgg._count ? Math.round((allReviewAgg._avg.rating ?? 0) * 10) / 10 : null,
      reviewsInPeriod: reviewAgg._count,
    },
    funnel: [
      { key: 'posted', label: 'Posted', value: reqTotal },
      { key: 'bid', label: 'Got a bid', value: reqWithBids },
      { key: 'awarded', label: 'Bid accepted', value: reqAwarded },
      { key: 'paid', label: 'Paid', value: Number(paidFromBids[0]?.n ?? 0) },
      { key: 'completed', label: 'Completed', value: Number(completedFromBids[0]?.n ?? 0) },
    ],
    unansweredRequests: reqNoBidsEnded,
    trends: { requests: series(since, days, rq), bids: series(since, days, bd), bookings: series(since, days, bk), gmv: series(since, days, gmv), vendors: series(since, days, nv) },
    byCategory,
    coverageGaps: coverage,
    topVendors: topVendors.map((t) => ({ name: nameOf(t.vendorId), bookings: t._count, volume: t._sum.amount ?? 0, commission: t._sum.commissionAmount ?? 0 })),
    watchlist: {
      contactAttempts: flagsByVendor.map((f) => ({ vendorId: f.vendorId!, name: nameOf(f.vendorId!), status: names.get(f.vendorId!)?.status ?? null, attempts: f._count })),
      contactAttemptsByKind: flagsByKind.map((k) => ({ kind: k.kind, count: k._count })),
      quietChats: quietChats.map((q) => ({ ...q, name: nameOf(q.vendorId), status: names.get(q.vendorId)?.status ?? null })),
      strikes: strikes.map((s) => ({ kind: s.kind, count: s._count })),
    },
  };
}

type Analytics = Awaited<ReturnType<typeof marketplaceAnalytics>>;

/** The same figures as the dashboard in one flat file, in blocks that each start with their own header row (open it in a spreadsheet). */
export function analyticsToCsv(a: Analytics): string {
  const rows: unknown[][] = [];
  const block = (...header: string[]) => { if (rows.length) rows.push([]); rows.push(header); };
  block('summary', 'metric', 'value');
  const k = a.kpis;
  for (const [metric, value] of [
    ['period_days', a.period.days], ['requests', k.requests], ['bids', k.bids], ['bids_per_request', k.bidsPerRequest], ['bookings', k.bookings], ['average_booking_value_inr', k.avgBookingValue],
    ['money_paid_in_inr', k.grossPaid], ['completed_volume_inr', k.completedVolume], ['commission_earned_inr', k.commissionEarned], ['cancel_rate_percent', k.cancelRate], ['dispute_rate_percent', k.disputeRate],
    ['average_rating', k.avgRating], ['active_vendors', a.vendors.active], ['new_vendors', a.vendors.new], ['verified_vendors', a.vendors.verified], ['pending_vendors', a.vendors.pending],
  ] as const) rows.push(['summary', metric, value ?? '']);
  block('funnel', 'step', 'requests');
  for (const f of a.funnel) rows.push(['funnel', f.label, f.value]);
  block('daily', 'date', 'requests', 'bids', 'bookings', 'money_paid_inr');
  a.trends.requests.forEach((r, i) => rows.push(['daily', r.date, r.count, a.trends.bids[i]!.count, a.trends.bookings[i]!.count, a.trends.gmv[i]!.count]));
  block('service', 'name', 'vendors', 'requests', 'bids_per_request', 'unanswered');
  for (const c of a.byCategory) rows.push(['service', c.name, c.vendors, c.requests, c.avgBidsPerRequest ?? '', c.unanswered]);
  block('area', 'pin_prefix', 'requests', 'bids', 'vendors');
  for (const g of a.coverageGaps) rows.push(['area', g.prefix, g.requests, g.bids, g.vendors]);
  block('top_vendor', 'name', 'bookings', 'volume_inr', 'commission_inr');
  for (const t of a.topVendors) rows.push(['top_vendor', t.name, t.bookings, t.volume, t.commission]);
  block('contact_attempts', 'vendor', 'attempts');
  for (const c of a.watchlist.contactAttempts) rows.push(['contact_attempts', c.name, c.attempts]);
  return toCsv(rows[0] as string[], rows.slice(1));
}
