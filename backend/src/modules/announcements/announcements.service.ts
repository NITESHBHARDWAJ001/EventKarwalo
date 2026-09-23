import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { assignedTargetIds } from '../assignments/assignments.service';
import { audienceMatches, isLive } from './audience';

export const announcementSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    content: z.string().trim().min(2).max(5000),
    priority: z.enum(['NORMAL', 'IMPORTANT', 'URGENT']).default('NORMAL'),
    audience: z.enum(['EVERYONE', 'PARTICIPANTS', 'VOLUNTEERS', 'JUDGES', 'SPEAKERS', 'SUB_EVENT']).default('EVERYONE'),
    subEventId: z.string().nullish(),
    isPublic: z.boolean().default(false),
    expiresAt: z.coerce.date().nullish(),
  })
  .refine((v) => v.audience !== 'SUB_EVENT' || Boolean(v.subEventId), { message: 'Choose which sub-event to address', path: ['subEventId'] });
export type AnnouncementInput = z.infer<typeof announcementSchema>;

async function assertSubEvent(eventId: string, subEventId: string | null | undefined) {
  if (subEventId && !(await prisma.subEvent.findFirst({ where: { id: subEventId, eventId }, select: { id: true } }))) {
    throw HttpError.badRequest('Sub-event not found in this event');
  }
}

async function get(eventId: string, id: string) {
  const a = await prisma.announcement.findFirst({ where: { id, eventId } });
  if (!a) throw HttpError.notFound('Announcement not found');
  return a;
}

/**
 * Staff (anyone who can manage announcements) see everything including drafts and expired ones.
 * Everyone else sees only live announcements addressed to them.
 */
export async function listAnnouncements(userId: string, eventId: string, staff: boolean) {
  const all = await prisma.announcement.findMany({
    where: { eventId },
    orderBy: [{ publishedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
    take: 200,
  });
  if (staff) return all;

  const roles = await prisma.userRoleAssignment.findMany({
    where: { userId, OR: [{ eventId: null }, { eventId }] }, select: { role: { select: { key: true } } },
  });
  const roleKeys = roles.map((r) => r.role.key).filter((k): k is string => Boolean(k));
  const subEventIds = await assignedTargetIds(userId, eventId, 'SUB_EVENT');
  return all.filter((a) => isLive(a) && audienceMatches(a, roleKeys, subEventIds));
}

export async function createAnnouncement(actorId: string, orgId: string, eventId: string, input: AnnouncementInput) {
  await assertSubEvent(eventId, input.subEventId);
  const a = await prisma.announcement.create({
    data: { ...input, subEventId: input.audience === 'SUB_EVENT' ? input.subEventId! : null, orgId, eventId, createdById: actorId },
  });
  await audit({ actorId, orgId, eventId, action: 'announcement.created', entity: 'announcement', entityId: a.id, metadata: { title: a.title } });
  return a;
}

export async function updateAnnouncement(actorId: string, orgId: string, eventId: string, id: string, input: AnnouncementInput) {
  await get(eventId, id);
  await assertSubEvent(eventId, input.subEventId);
  const a = await prisma.announcement.update({
    where: { id }, data: { ...input, subEventId: input.audience === 'SUB_EVENT' ? input.subEventId! : null },
  });
  await audit({ actorId, orgId, eventId, action: 'announcement.updated', entity: 'announcement', entityId: id });
  return a;
}

/** publishAt in the future schedules it; omitted = publish now. */
export async function publishAnnouncement(actorId: string, orgId: string, eventId: string, id: string, publishAt?: Date) {
  await get(eventId, id);
  const when = publishAt ?? new Date();
  const a = await prisma.announcement.update({ where: { id }, data: { publishedAt: when } });
  await audit({ actorId, orgId, eventId, action: 'announcement.published', entity: 'announcement', entityId: id, metadata: { publishedAt: when.toISOString() } });
  return a;
}

export async function unpublishAnnouncement(actorId: string, orgId: string, eventId: string, id: string) {
  await get(eventId, id);
  const a = await prisma.announcement.update({ where: { id }, data: { publishedAt: null } });
  await audit({ actorId, orgId, eventId, action: 'announcement.unpublished', entity: 'announcement', entityId: id });
  return a;
}

export async function deleteAnnouncement(actorId: string, orgId: string, eventId: string, id: string) {
  const a = await get(eventId, id);
  await prisma.announcement.delete({ where: { id } });
  await audit({ actorId, orgId, eventId, action: 'announcement.deleted', entity: 'announcement', entityId: id, metadata: { title: a.title } });
}
