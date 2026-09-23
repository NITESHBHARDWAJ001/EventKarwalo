import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { assigneesFor, setUserAssignees } from '../assignments/assignments.service';
import { findConflicts } from './schedule-conflicts';

export const SCHEDULE_ROLES = ['speaker', 'judge', 'host', 'volunteer'] as const;
export type ScheduleRole = (typeof SCHEDULE_ROLES)[number];

export const scheduleTimeSchema = z
  .object({
    startsAt: z.coerce.date().nullable(),
    endsAt: z.coerce.date().nullable(),
    location: z.string().trim().max(200).nullish().transform((v) => v || null),
  })
  .refine((v) => (v.startsAt === null) === (v.endsAt === null), { message: 'Set both a start and an end (or neither)', path: ['endsAt'] })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt, { message: 'End must be after the start', path: ['endsAt'] });

/** The schedule is the event's sub-events viewed by time, room and people. */
export async function getSchedule(eventId: string) {
  const items = await prisma.subEvent.findMany({
    where: { eventId },
    select: { id: true, parentId: true, kind: true, name: true, description: true, startsAt: true, endsAt: true, location: true, position: true },
    orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { position: 'asc' }],
  });
  const byRole = new Map<ScheduleRole, Awaited<ReturnType<typeof assigneesFor>>>();
  for (const role of SCHEDULE_ROLES) byRole.set(role, await assigneesFor(eventId, 'SUB_EVENT', items.map((i) => i.id), role));

  const people = new Map<string, string[]>();
  const enriched = items.map((it) => {
    const roles = Object.fromEntries(
      SCHEDULE_ROLES.map((r) => [r, (byRole.get(r)!.get(it.id) ?? []).map(({ id, name }) => ({ id, name }))]),
    ) as Record<ScheduleRole, { id: string; name: string }[]>;
    people.set(it.id, [...new Set(Object.values(roles).flat().map((p) => p.id))]);
    return { ...it, people: roles };
  });

  return { items: enriched, conflicts: findConflicts(items, people) };
}

async function getSubEvent(eventId: string, subEventId: string) {
  const s = await prisma.subEvent.findFirst({ where: { id: subEventId, eventId } });
  if (!s) throw HttpError.notFound('Item not found');
  return s;
}

export async function setSlot(
  actorId: string, orgId: string, eventId: string, subEventId: string, input: z.infer<typeof scheduleTimeSchema>,
) {
  await getSubEvent(eventId, subEventId);
  await prisma.subEvent.update({ where: { id: subEventId }, data: input });
  await audit({ actorId, orgId, eventId, action: 'schedule.updated', entity: 'subEvent', entityId: subEventId, metadata: { startsAt: input.startsAt, location: input.location } });
}

export async function setPeople(
  actorId: string, orgId: string, eventId: string, subEventId: string, role: ScheduleRole, userIds: string[],
) {
  await getSubEvent(eventId, subEventId);
  const diff = await setUserAssignees({ actorId, orgId, eventId, targetType: 'SUB_EVENT', targetId: subEventId, role, userIds });
  await audit({ actorId, orgId, eventId, action: 'schedule.people_changed', entity: 'subEvent', entityId: subEventId, metadata: { role, ...diff } });
}
