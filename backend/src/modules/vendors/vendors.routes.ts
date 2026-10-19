import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { HttpError, handler } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { audit } from '../audit/audit.service';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import * as bookings from '../bookings/bookings.service';
import * as bookingSchemas from '../bookings/bookings.schemas';
import { getDefaultCommissionBps, setDefaultCommissionBps, MAX_COMMISSION_BPS } from '../bookings/commission';
import { paymentStatus } from '../bookings/payments';
import * as reviewSvc from '../reviews/reviews.service';
import { notify } from '../notifications/notifications.service';
import { marketplaceAnalytics, analyticsToCsv } from '../marketplace/analytics.service';
import { adminExtrasRouter } from '../marketplace/admin-extras.routes';
import { getRules, rulesShape, saveRules } from '../marketplace/marketplace-rules';
import * as svc from './vendors.service';
import * as pub from './public-vendors.service';
import * as s from './vendor.schemas';

/** Mounted at /vendors. The signed-in vendor managing their own profile. Ownership comes from the session, never from the URL. */
export const vendorsRouter = Router();
vendorsRouter.use(authenticate, handler(async (_req, _res, next) => { await svc.requireMarketplace(); next(); }));

const createLimiter = rateLimit({ windowMs: 60 * 60_000, limit: env.NODE_ENV === 'production' ? 10 : 500, standardHeaders: true, legacyHeaders: false });
const id = (req: { params: Record<string, unknown> }, key: string) => req.params[key] as string;

vendorsRouter.get('/categories', handler(async (_req, res) => { res.json(await pub.listCategories()); }));

vendorsRouter.get('/me', handler(async (req, res) => { res.json({ vendor: await svc.getMine(req.user!.id) }); }));

vendorsRouter.post('/', createLimiter, handler(async (req, res) => {
  res.status(201).json({ vendor: await svc.createVendor(req.user!.id, s.createVendorSchema.parse(req.body)) });
}));

vendorsRouter.patch('/me', handler(async (req, res) => { res.json({ vendor: await svc.updateVendor(req.user!.id, s.updateVendorSchema.parse(req.body)) }); }));

vendorsRouter.post('/me/uploads/sign', handler(async (req, res) => { res.json(await svc.signVendorUpload(req.user!.id)); }));

vendorsRouter.post('/me/portfolio', handler(async (req, res) => { res.status(201).json({ item: await svc.addPortfolio(req.user!.id, s.portfolioSchema.parse(req.body)) }); }));
vendorsRouter.patch('/me/portfolio/:itemId', handler(async (req, res) => { res.json({ item: await svc.updatePortfolio(req.user!.id, id(req, 'itemId'), s.portfolioPatchSchema.parse(req.body)) }); }));
vendorsRouter.delete('/me/portfolio/:itemId', handler(async (req, res) => { await svc.deletePortfolio(req.user!.id, id(req, 'itemId')); res.status(204).end(); }));

vendorsRouter.post('/me/packages', handler(async (req, res) => { res.status(201).json({ package: await svc.createPackage(req.user!.id, s.packageSchema.parse(req.body)) }); }));
vendorsRouter.patch('/me/packages/:packageId', handler(async (req, res) => { res.json({ package: await svc.updatePackage(req.user!.id, id(req, 'packageId'), s.packagePatchSchema.parse(req.body)) }); }));
vendorsRouter.delete('/me/packages/:packageId', handler(async (req, res) => { await svc.deletePackage(req.user!.id, id(req, 'packageId')); res.status(204).end(); }));

vendorsRouter.put('/me/areas', handler(async (req, res) => { res.json({ areas: await svc.setAreas(req.user!.id, s.areasSchema.parse(req.body)) }); }));

/**
 * Platform administration of the marketplace. Mounted by the platform router (/platform/marketplace),
 * so it inherits `authenticate`. Not behind the marketplace flag: admins prepare it before switching it on.
 */
export const marketplaceAdminRouter = Router();
const manage = requirePermission(P.PLATFORM_MANAGE);
marketplaceAdminRouter.use(adminExtrasRouter);

marketplaceAdminRouter.get('/', manage, handler(async (_req, res) => {
  const [flags, byStatus, reportsOpen] = await Promise.all([resolveFeatureFlags({}), prisma.vendorProfile.groupBy({ by: ['status'], _count: true }), prisma.report.count({ where: { status: 'OPEN' } })]);
  res.json({ enabled: flags.marketplace_enabled, counts: Object.fromEntries(byStatus.map((r) => [r.status, r._count])), reportsOpen });
}));

marketplaceAdminRouter.put('/', manage, handler(async (req, res) => {
  const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
  const row = await prisma.featureFlag.findFirst({ where: { key: 'marketplace_enabled', level: 'PLATFORM', ownerId: null } });
  if (row) await prisma.featureFlag.update({ where: { id: row.id }, data: { enabled } });
  else await prisma.featureFlag.create({ data: { key: 'marketplace_enabled', level: 'PLATFORM', ownerId: null, enabled } });
  await audit({ actorId: req.user!.id, action: 'marketplace.toggled', entity: 'FeatureFlag', entityId: 'marketplace_enabled', metadata: { enabled } });
  res.json({ enabled });
}));

marketplaceAdminRouter.get('/vendors', manage, handler(async (req, res) => {
  const { status, q } = z.object({ status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'BLOCKED']).optional(), q: z.string().trim().max(80).optional() }).parse(req.query);
  const vendors = await prisma.vendorProfile.findMany({
    where: { ...(status ? { status } : {}), ...(q ? { OR: [{ businessName: { contains: q, mode: 'insensitive' } }, { owner: { email: { contains: q, mode: 'insensitive' } } }] } : {}) },
    orderBy: [{ createdAt: 'desc' }],
    take: 200,
    select: {
      id: true, businessName: true, slug: true, status: true, verified: true, statusNote: true, city: true, createdAt: true, tagline: true, about: true, commissionBps: true, logoUrl: true, coverUrl: true, priceFrom: true,
      owner: { select: { name: true, email: true } },
      categories: { select: { category: { select: { name: true } } } },
      _count: { select: { portfolio: true, packages: true, areas: true, contactFlags: true, conversations: true } },
    },
  });
  res.json({
    vendors: vendors.map(({ categories, logoUrl, coverUrl, priceFrom, ...v }) => ({
      ...v, categories: categories.map((c) => c.category.name),
      /** How many of the 5 things that make a profile worth opening are done (about text, logo and cover, 3 photos, rates or a package, areas). */
      completeness: [Boolean(v.about && v.about.length >= 40), Boolean(logoUrl && coverUrl), v._count.portfolio >= 3, priceFrom != null || v._count.packages > 0, v._count.areas > 0].filter(Boolean).length,
    })),
  });
}));

marketplaceAdminRouter.patch('/vendors/:vendorId', manage, handler(async (req, res) => {
  const input = s.vendorStatusSchema.parse(req.body);
  const vendorId = req.params.vendorId as string;
  const before = await prisma.vendorProfile.findUnique({ where: { id: vendorId }, select: { status: true, verified: true, ownerId: true } });
  if (!before) throw HttpError.notFound();
  if ((input.status === 'SUSPENDED' || input.status === 'BLOCKED') && !input.note) throw HttpError.badRequest('Say why, so the vendor can see it');
  const vendor = await prisma.vendorProfile.update({
    where: { id: vendorId },
    data: { ...(input.status ? { status: input.status } : {}), ...(input.verified !== undefined ? { verified: input.verified } : {}),
      // A note belongs to the status it explains: moving to ACTIVE clears it.
      ...(input.note !== undefined ? { statusNote: input.note } : input.status === 'ACTIVE' ? { statusNote: null } : {}) },
    select: { id: true, status: true, verified: true, statusNote: true },
  });
  await audit({ actorId: req.user!.id, action: 'vendor.moderated', entity: 'VendorProfile', entityId: vendorId, metadata: { from: before.status, ...input } });
  if (input.status && input.status !== before.status) {
    const copy = {
      ACTIVE: { title: before.status === 'PENDING' ? 'Your vendor profile is approved and live' : 'Your vendor profile is live again', body: 'People can now find you and send you requests.', url: '/vendor' },
      SUSPENDED: { title: 'Your vendor profile has been hidden', body: input.note ?? null, url: '/vendor' },
      BLOCKED: { title: 'Your vendor profile has been blocked', body: input.note ?? null, url: '/vendor' },
      PENDING: { title: 'Your vendor profile is back in review', body: null, url: '/vendor' },
    }[input.status];
    await notify(before.ownerId, { type: 'VENDOR_STATUS', ...copy, email: true });
  }
  if (input.verified === true && !before.verified) await notify(before.ownerId, { type: 'VENDOR_VERIFIED', title: 'You are now a verified vendor', body: 'A verified badge shows on your profile.', url: '/vendor' });
  res.json({ vendor });
}));

marketplaceAdminRouter.get('/categories', manage, handler(async (_req, res) => {
  const categories = await prisma.serviceCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { vendors: true } } } });
  res.json({ categories: categories.map(({ _count, ...c }) => ({ ...c, vendorCount: _count.vendors })) });
}));

marketplaceAdminRouter.post('/categories', manage, handler(async (req, res) => {
  const input = s.categorySchema.parse(req.body);
  const base = input.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'service';
  let slug = base;
  for (let i = 2; await prisma.serviceCategory.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
  const category = await prisma.serviceCategory.create({ data: { slug, name: input.name, icon: input.icon ?? null, sortOrder: input.sortOrder ?? 1000, isActive: input.isActive ?? true } });
  await audit({ actorId: req.user!.id, action: 'marketplace.category_created', entity: 'ServiceCategory', entityId: category.id });
  res.status(201).json({ category });
}));

marketplaceAdminRouter.patch('/categories/:categoryId', manage, handler(async (req, res) => {
  const input = s.categorySchema.partial().parse(req.body);
  const categoryId = req.params.categoryId as string;
  if (!(await prisma.serviceCategory.findUnique({ where: { id: categoryId }, select: { id: true } }))) throw HttpError.notFound();
  const category = await prisma.serviceCategory.update({ where: { id: categoryId }, data: input });
  await audit({ actorId: req.user!.id, action: 'marketplace.category_updated', entity: 'ServiceCategory', entityId: categoryId, metadata: { keys: Object.keys(input) } });
  res.json({ category });
}));

// ------------------------------------------------------------------ money (platform admin)

const settingsView = async () => ({ commissionBps: await getDefaultCommissionBps(), maxCommissionBps: MAX_COMMISSION_BPS, payments: await paymentStatus(), rules: await getRules() });

marketplaceAdminRouter.get('/settings', manage, handler(async (_req, res) => { res.json(await settingsView()); }));

marketplaceAdminRouter.put('/settings', manage, handler(async (req, res) => {
  const input = z.object({ commissionBps: z.number().int().min(0).max(MAX_COMMISSION_BPS).optional(), paymentsEnabled: z.boolean().optional(), rules: z.record(z.string(), z.unknown()).optional() }).parse(req.body);
  if (input.rules) {
    // Quotation visibility, payment phases, refund tiers and the KYC switch. Validated as a whole, so a half-valid change is never saved.
    const before = await getRules();
    const next = await saveRules(rulesShape.partial().parse(input.rules) as Partial<typeof before>);
    await audit({ actorId: req.user!.id, action: 'marketplace.rules_changed', entity: 'PlatformSetting', entityId: 'marketplace_rules', metadata: JSON.parse(JSON.stringify({ before, after: next })) });
  }
  if (input.commissionBps !== undefined) {
    await setDefaultCommissionBps(input.commissionBps);
    await audit({ actorId: req.user!.id, action: 'marketplace.commission_set', entity: 'PlatformSetting', entityId: 'commission_bps', metadata: { bps: input.commissionBps } });
  }
  if (input.paymentsEnabled !== undefined) {
    const row = await prisma.featureFlag.findFirst({ where: { key: 'payments_enabled', level: 'PLATFORM', ownerId: null } });
    if (row) await prisma.featureFlag.update({ where: { id: row.id }, data: { enabled: input.paymentsEnabled } });
    else await prisma.featureFlag.create({ data: { key: 'payments_enabled', level: 'PLATFORM', ownerId: null, enabled: input.paymentsEnabled } });
    await audit({ actorId: req.user!.id, action: 'marketplace.payments_toggled', entity: 'FeatureFlag', entityId: 'payments_enabled', metadata: { enabled: input.paymentsEnabled } });
  }
  res.json(await settingsView());
}));

marketplaceAdminRouter.patch('/vendors/:vendorId/commission', manage, handler(async (req, res) => {
  const { commissionBps } = bookingSchemas.commissionSchema.parse(req.body);
  const vendorId = req.params.vendorId as string;
  if (!(await prisma.vendorProfile.findUnique({ where: { id: vendorId }, select: { id: true } }))) throw HttpError.notFound();
  await prisma.vendorProfile.update({ where: { id: vendorId }, data: { commissionBps } });
  await audit({ actorId: req.user!.id, action: 'vendor.commission_set', entity: 'VendorProfile', entityId: vendorId, metadata: { commissionBps } });
  res.json({ commissionBps });
}));

marketplaceAdminRouter.get('/finance', manage, handler(async (_req, res) => { res.json(await bookings.adminFinance()); }));
marketplaceAdminRouter.get('/bookings', manage, handler(async (req, res) => {
  const status = z.enum(['OFFERED', 'AWAITING_PAYMENT', 'CONFIRMED', 'PAID', 'COMPLETED', 'CANCELLED', 'DISPUTED']).optional().parse(req.query.status);
  res.json(await bookings.adminList(status));
}));
marketplaceAdminRouter.post('/bookings/:id/resolve', manage, handler(async (req, res) => {
  const input = bookingSchemas.resolveSchema.parse(req.body);
  await bookings.adminResolve(req.user!.id, req.params.id as string, input.action, input.note);
  res.status(204).end();
}));
marketplaceAdminRouter.get('/payouts', manage, handler(async (req, res) => {
  res.json(await bookings.adminPayouts(z.enum(['PENDING', 'PAID']).optional().parse(req.query.status)));
}));
marketplaceAdminRouter.post('/payouts/:id/paid', manage, handler(async (req, res) => {
  await bookings.adminMarkPayoutPaid(req.user!.id, req.params.id as string, bookingSchemas.payoutPaidSchema.parse(req.body).reference);
  res.status(204).end();
}));

marketplaceAdminRouter.get('/reviews', manage, handler(async (req, res) => {
  const hidden = z.enum(['true', 'false']).optional().parse(req.query.hidden);
  res.json(await reviewSvc.adminList(hidden === undefined ? undefined : hidden === 'true'));
}));
marketplaceAdminRouter.post('/reviews/:id/hide', manage, handler(async (req, res) => {
  await reviewSvc.adminSetHidden(req.user!.id, req.params.id as string, reviewSvc.hideSchema.parse(req.body));
  res.status(204).end();
}));

marketplaceAdminRouter.get('/analytics', manage, handler(async (req, res) => {
  const days = z.coerce.number().int().refine((n) => [7, 30, 90].includes(n), 'Choose 7, 30 or 90 days').default(30).parse(req.query.days);
  res.setHeader('Cache-Control', 'no-store');
  res.json(await marketplaceAnalytics(days));
}));

marketplaceAdminRouter.get('/analytics.csv', manage, handler(async (req, res) => {
  const days = z.coerce.number().int().refine((n) => [7, 30, 90].includes(n), 'Choose 7, 30 or 90 days').default(30).parse(req.query.days);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="marketplace-analytics-${days}d.csv"`);
  res.send('\ufeff' + analyticsToCsv(await marketplaceAnalytics(days))); // BOM so Excel reads UTF-8
}));
