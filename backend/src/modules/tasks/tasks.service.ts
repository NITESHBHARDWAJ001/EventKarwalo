import { Prisma, type TaskPriority, type TaskStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { assertOrgMembers, assignedTargetIds, assigneesFor, setUserAssignees } from '../assignments/assignments.service';

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);

// Fields WITHOUT defaults. Defaults live only on the create schema: in Zod 4, `.partial()` still applies
// defaults, which would silently reset priority/status on every PATCH.
const taskFields = {
  title: z.string().trim().min(2).max(200),
  description: optionalText(5000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
  status: z.enum(['TODO', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED']),
  dueAt: z.coerce.date().nullish(),
  subEventId: z.string().nullish(),
};
export const taskInputSchema = z.object({
  ...taskFields,
  priority: taskFields.priority.default('MEDIUM'),
  status: taskFields.status.default('TODO'),
  assigneeIds: z.array(z.string()).max(20).default([]),
});
export const taskPatchSchema = z.object(taskFields).partial();
export type TaskInput = z.infer<typeof taskInputSchema>;
export type TaskPatch = z.infer<typeof taskPatchSchema>;

export interface TaskQuery {
  status?: TaskStatus;
  priority?: TaskPriority;
  q?: string;
  /** Only tasks assigned to the requesting user. */
  mine: boolean;
  /** ASSIGNED_ONLY scope: the user may not see anything else, whatever they ask for. */
  assignedOnly: boolean;
}

async function assertSubEvent(eventId: string, subEventId: string | null | undefined) {
  if (!subEventId) return;
  if (!(await prisma.subEvent.findFirst({ where: { id: subEventId, eventId }, select: { id: true } }))) {
    throw HttpError.badRequest('Sub-event not found in this event');
  }
}

async function withAssignees<T extends { id: string }>(eventId: string, tasks: T[]) {
  const map = await assigneesFor(eventId, 'TASK', tasks.map((t) => t.id));
  return tasks.map((t) => ({ ...t, assignees: (map.get(t.id) ?? []).map(({ id, name, email }) => ({ id, name, email })) }));
}

export async function listTasks(userId: string, eventId: string, q: TaskQuery) {
  const where: Prisma.TaskWhereInput = { eventId };
  if (q.assignedOnly || q.mine) where.id = { in: await assignedTargetIds(userId, eventId, 'TASK') };
  if (q.status) where.status = q.status;
  if (q.priority) where.priority = q.priority;
  if (q.q) where.OR = [{ title: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }];

  const tasks = await prisma.task.findMany({
    where,
    include: { subEvent: { select: { id: true, name: true } } },
    orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
    take: 500,
  });
  return withAssignees(eventId, tasks);
}

export async function getTask(eventId: string, taskId: string) {
  const t = await prisma.task.findFirst({ where: { id: taskId, eventId }, include: { subEvent: { select: { id: true, name: true } } } });
  if (!t) throw HttpError.notFound('Task not found');
  return (await withAssignees(eventId, [t]))[0]!;
}

export async function createTask(actorId: string, orgId: string, eventId: string, input: TaskInput) {
  // Validate everything up front: a rejected request must not leave a half-created task behind.
  await assertSubEvent(eventId, input.subEventId);
  await assertOrgMembers(orgId, input.assigneeIds);
  const { assigneeIds, ...data } = input;
  const task = await prisma.task.create({
    data: {
      ...data, subEventId: data.subEventId ?? null, orgId, eventId, createdById: actorId,
      completedAt: data.status === 'COMPLETED' ? new Date() : null,
    },
  });
  if (assigneeIds.length) await setUserAssignees({ actorId, orgId, eventId, targetType: 'TASK', targetId: task.id, role: '', userIds: assigneeIds });
  await audit({ actorId, orgId, eventId, action: 'task.created', entity: 'task', entityId: task.id, metadata: { title: task.title } });
  return getTask(eventId, task.id);
}

export async function updateTask(
  actorId: string, orgId: string, eventId: string, taskId: string, patch: TaskPatch, opts: { assignedOnly: boolean },
) {
  const before = await getTask(eventId, taskId);

  if (opts.assignedOnly) {
    // ASSIGNED_ONLY: must be one of the assignees, and may only move the task through its statuses.
    if (!before.assignees.some((a) => a.id === actorId)) throw HttpError.forbidden('This task is not assigned to you');
    const extra = Object.keys(patch).filter((k) => k !== 'status');
    if (extra.length) throw HttpError.forbidden('You can only change the status of your own tasks');
  }
  if (patch.subEventId !== undefined) await assertSubEvent(eventId, patch.subEventId);

  const data: Prisma.TaskUncheckedUpdateInput = { ...patch };
  if (patch.status && patch.status !== before.status) data.completedAt = patch.status === 'COMPLETED' ? new Date() : null;

  await prisma.task.update({ where: { id: taskId }, data });
  await audit({
    actorId, orgId, eventId, action: patch.status && patch.status !== before.status ? 'task.status_changed' : 'task.updated',
    entity: 'task', entityId: taskId,
    metadata: patch.status && patch.status !== before.status ? { from: before.status, to: patch.status } : { fields: Object.keys(patch) },
  });
  return getTask(eventId, taskId);
}

export async function setTaskAssignees(actorId: string, orgId: string, eventId: string, taskId: string, userIds: string[]) {
  await getTask(eventId, taskId);
  const diff = await setUserAssignees({ actorId, orgId, eventId, targetType: 'TASK', targetId: taskId, role: '', userIds });
  await audit({ actorId, orgId, eventId, action: 'task.assigned', entity: 'task', entityId: taskId, metadata: diff });
  return getTask(eventId, taskId);
}

export async function deleteTask(actorId: string, orgId: string, eventId: string, taskId: string) {
  const t = await getTask(eventId, taskId);
  await prisma.$transaction([
    prisma.task.delete({ where: { id: taskId } }),
    prisma.assignment.deleteMany({ where: { eventId, targetType: 'TASK', targetId: taskId } }),
  ]);
  await audit({ actorId, orgId, eventId, action: 'task.deleted', entity: 'task', entityId: taskId, metadata: { title: t.title } });
}
