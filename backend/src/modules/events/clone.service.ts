import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { uniqueSlug } from './events.service';

export interface CloneInput {
  name: string;
  startsAt?: Date | null;
  endsAt?: Date | null;
}

/**
 * Clones an event's STRUCTURE for reuse next year: sub-events, forms, collections, tasks (as unassigned
 * templates), theme and module configuration, and the public page's content.
 *
 * Deliberately NOT copied — anything that belongs to one running of the event, not the event's shape:
 * participants (form submissions / records), attendance, QR passes, certificates, announcements, audit history.
 */
export async function cloneEvent(actorId: string, orgId: string, sourceEventId: string, input: CloneInput) {
  const [source, org] = await Promise.all([
    prisma.event.findFirst({ where: { id: sourceEventId, orgId } }),
    prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { slug: true } }),
  ]);
  if (!source) throw HttpError.notFound('Event not found');

  const slug = await uniqueSlug(org.slug, input.name, input.startsAt);

  // Strip form/config references that point at the OLD event's rows (new forms get new ids, and none are
  // published yet, so registration/feedback fall back to "no form" until the organizer publishes one).
  const sourceConfig = (source.publicConfig ?? {}) as Record<string, unknown>;
  const publicConfig: Record<string, unknown> = { ...sourceConfig };
  for (const key of ['registration', 'feedback'] as const) {
    const section = sourceConfig[key];
    if (section && typeof section === 'object') publicConfig[key] = { ...(section as Record<string, unknown>), formId: null };
  }

  const clone = await prisma.$transaction(async (tx) => {
    const event = await tx.event.create({
      data: {
        orgId, slug, name: input.name, category: source.category, description: source.description,
        location: source.location, expectedParticipants: source.expectedParticipants,
        startsAt: input.startsAt ?? null, endsAt: input.endsAt ?? null, coverImageUrl: source.coverImageUrl,
        publicConfig: publicConfig as Prisma.InputJsonValue, status: 'DRAFT', createdById: actorId, clonedFromId: source.id,
      },
    });

    // Sub-events: create parents before children so `parentId` can be remapped. `position` in the source
    // already gives a safe topological order (a child is always added after its parent).
    const subEvents = await tx.subEvent.findMany({ where: { eventId: source.id }, orderBy: { position: 'asc' } });
    const subEventIdMap = new Map<string, string>();
    for (const s of subEvents) {
      const created = await tx.subEvent.create({
        data: {
          eventId: event.id, kind: s.kind, name: s.name, description: s.description, location: s.location,
          position: s.position, parentId: s.parentId ? (subEventIdMap.get(s.parentId) ?? null) : null,
          // Times are cleared: the whole point of "structure" is that it still needs scheduling for its new dates.
        },
      });
      subEventIdMap.set(s.id, created.id);
    }

    const forms = await tx.form.findMany({ where: { eventId: source.id } });
    for (const f of forms) {
      await tx.form.create({
        data: {
          orgId, eventId: event.id, name: f.name, description: f.description, purpose: f.purpose,
          definition: f.definition as Prisma.InputJsonValue, status: 'DRAFT', createdById: actorId,
        },
      });
    }

    const collections = await tx.collection.findMany({ where: { eventId: source.id } });
    for (const c of collections) {
      await tx.collection.create({ data: { orgId, eventId: event.id, name: c.name, key: c.key, description: c.description, fields: c.fields as Prisma.InputJsonValue } });
    }

    const tasks = await tx.task.findMany({ where: { eventId: source.id } });
    for (const t of tasks) {
      await tx.task.create({
        data: {
          orgId, eventId: event.id, title: t.title, description: t.description, priority: t.priority,
          status: 'TODO', subEventId: t.subEventId ? (subEventIdMap.get(t.subEventId) ?? null) : null, createdById: actorId,
        },
      });
    }

    const theme = await tx.themeConfig.findFirst({ where: { level: 'EVENT', ownerId: source.id } });
    if (theme) await tx.themeConfig.create({ data: { level: 'EVENT', ownerId: event.id, tokens: theme.tokens as Prisma.InputJsonValue } });

    const flags = await tx.featureFlag.findMany({ where: { level: 'EVENT', ownerId: source.id } });
    if (flags.length) await tx.featureFlag.createMany({ data: flags.map((f) => ({ key: f.key, level: 'EVENT' as const, ownerId: event.id, enabled: f.enabled })) });

    return { event, counts: { subEvents: subEvents.length, forms: forms.length, collections: collections.length, tasks: tasks.length } };
  });

  await audit({
    actorId, orgId, eventId: clone.event.id, action: 'event.cloned', entity: 'event', entityId: clone.event.id,
    metadata: { clonedFrom: source.id, clonedFromName: source.name, ...clone.counts },
  });
  return clone.event;
}
