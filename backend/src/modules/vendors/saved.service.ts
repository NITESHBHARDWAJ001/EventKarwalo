import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { CARD, toCard } from './public-vendors.service';

/** A person's shortlist of vendors. Private: only they can see it. */
export async function list(userId: string) {
  const rows = await prisma.savedVendor.findMany({
    where: { userId, vendor: { status: 'ACTIVE' } }, orderBy: { createdAt: 'desc' }, take: 200,
    select: { vendor: { select: CARD } },
  });
  return { vendors: rows.map((r) => toCard(r.vendor)) };
}

/** Just the slugs, so every card and profile can show a filled heart without loading the whole list. */
export async function slugs(userId: string) {
  const rows = await prisma.savedVendor.findMany({ where: { userId }, select: { vendor: { select: { slug: true } } } });
  return { slugs: rows.map((r) => r.vendor.slug) };
}

export async function save(userId: string, slug: string) {
  const v = await prisma.vendorProfile.findFirst({ where: { slug, status: 'ACTIVE' }, select: { id: true, ownerId: true } });
  if (!v) throw HttpError.notFound('Vendor not found');
  if (v.ownerId === userId) throw HttpError.badRequest('This is your own profile');
  await prisma.savedVendor.upsert({ where: { userId_vendorId: { userId, vendorId: v.id } }, update: {}, create: { userId, vendorId: v.id } });
}

export async function unsave(userId: string, slug: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { slug }, select: { id: true } });
  if (v) await prisma.savedVendor.deleteMany({ where: { userId, vendorId: v.id } });
}
