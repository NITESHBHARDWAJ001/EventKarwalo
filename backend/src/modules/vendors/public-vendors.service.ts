import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import { requireMarketplace } from './vendors.service';

/** Public marketplace data. Whitelisted fields only: no owner, no status note, and no contact details (there are none stored). */

export async function marketplaceStatus() {
  return { enabled: (await resolveFeatureFlags({})).marketplace_enabled };
}

export async function listCategories() {
  await requireMarketplace();
  const rows = await prisma.serviceCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, slug: true, name: true, icon: true, _count: { select: { vendors: { where: { vendor: { status: 'ACTIVE' } } } } } },
  });
  return { categories: rows.map(({ _count, ...c }) => ({ ...c, vendorCount: _count.vendors })) };
}

export const vendorQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.string().trim().max(60).optional(),
  /** A customer's pin code: only vendors who serve it. */
  pin: z.string().regex(/^\d{6}$/).optional(),
  city: z.string().trim().max(60).optional(),
  verified: z.enum(['true', 'false']).optional(),
  sort: z.enum(['featured', 'rating', 'newest', 'price_low', 'price_high']).default('featured'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

const PAGE_SIZE = 12;

const servesPin = (pin: string): Prisma.VendorProfileWhereInput => ({
  OR: [{ areas: { some: { pinCode: { in: [pin, pin.slice(0, 3)] } } } }, { basePinCode: pin }],
});

export const CARD = {
  businessName: true, slug: true, tagline: true, logoUrl: true, coverUrl: true, city: true, state: true,
  verified: true, ratingAvg: true, ratingCount: true, priceFrom: true, priceTo: true, priceUnit: true, yearsExperience: true,
  categories: { select: { category: { select: { slug: true, name: true } } }, where: { category: { isActive: true } } },
  portfolio: { select: { imageUrl: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], take: 1 },
} satisfies Prisma.VendorProfileSelect;

export async function listVendors(query: z.infer<typeof vendorQuerySchema>) {
  await requireMarketplace();
  const and: Prisma.VendorProfileWhereInput[] = [];
  if (query.q) {
    and.push({ OR: [
      { businessName: { contains: query.q, mode: 'insensitive' } },
      { tagline: { contains: query.q, mode: 'insensitive' } },
      { city: { contains: query.q, mode: 'insensitive' } },
      { categories: { some: { category: { name: { contains: query.q, mode: 'insensitive' } } } } },
    ] });
  }
  if (query.category) and.push({ categories: { some: { category: { slug: query.category, isActive: true } } } });
  if (query.pin) and.push(servesPin(query.pin));
  if (query.city) and.push({ city: { equals: query.city, mode: 'insensitive' } });
  if (query.verified === 'true') and.push({ verified: true });

  const where: Prisma.VendorProfileWhereInput = { status: 'ACTIVE', AND: and };
  const orderBy: Prisma.VendorProfileOrderByWithRelationInput[] =
    query.sort === 'newest' ? [{ createdAt: 'desc' }]
      : query.sort === 'rating' ? [{ ratingAvg: { sort: 'desc', nulls: 'last' } }, { ratingCount: 'desc' }]
      : query.sort === 'price_low' ? [{ priceFrom: { sort: 'asc', nulls: 'last' } }]
        : query.sort === 'price_high' ? [{ priceFrom: { sort: 'desc', nulls: 'last' } }]
          // "Featured": checked vendors first, then the ones with the fullest profile, then newest.
          : [{ verified: 'desc' }, { updatedAt: 'desc' }];

  if (query.sort === 'rating') {
    // A single 5-star review should not outrank a long record of 4.8s, so rank by a smoothed score: the average pulled towards a typical
    // 4.0 until a vendor has a handful of reviews. Vendors with no reviews come last.
    const all = await prisma.vendorProfile.findMany({ where, select: { slug: true, ratingAvg: true, ratingCount: true }, take: 2000 });
    const score = (v: { ratingAvg: number | null; ratingCount: number }) => (v.ratingAvg == null || v.ratingCount === 0 ? -1 : (v.ratingAvg * v.ratingCount + 4 * 3) / (v.ratingCount + 3));
    const ids = all.sort((x, y) => score(y) - score(x) || y.ratingCount - x.ratingCount || x.slug.localeCompare(y.slug)).slice((query.page - 1) * PAGE_SIZE, query.page * PAGE_SIZE).map((v) => v.slug);
    const cards = new Map((await prisma.vendorProfile.findMany({ where: { slug: { in: ids } }, select: CARD })).map((r) => [r.slug, r]));
    return { total: all.length, page: query.page, pageSize: PAGE_SIZE, vendors: ids.map((id) => toCard(cards.get(id)!)) };
  }

  const [total, rows] = await Promise.all([
    prisma.vendorProfile.count({ where }),
    prisma.vendorProfile.findMany({ where, orderBy: [...orderBy, { id: 'asc' }], skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE, select: CARD }),
  ]);
  return {
    total, page: query.page, pageSize: PAGE_SIZE,
    vendors: rows.map(toCard),
  };
}

type CardRow = Prisma.VendorProfileGetPayload<{ select: typeof CARD }>;
export const toCard = ({ categories, portfolio, ...v }: CardRow) => ({ ...v, categories: categories.map((c) => c.category), previewImageUrl: portfolio[0]?.imageUrl ?? null });

export async function getVendor(slug: string, pin?: string) {
  await requireMarketplace();
  return loadVendor({ slug, status: 'ACTIVE' }, pin);
}

/**
 * One vendor as the public page shows it. Public pages only ever ask for ACTIVE vendors; the owner's and an admin's
 * previews call this with their own filter, so a profile can be checked before it goes live.
 */
export async function loadVendor(where: Prisma.VendorProfileWhereInput, pin?: string) {
  const v = await prisma.vendorProfile.findFirst({
    where,
    select: {
      ...CARD, about: true, teamSize: true, languages: true, basePinCode: true, createdAt: true,
      portfolio: { select: { id: true, imageUrl: true, caption: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      packages: { where: { isActive: true }, select: { id: true, name: true, description: true, price: true, unit: true, includes: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
      areas: { select: { pinCode: true }, orderBy: { pinCode: 'asc' } },
    },
  });
  if (!v) throw HttpError.notFound('Vendor not found');
  const { categories, areas, basePinCode, ...rest } = v;
  const areaList = areas.map((a) => a.pinCode);
  return {
    vendor: {
      ...rest,
      categories: categories.map((c) => c.category),
      areas: areaList,
      sinceYear: v.createdAt.getFullYear(),
      /** Only when the visitor gave a pin code: does this vendor work there? */
      serves: pin ? areaList.some((a) => a === pin || a === pin.slice(0, 3)) || basePinCode === pin : null,
    },
  };
}
