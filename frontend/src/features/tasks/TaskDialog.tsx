import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { PeoplePicker } from '@/components/PeoplePicker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePeople } from '@/features/assignments/people.api';
import { useSubEvents } from '@/features/events/events.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { formatDateTime, fromLocalInput, toLocalInput } from '@/utils/format';
import { PRIORITIES, STATUSES, useSaveTask, type Task, type TaskPriority, type TaskStatus } from './tasks.api';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60';

interface Props {
  eventId: string;
  /** null = closed, 'new' = create, Task = view/edit */
  task: Task | 'new' | null;
  onOpenChange: (open: boolean) => void;
  onDelete?: (task: Task) => void;
}

export function TaskDialog({ eventId, task, onOpenChange, onDelete }: Props) {
  const { org, can, assignedOnly } = useOrg();
  const existing = task && task !== 'new' ? task : null;
  const canFull = existing ? can(PERMISSIONS.TASK_UPDATE, eventId) && !assignedOnly(PERMISSIONS.TASK_UPDATE, eventId) : can(PERMISSIONS.TASK_CREATE, eventId);
  const canStatus = existing ? can(PERMISSIONS.TASK_UPDATE, eventId) : false;
  const canAssign = can(PERMISSIONS.TASK_ASSIGN, eventId);
  const people = usePeople(org.id, eventId, canAssign && task !== null);
  const subEvents = useSubEvents(org.id, eventId);
  const save = useSaveTask(org.id, eventId);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [status, setStatus] = useState<TaskStatus>('TODO');
  const [dueAt, setDueAt] = useState('');
  const [subEventId, setSubEventId] = useState('');
  const [assignees, setAssignees] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task === null) return;
    setTitle(existing?.title ?? '');
    setDescription(existing?.description ?? '');
    setPriority(existing?.priority ?? 'MEDIUM');
    setStatus(existing?.status ?? 'TODO');
    setDueAt(toLocalInput(existing?.dueAt ?? null));
    setSubEventId(existing?.subEventId ?? '');
    setAssignees(existing?.assignees.map((a) => a.id) ?? []);
    setError(null);
  }, [task, existing]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const onError = (err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not save the task.');
    if (!canFull) {
      if (!existing) return;
      return save.mutate({ id: existing.id, input: { status } }, { onSuccess: () => onOpenChange(false), onError });
    }
    if (title.trim().length < 2) return setError('Give the task a title.');
    const before = existing?.assignees.map((a) => a.id).sort().join() ?? '';
    save.mutate(
      {
        id: existing?.id,
        input: { title: title.trim(), description: description || null, priority, status, dueAt: fromLocalInput(dueAt), subEventId: subEventId || null },
        assigneeIds: assignees,
        assigneesChanged: canAssign && [...assignees].sort().join() !== before,
      },
      { onSuccess: () => onOpenChange(false), onError },
    );
  };

  return (
    <Dialog open={task !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>{existing ? (canFull ? 'Edit task' : 'Task') : 'New task'}</DialogTitle>
            <DialogDescription>
              {existing && !canFull ? 'This task is assigned to you — you can update its status.' : 'Assign work and track it to done.'}
            </DialogDescription>
          </DialogHeader>

          {canFull ? (
            <>
              <div className="space-y-1.5"><Label htmlFor="t-title">Title</Label><Input id="t-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="t-desc">Description</Label><Textarea id="t-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
            </>
          ) : (
            existing && (
              <div className="space-y-1">
                <p className="font-medium">{existing.title}</p>
                {existing.description && <p className="text-sm whitespace-pre-line text-muted-foreground">{existing.description}</p>}
                {existing.dueAt && <p className="text-xs text-muted-foreground">Due {formatDateTime(existing.dueAt)}</p>}
              </div>
            )
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="t-status">Status</Label>
              <select id="t-status" className={selectClass} value={status} disabled={!canFull && !canStatus} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
                {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            {canFull && (
              <div className="space-y-1.5">
                <Label htmlFor="t-pri">Priority</Label>
                <select id="t-pri" className={selectClass} value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
                  {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </div>
            )}
          </div>

          {canFull && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="t-due">Due</Label><Input id="t-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
              <div className="space-y-1.5">
                <Label htmlFor="t-sub">Related to</Label>
                <select id="t-sub" className={selectClass} value={subEventId} onChange={(e) => setSubEventId(e.target.value)}>
                  <option value="">Whole event</option>
                  {subEvents.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
          )}

          {canAssign ? (
            <div className="space-y-1.5">
              <Label>Assigned to</Label>
              <PeoplePicker label="assignee" people={people.data ?? []} value={assignees} onChange={setAssignees} />
              {people.isError && <p className="text-xs text-destructive">Couldn't load people.</p>}
            </div>
          ) : (
            existing && existing.assignees.length > 0 && (
              <p className="text-sm text-muted-foreground">Assigned to {existing.assignees.map((a) => a.name).join(', ')}</p>
            )
          )}

          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

          <div className="flex items-center justify-between gap-2 pt-1">
            {existing && onDelete && can(PERMISSIONS.TASK_DELETE, eventId) ? (
              <Button type="button" variant="ghost" className="text-destructive" onClick={() => onDelete(existing)}><Trash2 /> Delete</Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{canFull || canStatus ? 'Cancel' : 'Close'}</Button>
              {(canFull || canStatus) && <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : existing ? 'Save' : 'Create task'}</Button>}
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
