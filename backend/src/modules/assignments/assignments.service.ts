import type { AssignmentTarget } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';

export interface Assignee { id: string; name: string; email: string }

/** Users assigned to each target (by id), optionally for one role. */
export async function assigneesFor(
  eventId: string, targetType: AssignmentTarget, targetIds: string[], role?: string,
): Promise<Map<string, (Assignee & { role: string })[]>> {
  const map = new Map<string, (Assignee & { role: string })[]>();
  if (targetIds.length === 0) return map;
  const rows = await prisma.assignment.findMany({
    where: { eventId, targetType, targetId: { in: targetIds }, assigneeType: 'USER', ...(role !== undefined ? { role } : {}) },
    orderBy: { createdAt: 'asc' },
  });
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.assigneeId))] } },
    select: { id: true, name: true, email: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  for (const r of rows) {
    const u = byId.get(r.assigneeId);
    if (!u) continue;
    map.set(r.targetId, [...(map.get(r.targetId) ?? []), { ...u, role: r.role }]);
  }
  return map;
}

/** Ids of targets a user is assigned to — the basis of ASSIGNED_ONLY permission scope. */
export async function assignedTargetIds(userId: string, eventId: string, targetType: AssignmentTarget): Promise<string[]> {
  const rows = await prisma.assignment.findMany({
    where: { eventId, targetType, assigneeType: 'USER', assigneeId: userId }, select: { targetId: true },
  });
  return [...new Set(rows.map((r) => r.targetId))];
}

/** Ids come from the client, so verify every one is a member of the org. Call BEFORE writing anything. */
export async function assertOrgMembers(orgId: string, userIds: string[]) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  const members = await prisma.organizationMember.count({ where: { orgId, userId: { in: unique } } });
  if (members !== unique.length) throw HttpError.badRequest('Some people are not members of this organization');
}

/**
 * Replace the set of users holding `role` on a target. Only members of the organization can be assigned —
 * the ids come from the client, so they are verified here, never trusted.
 */
export async function setUserAssignees(opts: {
  actorId: string; orgId: string; eventId: string; targetType: AssignmentTarget; targetId: string; role: string; userIds: string[];
}) {
  const userIds = [...new Set(opts.userIds)];
  await assertOrgMembers(opts.orgId, userIds);
  const existing = await prisma.assignment.findMany({
    where: { eventId: opts.eventId, targetType: opts.targetType, targetId: opts.targetId, role: opts.role, assigneeType: 'USER' },
  });
  const have = new Set(existing.map((e) => e.assigneeId));
  const toRemove = existing.filter((e) => !userIds.includes(e.assigneeId)).map((e) => e.id);
  const toAdd = userIds.filter((id) => !have.has(id));

  await prisma.$transaction([
    prisma.assignment.deleteMany({ where: { id: { in: toRemove } } }),
    prisma.assignment.createMany({
      data: toAdd.map((assigneeId) => ({
        orgId: opts.orgId, eventId: opts.eventId, assigneeType: 'USER' as const, assigneeId,
        targetType: opts.targetType, targetId: opts.targetId, role: opts.role, createdById: opts.actorId,
      })),
    }),
  ]);
  return { added: toAdd, removed: existing.filter((e) => toRemove.includes(e.id)).map((e) => e.assigneeId) };
}

/** Org members who can be picked as assignees, with their role names in this event. */
export async function listAssignablePeople(orgId: string, eventId: string) {
  const members = await prisma.organizationMember.findMany({
    where: { orgId },
    include: {
      user: {
        select: {
          id: true, name: true, email: true, isActive: true,
          roleAssignments: { where: { orgId, OR: [{ eventId: null }, { eventId }] }, select: { role: { select: { name: true } } } },
        },
      },
    },
    orderBy: { user: { name: 'asc' } },
  });
  return members.filter((m) => m.user.isActive).map((m) => ({
    id: m.user.id, name: m.user.name, email: m.user.email, roles: [...new Set(m.user.roleAssignments.map((a) => a.role.name))],
  }));
}
