import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { CONTACT_MESSAGE, findContactDetails } from './contact-guard';
import { requireMarketplace } from './vendors.service';

const DAY = 86_400_000;
const IST_OFFSET = 5.5 * 3_600_000;
const MAX_AHEAD_DAYS = 548;
const MAX_CHANGES = 400;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const dayDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
/** The calendar day (in India) an instant falls on, as a midnight-UTC date: how availability is keyed. */
export const istDay = (d: Date) => dayDate(isoDay(new Date(d.getTime() + IST_OFFSET)));

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-20').refine((s) => !Number.isNaN(Date.parse(s)), 'Not a real date');
export const availabilitySchema = z.object({
  add: z.array(z.object({ date: dateStr, reason: z.string().trim().max(60).refine((v) => !findContactDetails(v), CONTACT_MESSAGE).nullable().optional() })).max(MAX_CHANGES).default([]),
  remove: z.array(dateStr).max(MAX_CHANGES).default([]),
});

async function vendorOf(userId: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true } });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  return v;
}

/** The vendor's own calendar: days they blocked, and days that already have a job. */
export async function getMine(userId: string, from?: string, to?: string) {
  await requireMarketplace();
  const v = await vendorOf(userId);
  const start = from ? dayDate(from) : istDay(new Date());
  const end = to ? dayDate(to) : new Date(start.getTime() + 120 * DAY);
  const [blocked, jobs] = await Promise.all([
    prisma.vendorUnavailableDate.findMany({ where: { vendorId: v.id, date: { gte: start, lte: end } }, orderBy: { date: 'asc' }, select: { date: true, reason: true } }),
    prisma.booking.findMany({ where: { vendorId: v.id, status: { in: ['CONFIRMED', 'PAID', 'AWAITING_PAYMENT', 'OFFERED'] }, eventDate: { gte: new Date(start.getTime() - IST_OFFSET), lte: new Date(end.getTime() + DAY) } }, orderBy: { eventDate: 'asc' }, select: { id: true, title: true, status: true, eventDate: true } }),
  ]);
  return {
    blocked: blocked.map((b) => ({ date: isoDay(b.date), reason: b.reason })),
    jobs: jobs.map((j) => ({ id: j.id, title: j.title, status: j.status, date: isoDay(istDay(j.eventDate)) })),
  };
}

export async function setMine(userId: string, input: z.infer<typeof availabilitySchema>) {
  await requireMarketplace();
  const v = await vendorOf(userId);
  const today = istDay(new Date());
  const limit = new Date(today.getTime() + MAX_AHEAD_DAYS * DAY);
  for (const a of input.add) {
    const d = dayDate(a.date);
    if (d < today) throw HttpError.badRequest(`${a.date} is in the past`);
    if (d > limit) throw HttpError.badRequest(`${a.date} is too far ahead: you can block up to ${Math.round(MAX_AHEAD_DAYS / 30)} months`);
  }
  await prisma.$transaction([
    prisma.vendorUnavailableDate.deleteMany({ where: { vendorId: v.id, date: { in: input.remove.map(dayDate) } } }),
    ...input.add.map((a) => prisma.vendorUnavailableDate.upsert({ where: { vendorId_date: { vendorId: v.id, date: dayDate(a.date) } }, update: { reason: a.reason ?? null }, create: { vendorId: v.id, date: dayDate(a.date), reason: a.reason ?? null } })),
  ]);
  await audit({ actorId: userId, action: 'vendor.availability_updated', entity: 'VendorProfile', entityId: v.id, metadata: { added: input.add.length, removed: input.remove.length } });
  return getMine(userId);
}

/** What a visitor may know: which days in a month this vendor is not free (blocked by them, or already booked and paid). */
export async function publicMonth(slug: string, month: string) {
  await requireMarketplace();
  if (!/^\d{4}-\d{2}$/.test(month)) throw HttpError.badRequest('Use a month like 2026-12');
  const v = await prisma.vendorProfile.findFirst({ where: { slug, status: 'ACTIVE' }, select: { id: true } });
  if (!v) throw HttpError.notFound('Vendor not found');
  const start = dayDate(`${month}-01`);
  const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const [blocked, booked] = await Promise.all([
    prisma.vendorUnavailableDate.findMany({ where: { vendorId: v.id, date: { gte: start, lt: next } }, select: { date: true } }),
    prisma.booking.findMany({ where: { vendorId: v.id, status: { in: ['CONFIRMED', 'PAID'] }, eventDate: { gte: new Date(start.getTime() - IST_OFFSET), lt: new Date(next.getTime() - IST_OFFSET) } }, select: { eventDate: true } }),
  ]);
  return { month, unavailable: [...new Set([...blocked.map((b) => isoDay(b.date)), ...booked.map((b) => isoDay(istDay(b.eventDate)))])].sort() };
}

/** Whether a vendor is free on the day of an event. Used to match requests and to answer a package request. */
export async function isFree(vendorId: string, when: Date) {
  const day = istDay(when);
  const [blocked, booked] = await Promise.all([
    prisma.vendorUnavailableDate.count({ where: { vendorId, date: day } }),
    prisma.booking.count({ where: { vendorId, status: { in: ['CONFIRMED', 'PAID'] }, eventDate: { gte: new Date(day.getTime() - IST_OFFSET), lt: new Date(day.getTime() + DAY - IST_OFFSET) } } }),
  ]);
  return blocked === 0 && booked === 0;
}
