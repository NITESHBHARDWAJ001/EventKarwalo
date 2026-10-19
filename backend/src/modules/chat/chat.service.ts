import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { findContactDetails } from '../vendors/contact-guard';
import { forPair, publicPaymentStatus } from '../bookings/bookings.service';
import { inr, markReadByUrl, notifyNewMessage } from '../notifications/notifications.service';
import { isFree } from '../vendors/availability.service';

export const messageSchema = z.object({ body: z.string().trim().min(1, 'Write a message').max(2000) });
export const packageRequestSchema = z.object({
  vendorSlug: z.string().trim().min(1).max(60),
  packageId: z.string().max(40),
  eventDate: z.coerce.date().refine((d) => d.getTime() >= Date.now() + 86_400_000, 'The event must be at least a day away'),
  guests: z.number().int().min(1).max(100_000).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});
const UNIT_TEXT = { PER_EVENT: 'per event', PER_HOUR: 'per hour', PER_DAY: 'per day', PER_PERSON: 'per person', PER_PLATE: 'per plate' } as const;

export const startSchema = z.object({ vendorSlug: z.string().trim().min(1).max(60), message: messageSchema.shape.body.optional() });

const CONTACT_REFUSAL = 'This message looks like it shares contact details (a phone number, email, link, social handle or payment detail). To keep you both protected, chat, quotes and payment stay on Event Karwalo. Please remove it and send again.';
/** Repeated attempts are logged for the platform admin. */
const STRIKE_WINDOW_MS = 7 * 86_400_000;
const STRIKES_BEFORE_ALERT = 3;

type Role = 'customer' | 'vendor';

/** Which side of the thread the user is, or 404 (a thread is invisible to anyone else). */
async function access(userId: string, conversationId: string) {
  const c = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { vendor: { select: { id: true, ownerId: true, businessName: true, slug: true, logoUrl: true, status: true } }, customer: { select: { id: true, name: true } } },
  });
  if (!c) throw HttpError.notFound();
  const role: Role | null = c.customerId === userId ? 'customer' : c.vendor.ownerId === userId ? 'vendor' : null;
  if (!role) throw HttpError.notFound();
  return { c, role };
}

async function refuseContactDetails(userId: string, vendorId: string, body: string) {
  const kind = findContactDetails(body);
  if (!kind) return;
  await prisma.contactFlag.create({ data: { userId, vendorId, kind, excerpt: body.slice(0, 200) } });
  const recent = await prisma.contactFlag.count({ where: { userId, createdAt: { gte: new Date(Date.now() - STRIKE_WINDOW_MS) } } });
  if (recent === STRIKES_BEFORE_ALERT) {
    await audit({ actorId: userId, action: 'chat.contact_strikes', entity: 'VendorProfile', entityId: vendorId, metadata: { strikes: recent, windowDays: 7 } });
  }
  throw new HttpError(400, CONTACT_REFUSAL, 'CONTACT_DETAILS');
}

async function postMessage(userId: string, conversationId: string, role: Role, body: string) {
  const now = new Date();
  const [message] = await prisma.$transaction([
    prisma.message.create({ data: { conversationId, senderId: userId, body }, select: { id: true, senderId: true, body: true, createdAt: true } }),
    // Sending counts as having read everything up to now.
    prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now, ...(role === 'customer' ? { customerReadAt: now } : { vendorReadAt: now }) } }),
  ]);
  return message;
}

/** Customer opens (or reopens) a thread with a vendor, optionally with a first message. */
export async function start(userId: string, input: z.infer<typeof startSchema>) {
  const vendor = await prisma.vendorProfile.findFirst({ where: { slug: input.vendorSlug, status: 'ACTIVE' }, select: { id: true, ownerId: true } });
  const sender = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  if (!vendor) throw HttpError.notFound('Vendor not found');
  if (vendor.ownerId === userId) throw HttpError.badRequest('This is your own profile');
  if (input.message) await refuseContactDetails(userId, vendor.id, input.message);
  const c = await prisma.conversation.upsert({
    where: { vendorId_customerId: { vendorId: vendor.id, customerId: userId } },
    update: {}, create: { vendorId: vendor.id, customerId: userId },
  });
  if (input.message) {
    await postMessage(userId, c.id, 'customer', input.message);
    await notifyNewMessage(vendor.ownerId, `/vendor/messages/${c.id}`, sender?.name ?? 'a customer');
  }
  await audit({ actorId: userId, action: 'chat.started', entity: 'Conversation', entityId: c.id });
  return { id: c.id };
}

const listInclude = {
  vendor: { select: { businessName: true, slug: true, logoUrl: true } },
  customer: { select: { name: true } },
  messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, senderId: true, createdAt: true } },
} satisfies Prisma.ConversationInclude;

/** My threads: as a customer, or (as=vendor) the ones addressed to my vendor profile. Unread = last message is from the other side and newer than my read marker. */
export async function list(userId: string, as: Role) {
  const where: Prisma.ConversationWhereInput = as === 'customer' ? { customerId: userId } : { vendor: { ownerId: userId } };
  const rows = await prisma.conversation.findMany({ where, orderBy: { lastMessageAt: 'desc' }, take: 100, include: listInclude });
  return {
    conversations: rows.map((c) => {
      const last = c.messages[0] ?? null;
      const readAt = as === 'customer' ? c.customerReadAt : c.vendorReadAt;
      return {
        id: c.id,
        with: as === 'customer' ? { name: c.vendor.businessName, logoUrl: c.vendor.logoUrl, slug: c.vendor.slug } : { name: c.customer.name, logoUrl: null, slug: null },
        last: last && { body: last.body.slice(0, 120), mine: last.senderId === userId, at: last.createdAt },
        unread: Boolean(last && last.senderId !== userId && (!readAt || last.createdAt > readAt)),
        lastMessageAt: c.lastMessageAt,
      };
    }),
  };
}

export async function unreadCount(userId: string) {
  const [asCustomer, asVendor] = await Promise.all([list(userId, 'customer'), list(userId, 'vendor')]);
  return { customer: asCustomer.conversations.filter((c) => c.unread).length, vendor: asVendor.conversations.filter((c) => c.unread).length };
}

/** The thread and its messages. `after` (a message id) returns only newer ones, for cheap polling. Opening it marks it read. */
export async function open(userId: string, conversationId: string, after?: string) {
  const { c, role } = await access(userId, conversationId);
  const cursor = after ? await prisma.message.findFirst({ where: { id: after, conversationId }, select: { createdAt: true } }) : null;
  const messages = await prisma.message.findMany({
    where: { conversationId, ...(cursor ? { createdAt: { gt: cursor.createdAt } } : {}) },
    orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, senderId: true, body: true, createdAt: true },
  });
  const now = new Date();
  await prisma.conversation.update({ where: { id: c.id }, data: role === 'customer' ? { customerReadAt: now } : { vendorReadAt: now } });
  await markReadByUrl(userId, role === 'customer' ? `/messages/${c.id}` : `/vendor/messages/${c.id}`);
  return {
    id: c.id, role,
    with: role === 'customer' ? { name: c.vendor.businessName, logoUrl: c.vendor.logoUrl, slug: c.vendor.status === 'ACTIVE' ? c.vendor.slug : null } : { name: c.customer.name, logoUrl: null, slug: null },
    closed: c.vendor.status === 'BLOCKED',
    bookings: await forPair(userId, c.vendor.id, c.customerId, role),
    payments: await publicPaymentStatus(),
    messages: messages.map((m) => ({ ...m, mine: m.senderId === userId })).map(({ senderId: _s, ...m }) => m),
  };
}

export async function send(userId: string, conversationId: string, input: z.infer<typeof messageSchema>) {
  const { c, role } = await access(userId, conversationId);
  if (c.vendor.status === 'BLOCKED') throw HttpError.forbidden('This conversation is closed');
  await refuseContactDetails(userId, c.vendor.id, input.body);
  const m = await postMessage(userId, c.id, role, input.body);
  await notifyNewMessage(role === 'customer' ? c.vendor.ownerId : c.customerId, role === 'customer' ? `/vendor/messages/${c.id}` : `/messages/${c.id}`, role === 'customer' ? c.customer.name : c.vendor.businessName);
  return { message: { id: m.id, body: m.body, createdAt: m.createdAt, mine: true } };
}


/**
 * "I'd like this package on this date": opens the chat with a clear first message so the vendor can answer with an offer.
 * The vendor is asked only if they are free that day; the price shown is the package's own price, not a promise of the final one.
 */
export async function requestPackage(userId: string, input: z.infer<typeof packageRequestSchema>) {
  const vendor = await prisma.vendorProfile.findFirst({ where: { slug: input.vendorSlug, status: 'ACTIVE' }, select: { id: true, ownerId: true, businessName: true } });
  if (!vendor) throw HttpError.notFound('Vendor not found');
  if (vendor.ownerId === userId) throw HttpError.badRequest('This is your own profile');
  const pkg = await prisma.vendorPackage.findFirst({ where: { id: input.packageId, vendorId: vendor.id, isActive: true } });
  if (!pkg) throw HttpError.notFound('That package is not available');
  if (!(await isFree(vendor.id, input.eventDate))) throw HttpError.conflict(`${vendor.businessName} is not available on that date. Try another day, or message them.`);
  if (input.note) await refuseContactDetails(userId, vendor.id, input.note);
  const sender = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
  const date = input.eventDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const body = `Hi! I'd like to book your "${pkg.name}" package (${inr(pkg.price)} ${UNIT_TEXT[pkg.unit]}) for ${date}${input.guests ? `, for about ${input.guests} guests` : ''}.${input.note ? ` ${input.note}` : ''} Is that date free, and can you send me an offer?`;
  const c = await prisma.conversation.upsert({ where: { vendorId_customerId: { vendorId: vendor.id, customerId: userId } }, update: {}, create: { vendorId: vendor.id, customerId: userId } });
  await postMessage(userId, c.id, 'customer', body);
  await notifyNewMessage(vendor.ownerId, `/vendor/messages/${c.id}`, sender?.name ?? 'a customer');
  await audit({ actorId: userId, action: 'chat.package_requested', entity: 'Conversation', entityId: c.id, metadata: { packageId: pkg.id } });
  return { id: c.id };
}
