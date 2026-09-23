import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { PERMISSIONS } from '../permissions/permission-keys';
import { visibleEvents } from '../rbac/rbac.service';
import { audit } from '../audit/audit.service';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import type { EVENT_MODULE_FLAGS } from '../feature-flags/feature-flags.constants';
import type { CreateEventInput, SubEventInput, UpdateEventInput } from './events.schemas';

const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60);

export async function uniqueSlug(orgSlug: string, name: string, startsAt?: Date | null): Promise<string> {
  const year = (startsAt ?? new Date()).getFullYear();
  const base = slugify(`${orgSlug} ${name}`) || 'event';
  const candidate = base.includes(String(year)) ? base : `${base}-${year}`;
  let slug = candidate;
  for (let i = 2; await prisma.event.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${candidate}-${i}`;
  return slug;
}

export async function createEvent(actorId: string, orgId: string, input: CreateEventInput) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
  const { subEvents, ...data } = input;
  const slug = await uniqueSlug(org.slug, data.name, data.startsAt);

  const event = await prisma.event.create({
    data: {
      ...data,
      slug,
      orgId,
      createdById: actorId,
      subEvents: { create: subEvents.map((s, position) => ({ ...s, position })) },
    },
  });
  await audit({ actorId, orgId, eventId: event.id, action: 'event.created', entity: 'event', entityId: event.id, metadata: { name: event.name } });
  return event;
}

export async function listEvents(userId: string, orgId: string) {
  const scope = await visibleEvents(userId, PERMISSIONS.EVENT_VIEW, orgId);
  return prisma.event.findMany({
    where: { orgId, ...(scope === 'all' ? {} : { id: { in: scope } }) },
    include: { _count: { select: { subEvents: true } } },
    orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
  });
}

/** Loads an event only if it belongs to the org in the URL — the multi-tenancy check. */
export async function getEventInOrg(orgId: string, eventId: string) {
  const event = await prisma.event.findFirst({
    where: { id: eventId, orgId },
    include: { _count: { select: { subEvents: true } } },
  });
  if (!event) throw HttpError.notFound('Event not found');
  return event;
}

export async function updateEvent(actorId: string, orgId: string, eventId: string, input: UpdateEventInput) {
  const before = await getEventInOrg(orgId, eventId);
  const startsAt = input.startsAt === undefined ? before.startsAt : input.startsAt;
  const endsAt = input.endsAt === undefined ? before.endsAt : input.endsAt;
  if (startsAt && endsAt && endsAt < startsAt) throw HttpError.badRequest('End must be after start');

  const event = await prisma.event.update({ where: { id: eventId }, data: input });
  await audit({
    actorId, orgId, eventId, action: input.status && input.status !== before.status ? 'event.status_changed' : 'event.updated',
    entity: 'event', entityId: eventId,
    metadata: input.status && input.status !== before.status ? { from: before.status, to: input.status } : { fields: Object.keys(input) },
  });
  return event;
}

export async function deleteEvent(actorId: string, orgId: string, eventId: string) {
  const event = await getEventInOrg(orgId, eventId);
  await prisma.$transaction([
    prisma.event.delete({ where: { id: eventId } }),
    // Event-scoped config and assignments have no FK, so clean them up explicitly.
    prisma.featureFlag.deleteMany({ where: { level: 'EVENT', ownerId: eventId } }),
    prisma.themeConfig.deleteMany({ where: { level: 'EVENT', ownerId: eventId } }),
    prisma.userRoleAssignment.deleteMany({ where: { eventId } }),
    prisma.assignment.deleteMany({ where: { eventId } }),
  ]);
  await audit({ actorId, orgId, action: 'event.deleted', entity: 'event', entityId: eventId, metadata: { name: event.name } });
}

// ---------- sub-events ----------

export const listSubEvents = (eventId: string) =>
  prisma.subEvent.findMany({ where: { eventId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });

async function assertParent(eventId: string, parentId: string | null | undefined) {
  if (!parentId) return;
  const parent = await prisma.subEvent.findFirst({ where: { id: parentId, eventId }, select: { id: true } });
  if (!parent) throw HttpError.badRequest('Parent not found in this event');
}

export async function createSubEvent(actorId: string, orgId: string, eventId: string, input: SubEventInput) {
  await assertParent(eventId, input.parentId);
  const position = await prisma.subEvent.count({ where: { eventId, parentId: input.parentId ?? null } });
  const sub = await prisma.subEvent.create({ data: { ...input, parentId: input.parentId ?? null, eventId, position } });
  await audit({ actorId, orgId, eventId, action: 'subevent.created', entity: 'subEvent', entityId: sub.id, metadata: { name: sub.name, kind: sub.kind } });
  return sub;
}

async function getSubInEvent(eventId: string, subEventId: string) {
  const sub = await prisma.subEvent.findFirst({ where: { id: subEventId, eventId } });
  if (!sub) throw HttpError.notFound('Sub-event not found');
  return sub;
}

export async function updateSubEvent(
  actorId: string, orgId: string, eventId: string, subEventId: string, input: Partial<SubEventInput>,
) {
  await getSubInEvent(eventId, subEventId);
  if (input.parentId) {
    if (input.parentId === subEventId) throw HttpError.badRequest('An item cannot be its own parent');
    await assertParent(eventId, input.parentId);
  }
  const sub = await prisma.subEvent.update({ where: { id: subEventId }, data: input as Prisma.SubEventUncheckedUpdateInput });
  await audit({ actorId, orgId, eventId, action: 'subevent.updated', entity: 'subEvent', entityId: subEventId, metadata: { fields: Object.keys(input) } });
  return sub;
}

export async function deleteSubEvent(actorId: string, orgId: string, eventId: string, subEventId: string) {
  const sub = await getSubInEvent(eventId, subEventId);
  await prisma.$transaction([
    prisma.subEvent.delete({ where: { id: subEventId } }),
    prisma.userRoleAssignment.deleteMany({ where: { subEventId } }),
  ]);
  await audit({ actorId, orgId, eventId, action: 'subevent.deleted', entity: 'subEvent', entityId: subEventId, metadata: { name: sub.name } });
}

// ---------- modules (feature flags at event level) ----------

export const getEventFeatures = (orgId: string, eventId: string) => resolveFeatureFlags({ orgId, eventId });

export async function setEventFeatures(
  actorId: string, orgId: string, eventId: string, flags: Partial<Record<(typeof EVENT_MODULE_FLAGS)[number], boolean>>,
) {
  await prisma.$transaction(
    Object.entries(flags).map(([key, enabled]) =>
      prisma.featureFlag.upsert({
        where: { key_level_ownerId: { key, level: 'EVENT', ownerId: eventId } },
        update: { enabled },
        create: { key, level: 'EVENT', ownerId: eventId, enabled },
      }),
    ),
  );
  await audit({ actorId, orgId, eventId, action: 'event.modules_changed', entity: 'event', entityId: eventId, metadata: flags });
  return getEventFeatures(orgId, eventId);
}
