import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import * as tasks from './tasks.service';

/** Mounted at /organizations/:orgId/events/:eventId/tasks */
export const tasksRouter = Router({ mergeParams: true });
tasksRouter.use(authenticate, requireEventFeature('tasks_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  taskId: req.params.taskId as string,
});

const querySchema = z.object({
  status: z.enum(['TODO', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  q: z.string().trim().max(100).optional(),
  mine: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});

tasksRouter.get('/', requirePermission(P.TASK_VIEW), eventInOrg, handler(async (req, res) => {
  const { eventId } = ids(req);
  // req.authz.assignedOnly comes from the RBAC engine: volunteers only ever see tasks assigned to them.
  res.json({ tasks: await tasks.listTasks(req.user!.id, eventId, { ...querySchema.parse(req.query), assignedOnly: req.authz!.assignedOnly }) });
}));

tasksRouter.post('/', requirePermission(P.TASK_CREATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const input = tasks.taskInputSchema.parse(req.body);
  // Choosing assignees is a separate permission from creating a task.
  if (input.assigneeIds.length) {
    const { authorize } = await import('../rbac/rbac.service');
    const { HttpError } = await import('../../common/utils/http-error');
    if (!(await authorize(req.user!.id, P.TASK_ASSIGN, { orgId, eventId })).allowed) throw HttpError.forbidden('You cannot assign people to tasks');
  }
  res.status(201).json({ task: await tasks.createTask(req.user!.id, orgId, eventId, input) });
}));

tasksRouter.get('/:taskId', requirePermission(P.TASK_VIEW), eventInOrg, handler(async (req, res) => {
  const { eventId, taskId } = ids(req);
  const task = await tasks.getTask(eventId, taskId);
  if (req.authz!.assignedOnly && !task.assignees.some((a) => a.id === req.user!.id)) {
    const { HttpError } = await import('../../common/utils/http-error');
    throw HttpError.notFound('Task not found'); // don't reveal tasks that aren't theirs
  }
  res.json({ task });
}));

tasksRouter.patch('/:taskId', requirePermission(P.TASK_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, taskId } = ids(req);
  const task = await tasks.updateTask(req.user!.id, orgId, eventId, taskId, tasks.taskPatchSchema.parse(req.body), { assignedOnly: req.authz!.assignedOnly });
  res.json({ task });
}));

tasksRouter.put('/:taskId/assignees', requirePermission(P.TASK_ASSIGN), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, taskId } = ids(req);
  const { userIds } = z.object({ userIds: z.array(z.string()).max(20) }).parse(req.body);
  res.json({ task: await tasks.setTaskAssignees(req.user!.id, orgId, eventId, taskId, userIds) });
}));

tasksRouter.delete('/:taskId', requirePermission(P.TASK_DELETE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, taskId } = ids(req);
  await tasks.deleteTask(req.user!.id, orgId, eventId, taskId);
  res.status(204).end();
}));
