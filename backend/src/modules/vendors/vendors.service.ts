import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { notifyMany, platformAdminIds } from '../notifications/notifications.service';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import { signUpload } from '../uploads/cloudinary-sign';
import type { areasSchema, createVendorSchema, packagePatchSchema, packageSchema, portfolioPatchSchema, portfolioSchema, updateVendorSchema } from './vendor.schemas';

const MAX_PORTFOLIO = 24;
const MAX_PACKAGES = 12;

/** The marketplace is a platform-level module. While it is off, vendor pages and APIs do not exist. */
export async function requireMarketplace() {
  if (!(await resolveFeatureFlags({})).marketplace_enabled) throw HttpError.notFound();
}

const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
/** Words that are pages of their own under /vendors, so a business called "Saved" cannot take the address of the saved list. */
const RESERVED_SLUGS = new Set(['join', 'saved', 'how-it-works', 'me', 'categories']);
async function uniqueSlug(name: string) {
  let base = slugify(name) || 'vendor';
  if (RESERVED_SLUGS.has(base)) base = `${base}-vendor`;
  let slug = base;
  for (let i = 2; await prisma.vendorProfile.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
  return slug;
}

export const OWNER_INCLUDE = {
  categories: { include: { category: { select: { id: true, slug: true, name: true } } } },
  portfolio: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
  packages: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
  areas: { orderBy: { pinCode: 'asc' } },
} satisfies Prisma.VendorProfileInclude;

type OwnerProfile = Prisma.VendorProfileGetPayload<{ include: typeof OWNER_INCLUDE }>;

/** What the vendor sees of their own profile (includes status and the platform's note). */
export function ownerView(v: OwnerProfile) {
  const { categories, areas, ownerId: _owner, ...rest } = v;
  return { ...rest, categories: categories.map((c) => c.category), areas: areas.map((a) => a.pinCode) };
}

export async function getMine(userId: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, include: OWNER_INCLUDE });
  return v ? ownerView(v) : null;
}

async function mine(userId: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true, status: true } });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  return v;
}

async function activeCategoryIds(ids: string[]) {
  const unique = [...new Set(ids)];
  const found = await prisma.serviceCategory.findMany({ where: { id: { in: unique }, isActive: true }, select: { id: true } });
  if (found.length !== unique.length) throw HttpError.badRequest('One of the selected services does not exist');
  return unique;
}

export async function createVendor(userId: string, input: z.infer<typeof createVendorSchema>) {
  if (await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true } })) throw HttpError.conflict('You already have a vendor profile');
  const categoryIds = await activeCategoryIds(input.categoryIds);
  const vendor = await prisma.vendorProfile.create({
    data: {
      ownerId: userId, businessName: input.businessName, slug: await uniqueSlug(input.businessName),
      city: input.city ?? null, basePinCode: input.basePinCode ?? null,
      categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
      // A vendor serves their own area by default; they can widen it from the dashboard.
      ...(input.basePinCode ? { areas: { create: [{ pinCode: input.basePinCode }] } } : {}),
    },
    include: OWNER_INCLUDE,
  });
  await audit({ actorId: userId, action: 'vendor.created', entity: 'VendorProfile', entityId: vendor.id });
  await notifyMany(await platformAdminIds(), { type: 'ADMIN_VENDOR_PENDING', title: `New vendor to review: ${vendor.businessName}`, body: 'Open the Marketplace page in your workspace to approve it.' });
  return ownerView(vendor);
}

export async function updateVendor(userId: string, input: z.infer<typeof updateVendorSchema>) {
  const v = await mine(userId);
  if (v.status === 'BLOCKED') throw HttpError.forbidden('This profile has been blocked');
  const { categoryIds, ...fields } = input;
  const categories = categoryIds ? await activeCategoryIds(categoryIds) : null;
  if (fields.priceFrom !== undefined || fields.priceTo !== undefined) {
    const cur = await prisma.vendorProfile.findUniqueOrThrow({ where: { id: v.id }, select: { priceFrom: true, priceTo: true } });
    const from = fields.priceFrom !== undefined ? fields.priceFrom : cur.priceFrom;
    const to = fields.priceTo !== undefined ? fields.priceTo : cur.priceTo;
    if (from != null && to != null && to < from) throw HttpError.badRequest('The top of the range must not be below the start');
  }
  const updated = await prisma.$transaction(async (tx) => {
    if (categories) {
      await tx.vendorCategory.deleteMany({ where: { vendorId: v.id } });
      await tx.vendorCategory.createMany({ data: categories.map((categoryId) => ({ vendorId: v.id, categoryId })) });
    }
    return tx.vendorProfile.update({ where: { id: v.id }, data: fields, include: OWNER_INCLUDE });
  });
  await audit({ actorId: userId, action: 'vendor.updated', entity: 'VendorProfile', entityId: v.id, metadata: { keys: Object.keys(input) } });
  return ownerView(updated);
}

export async function addPortfolio(userId: string, input: z.infer<typeof portfolioSchema>) {
  const v = await mine(userId);
  if ((await prisma.vendorPortfolioItem.count({ where: { vendorId: v.id } })) >= MAX_PORTFOLIO) throw HttpError.badRequest(`You can show up to ${MAX_PORTFOLIO} photos`);
  const last = await prisma.vendorPortfolioItem.findFirst({ where: { vendorId: v.id }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
  const item = await prisma.vendorPortfolioItem.create({ data: { vendorId: v.id, imageUrl: input.imageUrl, caption: input.caption ?? null, sortOrder: (last?.sortOrder ?? -1) + 1 } });
  await audit({ actorId: userId, action: 'vendor.portfolio_added', entity: 'VendorPortfolioItem', entityId: item.id });
  return item;
}

async function ownedItem(userId: string, itemId: string) {
  const v = await mine(userId);
  const item = await prisma.vendorPortfolioItem.findFirst({ where: { id: itemId, vendorId: v.id } });
  if (!item) throw HttpError.notFound();
  return item;
}

export async function updatePortfolio(userId: string, itemId: string, input: z.infer<typeof portfolioPatchSchema>) {
  await ownedItem(userId, itemId);
  return prisma.vendorPortfolioItem.update({ where: { id: itemId }, data: { caption: input.caption } });
}

export async function deletePortfolio(userId: string, itemId: string) {
  await ownedItem(userId, itemId);
  await prisma.vendorPortfolioItem.delete({ where: { id: itemId } });
  await audit({ actorId: userId, action: 'vendor.portfolio_removed', entity: 'VendorPortfolioItem', entityId: itemId });
}

export async function createPackage(userId: string, input: z.infer<typeof packageSchema>) {
  const v = await mine(userId);
  if ((await prisma.vendorPackage.count({ where: { vendorId: v.id } })) >= MAX_PACKAGES) throw HttpError.badRequest(`You can list up to ${MAX_PACKAGES} packages`);
  const last = await prisma.vendorPackage.findFirst({ where: { vendorId: v.id }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
  const pkg = await prisma.vendorPackage.create({ data: { ...input, description: input.description ?? null, vendorId: v.id, sortOrder: (last?.sortOrder ?? -1) + 1 } });
  await audit({ actorId: userId, action: 'vendor.package_created', entity: 'VendorPackage', entityId: pkg.id });
  return pkg;
}

async function ownedPackage(userId: string, packageId: string) {
  const v = await mine(userId);
  const pkg = await prisma.vendorPackage.findFirst({ where: { id: packageId, vendorId: v.id } });
  if (!pkg) throw HttpError.notFound();
  return pkg;
}

export async function updatePackage(userId: string, packageId: string, input: z.infer<typeof packagePatchSchema>) {
  await ownedPackage(userId, packageId);
  const pkg = await prisma.vendorPackage.update({ where: { id: packageId }, data: input });
  await audit({ actorId: userId, action: 'vendor.package_updated', entity: 'VendorPackage', entityId: packageId });
  return pkg;
}

export async function deletePackage(userId: string, packageId: string) {
  await ownedPackage(userId, packageId);
  await prisma.vendorPackage.delete({ where: { id: packageId } });
  await audit({ actorId: userId, action: 'vendor.package_deleted', entity: 'VendorPackage', entityId: packageId });
}

export async function setAreas(userId: string, input: z.infer<typeof areasSchema>) {
  const v = await mine(userId);
  const areas = [...new Set(input.areas)];
  await prisma.$transaction([
    prisma.vendorServiceArea.deleteMany({ where: { vendorId: v.id } }),
    prisma.vendorServiceArea.createMany({ data: areas.map((pinCode) => ({ vendorId: v.id, pinCode })) }),
  ]);
  await audit({ actorId: userId, action: 'vendor.areas_updated', entity: 'VendorProfile', entityId: v.id, metadata: { count: areas.length } });
  return areas.sort();
}

export async function signVendorUpload(userId: string) {
  const v = await mine(userId);
  return signUpload(`event-karwalo/vendors/${v.id}`);
}
