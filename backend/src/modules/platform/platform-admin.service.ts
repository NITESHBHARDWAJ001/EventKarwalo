import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { DEFAULT_FEATURE_FLAGS, FEATURE_FLAGS, type FeatureFlagKey } from '../feature-flags/feature-flags.constants';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

// ------------------------------------------------------------------ overview

/** One screen for the person running the whole platform: the numbers, and the queues that need a decision. */
export async function overview() {
  const since = new Date(Date.now() - 13 * DAY);
  since.setUTCHours(0, 0, 0, 0);
  const [orgs, users, events, vendorsByStatus, openRequests, bookingsByStatus, completed, pendingPayouts, openReports, flags, recentUsers, recentOrgs] = await Promise.all([
    prisma.organization.groupBy({ by: ['isActive'], _count: true }),
    prisma.user.groupBy({ by: ['isActive'], _count: true }),
    prisma.event.groupBy({ by: ['status'], _count: true }),
    prisma.vendorProfile.groupBy({ by: ['status'], _count: true }),
    prisma.serviceRequirement.count({ where: { status: 'OPEN' } }),
    prisma.booking.groupBy({ by: ['status'], _count: true }),
    prisma.booking.aggregate({ where: { status: 'COMPLETED' }, _sum: { amount: true, commissionAmount: true } }),
    prisma.payout.aggregate({ where: { status: 'PENDING' }, _sum: { amount: true }, _count: true }),
    prisma.report.count({ where: { status: 'OPEN' } }),
    resolveFeatureFlags({}),
    prisma.user.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
    prisma.organization.findMany({ orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, name: true, slug: true, createdAt: true, _count: { select: { members: true, events: true } } } }),
  ]);
  const by = <T extends string>(rows: { _count: number }[] & { [k: number]: Record<string, unknown> }, key: string) =>
    Object.fromEntries((rows as unknown as Record<string, unknown>[]).map((r) => [String(r[key]), (r as { _count: number })._count])) as Record<T, number>;

  const vendors = by<string>(vendorsByStatus as never, 'status');
  const bookings = by<string>(bookingsByStatus as never, 'status');
  const eventCounts = by<string>(events as never, 'status');

  // signups per day for the last 14 days, zero-filled
  const days = Array.from({ length: 14 }, (_, i) => isoDay(new Date(since.getTime() + i * DAY)));
  const perDay = new Map(days.map((d) => [d, 0]));
  for (const u of recentUsers) perDay.set(isoDay(u.createdAt), (perDay.get(isoDay(u.createdAt)) ?? 0) + 1);

  const orgActive = orgs.find((o) => o.isActive)?._count ?? 0;
  const orgOff = orgs.find((o) => !o.isActive)?._count ?? 0;
  const userActive = users.find((u) => u.isActive)?._count ?? 0;
  const userOff = users.find((u) => !u.isActive)?._count ?? 0;

  return {
    totals: {
      organizations: orgActive, organizationsInactive: orgOff, users: userActive, usersInactive: userOff,
      events: Object.values(eventCounts).reduce((a, b) => a + b, 0), eventsByStatus: eventCounts,
    },
    marketplace: {
      enabled: flags.marketplace_enabled, paymentsEnabled: flags.payments_enabled,
      vendors: { active: vendors.ACTIVE ?? 0, pending: vendors.PENDING ?? 0, suspended: vendors.SUSPENDED ?? 0, blocked: vendors.BLOCKED ?? 0 },
      openRequests,
      bookings: { paid: bookings.PAID ?? 0, completed: bookings.COMPLETED ?? 0, disputed: bookings.DISPUTED ?? 0 },
      completedVolume: completed._sum.amount ?? 0, commissionEarned: completed._sum.commissionAmount ?? 0,
    },
    /** What is waiting on a decision, each with the page that handles it. */
    attention: [
      { key: 'vendors', label: 'Vendors waiting for approval', count: vendors.PENDING ?? 0, to: 'marketplace?tab=vendors' },
      { key: 'reports', label: 'Open reports', count: openReports, to: 'marketplace?tab=reports' },
      { key: 'disputes', label: 'Disputes to decide', count: bookings.DISPUTED ?? 0, to: 'marketplace?tab=money' },
      { key: 'payouts', label: 'Payouts to send', count: pendingPayouts._count, amount: pendingPayouts._sum.amount ?? 0, to: 'marketplace?tab=money' },
    ],
    signups: days.map((date) => ({ date, count: perDay.get(date) ?? 0 })),
    recentOrganizations: recentOrgs.map((o) => ({ id: o.id, name: o.name, slug: o.slug, createdAt: o.createdAt, members: o._count.members, events: o._count.events })),
  };
}

// ------------------------------------------------------------------ organizations

export async function listOrganizations(q?: string) {
  const rows = await prisma.organization.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { slug: { contains: q, mode: 'insensitive' } }, { city: { contains: q, mode: 'insensitive' } }] } : {},
    orderBy: { createdAt: 'desc' }, take: 200,
    select: { id: true, name: true, slug: true, type: true, city: true, isActive: true, createdAt: true, _count: { select: { members: true, events: true } } },
  });
  return { organizations: rows.map(({ _count, ...o }) => ({ ...o, members: _count.members, events: _count.events })) };
}

export async function setOrganizationActive(adminId: string, id: string, isActive: boolean) {
  const org = await prisma.organization.findUnique({ where: { id }, select: { id: true, name: true, isActive: true } });
  if (!org) throw HttpError.notFound('Organization not found');
  if (org.isActive === isActive) return;
  await prisma.organization.update({ where: { id }, data: { isActive } });
  await audit({ actorId: adminId, orgId: id, action: isActive ? 'organization.restored' : 'organization.deactivated', entity: 'organization', entityId: id, metadata: { name: org.name } });
}

// ------------------------------------------------------------------ users

export async function listUsers(q: string | undefined, page: number) {
  const pageSize = 25;
  const where = q ? { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { email: { contains: q, mode: 'insensitive' as const } }] } : {};
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, name: true, email: true, isActive: true, createdAt: true, vendorProfile: { select: { businessName: true, status: true } }, _count: { select: { memberships: true } } },
    }),
  ]);
  return { total, page, pageSize, users: rows.map(({ _count, vendorProfile, ...u }) => ({ ...u, organizations: _count.memberships, vendor: vendorProfile })) };
}

/** Deactivating blocks sign-in and ends their sessions (an access token already issued lasts until it expires, a few minutes). */
export async function setUserActive(adminId: string, id: string, isActive: boolean) {
  if (id === adminId) throw HttpError.badRequest('You cannot deactivate your own account');
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, isActive: true } });
  if (!user) throw HttpError.notFound('User not found');
  if (user.isActive === isActive) return;
  await prisma.user.update({ where: { id }, data: { isActive } });
  if (!isActive) await prisma.refreshToken.deleteMany({ where: { userId: id } });
  await audit({ actorId: adminId, action: isActive ? 'user.reactivated' : 'user.deactivated', entity: 'user', entityId: id, metadata: { email: user.email } });
}

// ------------------------------------------------------------------ feature switches

/** What each switch does, in words a non-developer can act on. */
export const FLAG_INFO: Record<FeatureFlagKey, { label: string; group: string; hint: string }> = {
  registration_enabled: { label: 'Registration', group: 'Events', hint: 'Public sign-up forms for events.' },
  qr_enabled: { label: 'QR passes', group: 'Events', hint: 'QR passes and event-day check-in.' },
  attendance_enabled: { label: 'Attendance', group: 'Events', hint: 'Attendance tracking and the live dashboard.' },
  certificates_enabled: { label: 'Certificates', group: 'Events', hint: 'Certificate templates, issuing and public verification.' },
  feedback_enabled: { label: 'Feedback', group: 'Events', hint: 'Feedback forms after an event.' },
  public_page_enabled: { label: 'Public event pages', group: 'Events', hint: 'The public page of each event.' },
  announcements_enabled: { label: 'Announcements', group: 'Events', hint: 'Announcements to participants.' },
  schedule_enabled: { label: 'Schedule', group: 'Events', hint: 'Event schedule and sessions.' },
  forms_enabled: { label: 'Forms', group: 'Events', hint: 'The form builder and responses.' },
  teams_enabled: { label: 'Teams', group: 'Events', hint: 'Teams and volunteer shifts.' },
  tasks_enabled: { label: 'Tasks', group: 'Events', hint: 'Task boards for organizers.' },
  judging_enabled: { label: 'Judging', group: 'Events', hint: 'Judging rounds and scoring.' },
  marketplace_enabled: { label: 'Vendor marketplace', group: 'Marketplace', hint: 'Vendor directory, requests and bidding, chat, bookings. Off hides all of it from the public and from vendors.' },
  payments_enabled: { label: 'Payments', group: 'Marketplace', hint: 'Lets customers pay for bookings. Needs the marketplace on. Uses the test provider until a real gateway is connected.' },
};

export async function listFlags() {
  const [rows, effective] = await Promise.all([prisma.featureFlag.findMany({ where: { level: 'PLATFORM', ownerId: null } }), resolveFeatureFlags({})]);
  const stored = new Map(rows.map((r) => [r.key, r.enabled]));
  return {
    flags: FEATURE_FLAGS.map((key) => ({ key, ...FLAG_INFO[key], enabled: effective[key], default: DEFAULT_FEATURE_FLAGS[key], customized: stored.has(key) })),
  };
}

export const flagSchema = z.object({ key: z.enum(FEATURE_FLAGS), enabled: z.boolean() });

/** A platform-wide switch. Organizations and events can still override it with their own setting. */
export async function setFlag(adminId: string, input: z.infer<typeof flagSchema>) {
  const row = await prisma.featureFlag.findFirst({ where: { key: input.key, level: 'PLATFORM', ownerId: null } });
  if (row) await prisma.featureFlag.update({ where: { id: row.id }, data: { enabled: input.enabled } });
  else await prisma.featureFlag.create({ data: { key: input.key, level: 'PLATFORM', ownerId: null, enabled: input.enabled } });
  await audit({ actorId: adminId, action: 'platform.flag_changed', entity: 'FeatureFlag', entityId: input.key, metadata: { key: input.key, enabled: input.enabled } });
}

// ------------------------------------------------------------------ activity

export const activityQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  q: z.string().trim().max(80).optional(),
  entity: z.string().trim().max(40).optional(),
});

/** Everything done on the platform, across all organizations. */
export async function activity(input: z.infer<typeof activityQuerySchema>) {
  const pageSize = 30;
  const where = {
    ...(input.entity ? { entity: input.entity } : {}),
    ...(input.q ? { OR: [{ action: { contains: input.q, mode: 'insensitive' as const } }, { actor: { email: { contains: input.q, mode: 'insensitive' as const } } }] } : {}),
  };
  const [total, rows, entities] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (input.page - 1) * pageSize, take: pageSize,
      select: { id: true, action: true, entity: true, entityId: true, metadata: true, createdAt: true, actor: { select: { name: true, email: true } }, org: { select: { name: true } } },
    }),
    prisma.auditLog.groupBy({ by: ['entity'], _count: true, orderBy: { _count: { entity: 'desc' } }, take: 30 }),
  ]);
  return { total, page: input.page, pageSize, entities: entities.map((e) => e.entity), items: rows.map((r) => ({ ...r, orgName: r.org?.name ?? null, org: undefined })) };
}
