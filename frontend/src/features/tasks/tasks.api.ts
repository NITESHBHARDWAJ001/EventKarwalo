import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'COMPLETED';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt: string | null;
  completedAt: string | null;
  subEventId: string | null;
  subEvent: { id: string; name: string } | null;
  assignees: { id: string; name: string; email: string }[];
}

export interface TaskInput {
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt?: string | null;
  subEventId?: string | null;
}

export const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'TODO', label: 'To do' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'COMPLETED', label: 'Completed' },
];

export const PRIORITIES: { value: TaskPriority; label: string; tone: string }[] = [
  { value: 'LOW', label: 'Low', tone: 'bg-muted text-muted-foreground' },
  { value: 'MEDIUM', label: 'Medium', tone: 'bg-info/15 text-info' },
  { value: 'HIGH', label: 'High', tone: 'bg-warning/15 text-warning' },
  { value: 'URGENT', label: 'Urgent', tone: 'bg-destructive/10 text-destructive' },
];

const base = (o: string, e: string) => `/organizations/${o}/events/${e}/tasks`;
export const taskKeys = { list: (o: string, e: string) => ['tasks', o, e] as const };

export interface TaskFilters { mine: boolean; q: string; priority?: TaskPriority }

export const useTasks = (o: string, e: string, f: TaskFilters, enabled = true) =>
  useQuery({
    queryKey: [...taskKeys.list(o, e), f],
    queryFn: () => {
      const p = new URLSearchParams();
      if (f.mine) p.set('mine', 'true');
      if (f.q) p.set('q', f.q);
      if (f.priority) p.set('priority', f.priority);
      return api<{ tasks: Task[] }>(`${base(o, e)}?${p}`).then((r) => r.tasks);
    },
    enabled,
  });

export function useSaveTask(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input, assigneeIds, assigneesChanged }: { id?: string; input: Partial<TaskInput>; assigneeIds?: string[]; assigneesChanged?: boolean }) => {
      if (!id) return api<{ task: Task }>(base(o, e), { method: 'POST', body: { ...input, assigneeIds: assigneeIds ?? [] } }).then((r) => r.task);
      let task = (await api<{ task: Task }>(`${base(o, e)}/${id}`, { method: 'PATCH', body: input })).task;
      if (assigneesChanged && assigneeIds) task = (await api<{ task: Task }>(`${base(o, e)}/${id}/assignees`, { method: 'PUT', body: { userIds: assigneeIds } })).task;
      return task;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: taskKeys.list(o, e) }),
  });
}

/** Move a task between columns; optimistic so the card jumps immediately. */
export function useSetTaskStatus(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) => api<{ task: Task }>(`${base(o, e)}/${id}`, { method: 'PATCH', body: { status } }),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: taskKeys.list(o, e) });
      const snapshots = qc.getQueriesData<Task[]>({ queryKey: taskKeys.list(o, e) });
      for (const [key, data] of snapshots) if (data) qc.setQueryData(key, data.map((t) => (t.id === id ? { ...t, status } : t)));
      return { snapshots };
    },
    onError: (_e, _v, ctx) => ctx?.snapshots.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: taskKeys.list(o, e) }),
  });
}

export function useDeleteTask(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`${base(o, e)}/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: taskKeys.list(o, e) }),
  });
}
