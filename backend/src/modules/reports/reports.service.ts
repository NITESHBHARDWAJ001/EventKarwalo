import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { notify, notifyMany, platformAdminIds } from '../notifications/notifications.service';
import { adminSetHidden } from '../reviews/reviews.service';

export const REPORT_REASONS = ['OFF_PLATFORM', 'FAKE', 'ABUSIVE', 'SPAM', 'UNSAFE', 'OTHER'] as const;
export const REASON_LABEL: Record<(typeof REPORT_REASONS)[number], string> = {
  OFF_PLATFORM: 'Asked to deal or pay outside Event Karwalo', FAKE: 'Fake or misleading', ABUSIVE: 'Abusive or offensive', SPAM: 'Spam', UNSAFE: 'Unsafe or fraudulent', OTHER: 'Something else',
};

export const reportSchema = z.object({
  targetType: z.enum(['VENDOR', 'REQUIREMENT', 'REVIEW', 'CONVERSATION']),
  /** A vendor's public slug, or the id of the request, review or conversation. */
  target: z.string().trim().min(1).max(80),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).nullable().optional(),
});

/** Resolves what is being reported and confirms the reporter may see it (so nobody can probe for private ids). */
async function resolveTarget(userId: string, input: z.infer<typeof reportSchema>): Promise<string> {
  switch (input.targetType) {
    case 'VENDOR': {
      const v = await prisma.vendorProfile.findFirst({ where: { slug: input.target, status: 'ACTIVE' }, select: { id: true, ownerId: true } });
      if (!v) throw HttpError.notFound('Vendor not found');
      if (v.ownerId === userId) throw HttpError.badRequest('This is your own profile');
      return v.id;
    }
    case 'REVIEW': {
      const r = await prisma.review.findFirst({ where: { id: input.target, hidden: false, vendor: { status: 'ACTIVE' } }, select: { id: true, customerId: true } });
      if (!r) throw HttpError.notFound('Review not found');
      if (r.customerId === userId) throw HttpError.badRequest('This is your own review');
      return r.id;
    }
    case 'CONVERSATION': {
      const c = await prisma.conversation.findFirst({ where: { id: input.target, OR: [{ customerId: userId }, { vendor: { ownerId: userId } }] }, select: { id: true } });
      if (!c) throw HttpError.notFound('Conversation not found');
      return c.id;
    }
    case 'REQUIREMENT': {
      // A vendor can report a request they were matched with; the poster cannot report their own.
      const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true } });
      const r = await prisma.serviceRequirement.findFirst({ where: { id: input.target, posterId: { not: userId }, ...(v ? { OR: [{ bids: { some: { vendorId: v.id } } }, { status: 'OPEN' }] } : { id: '-' }) }, select: { id: true } });
      if (!r) throw HttpError.notFound('Request not found');
      return r.id;
    }
  }
}

export async function create(userId: string, input: z.infer<typeof reportSchema>) {
  const targetId = await resolveTarget(userId, input);
  const existing = await prisma.report.findFirst({ where: { reporterId: userId, targetType: input.targetType, targetId, status: 'OPEN' }, select: { id: true } });
  if (existing) throw HttpError.conflict('You have already reported this. The team will look at it soon.');
  const r = await prisma.report.create({ data: { reporterId: userId, targetType: input.targetType, targetId, reason: input.reason, details: input.details || null }, select: { id: true } });
  await audit({ actorId: userId, action: 'report.created', entity: 'Report', entityId: r.id, metadata: { type: input.targetType, reason: input.reason } });
  await notifyMany(await platformAdminIds(), { type: 'ADMIN_REPORT', title: `New report: ${REASON_LABEL[input.reason]}`, body: `About a ${input.targetType.toLowerCase()}. Open the Marketplace page, Reports tab.`, email: true });
  return { id: r.id };
}

// ------------------------------------------------------------------ platform admin

export async function adminList(status?: 'OPEN' | 'RESOLVED' | 'DISMISSED') {
  const rows = await prisma.report.findMany({ where: status ? { status } : {}, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: 200, include: { reporter: { select: { name: true } } } });
  return {
    reports: rows.map((r) => ({
      id: r.id, targetType: r.targetType, targetId: r.targetId, reason: r.reason, reasonLabel: REASON_LABEL[r.reason as keyof typeof REASON_LABEL] ?? r.reason,
      details: r.details, status: r.status, resolutionNote: r.resolutionNote, createdAt: r.createdAt, resolvedAt: r.resolvedAt, reporter: r.reporter.name,
    })),
  };
}

/** What the team needs to judge a report: the thing itself (and, for a chat, its recent messages: readable only through a report). */
export async function adminContext(id: string) {
  const r = await prisma.report.findUnique({ where: { id } });
  if (!r) throw HttpError.notFound();
  if (r.targetType === 'VENDOR') {
    const v = await prisma.vendorProfile.findUnique({ where: { id: r.targetId }, select: { id: true, businessName: true, slug: true, status: true, tagline: true, about: true, owner: { select: { name: true } } } });
    return { kind: 'VENDOR' as const, vendor: v };
  }
  if (r.targetType === 'REVIEW') {
    const v = await prisma.review.findUnique({ where: { id: r.targetId }, select: { id: true, rating: true, comment: true, vendorReply: true, hidden: true, vendor: { select: { businessName: true } }, customer: { select: { name: true } } } });
    return { kind: 'REVIEW' as const, review: v && { id: v.id, rating: v.rating, comment: v.comment, vendorReply: v.vendorReply, hidden: v.hidden, vendor: v.vendor.businessName, author: v.customer.name } };
  }
  if (r.targetType === 'REQUIREMENT') {
    const q = await prisma.serviceRequirement.findUnique({ where: { id: r.targetId }, select: { id: true, title: true, details: true, status: true, pinCode: true, poster: { select: { name: true } } } });
    return { kind: 'REQUIREMENT' as const, requirement: q && { id: q.id, title: q.title, details: q.details, status: q.status, pinCode: q.pinCode, poster: q.poster.name } };
  }
  const msgs = await prisma.message.findMany({ where: { conversationId: r.targetId }, orderBy: { createdAt: 'desc' }, take: 30, select: { body: true, createdAt: true, sender: { select: { name: true } } } });
  await audit({ action: 'report.chat_viewed', entity: 'Report', entityId: id });
  return { kind: 'CONVERSATION' as const, messages: msgs.reverse().map((m) => ({ from: m.sender.name, body: m.body, at: m.createdAt })) };
}

export const resolveSchema = z.object({
  outcome: z.enum(['RESOLVED', 'DISMISSED']),
  note: z.string().trim().max(500).nullable().optional(),
  /** Optionally act on what was reported at the same time. */
  action: z.enum(['NONE', 'HIDE_VENDOR', 'BLOCK_VENDOR', 'HIDE_REVIEW', 'CLOSE_REQUEST']).default('NONE'),
});

export async function adminResolve(adminId: string, id: string, input: z.infer<typeof resolveSchema>) {
  const r = await prisma.report.findUnique({ where: { id } });
  if (!r) throw HttpError.notFound();
  if (r.status !== 'OPEN') throw HttpError.conflict('This report is already closed');
  const note = input.note ?? null;
  if (input.action !== 'NONE' && !note) throw HttpError.badRequest('Say why, so the person affected can be told');

  if (input.action === 'HIDE_VENDOR' || input.action === 'BLOCK_VENDOR') {
    const vendorId = r.targetType === 'VENDOR' ? r.targetId : null;
    if (!vendorId) throw HttpError.badRequest('This report is not about a vendor');
    const v = await prisma.vendorProfile.update({ where: { id: vendorId }, data: { status: input.action === 'BLOCK_VENDOR' ? 'BLOCKED' : 'SUSPENDED', statusNote: note }, select: { ownerId: true } });
    await notify(v.ownerId, { type: 'VENDOR_STATUS', title: input.action === 'BLOCK_VENDOR' ? 'Your vendor profile has been blocked' : 'Your vendor profile has been hidden', body: note, url: '/vendor', email: true });
  } else if (input.action === 'HIDE_REVIEW') {
    if (r.targetType !== 'REVIEW') throw HttpError.badRequest('This report is not about a review');
    await adminSetHidden(adminId, r.targetId, { hidden: true, reason: note });
  } else if (input.action === 'CLOSE_REQUEST') {
    if (r.targetType !== 'REQUIREMENT') throw HttpError.badRequest('This report is not about a request');
    await closeRequestAsAdmin(adminId, r.targetId, note!);
  }
  await prisma.report.update({ where: { id }, data: { status: input.outcome, resolvedById: adminId, resolutionNote: note, resolvedAt: new Date() } });
  await audit({ actorId: adminId, action: `report.${input.outcome.toLowerCase()}`, entity: 'Report', entityId: id, metadata: { action: input.action } });
  await notify(r.reporterId, { type: 'REPORT_REVIEWED', title: 'We looked at your report', body: input.outcome === 'RESOLVED' ? 'Thank you. We have taken action.' : 'Thank you. We found no rule broken this time.', url: '/notifications' });
}

/** An admin closing a request that breaks the rules; its bidders and the poster are told. */
export async function closeRequestAsAdmin(adminId: string, requirementId: string, reason: string) {
  const r = await prisma.serviceRequirement.findUnique({ where: { id: requirementId }, select: { id: true, title: true, status: true, posterId: true, bids: { where: { status: 'ACTIVE' }, select: { vendor: { select: { ownerId: true } } } } } });
  if (!r) throw HttpError.notFound();
  if (r.status !== 'OPEN') throw HttpError.conflict(`This request is already ${r.status.toLowerCase()}`);
  await prisma.$transaction([
    prisma.serviceRequirement.update({ where: { id: requirementId }, data: { status: 'CLOSED' } }),
    prisma.bid.updateMany({ where: { requirementId, status: 'ACTIVE' }, data: { status: 'REJECTED' } }),
  ]);
  await audit({ actorId: adminId, action: 'requirement.closed_by_admin', entity: 'ServiceRequirement', entityId: requirementId, metadata: { reason } });
  await notify(r.posterId, { type: 'REQUEST_REMOVED', title: `Your request was closed: ${r.title}`, body: reason, url: `/requests/${requirementId}`, email: true });
  await notifyMany(r.bids.map((b) => b.vendor.ownerId), { type: 'REQUEST_CLOSED', title: `A request you bid on was closed: ${r.title}`, url: `/vendor/leads/${requirementId}` });
}
