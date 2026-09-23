import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ListTodo, Plus, Search } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { initials } from '@/features/assignments/people.api';
import { useOrg } from '@/hooks/useOrg';
import { useDebounce } from '@/hooks/useDebounce';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { TaskDialog } from './TaskDialog';
import { PRIORITIES, STATUSES, useDeleteTask, useSetTaskStatus, useTasks, type Task, type TaskPriority, type TaskStatus } from './tasks.api';

const COLUMN_TONE: Record<TaskStatus, string> = {
  TODO: 'bg-muted-foreground', IN_PROGRESS: 'bg-info', BLOCKED: 'bg-destructive', COMPLETED: 'bg-success',
};

const dueFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

function TaskCard({ task, canMove, onOpen, onMove }: { task: Task; canMove: boolean; onOpen: () => void; onMove: (s: TaskStatus) => void }) {
  const idx = STATUSES.findIndex((s) => s.value === task.status);
  const prev = STATUSES[idx - 1];
  const next = STATUSES[idx + 1];
  const pri = PRIORITIES.find((p) => p.value === task.priority)!;
  const overdue = task.dueAt !== null && task.status !== 'COMPLETED' && new Date(task.dueAt) < new Date();

  return (
    <li className="group rounded-xl border bg-card p-3.5 shadow-sm transition-colors hover:border-primary/40">
      <button onClick={onOpen} className="block w-full text-left">
        <div className="flex items-start justify-between gap-2">
          <p className={cn('text-sm font-medium', task.status === 'COMPLETED' && 'text-muted-foreground line-through')}>{task.title}</p>
          <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', pri.tone)}>{pri.label}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {task.dueAt && <span className={cn(overdue && 'font-medium text-destructive')}>{overdue ? 'Overdue · ' : 'Due '}{dueFmt.format(new Date(task.dueAt))}</span>}
          {task.subEvent && <span className="rounded bg-muted px-1.5 py-0.5">{task.subEvent.name}</span>}
        </div>
      </button>
      <div className="mt-3 flex items-center justify-between">
        <ul className="flex -space-x-1.5" aria-label="Assigned to">
          {task.assignees.slice(0, 4).map((a) => (
            <li key={a.id} title={a.name} className="grid size-6 place-items-center rounded-full bg-ek-secondary text-[10px] font-semibold text-white ring-2 ring-card">{initials(a.name)}</li>
          ))}
          {task.assignees.length === 0 && <li className="text-xs text-muted-foreground">Unassigned</li>}
        </ul>
        {canMove && (
          <div className="flex gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            <Button variant="ghost" size="icon-sm" disabled={!prev} aria-label={prev ? `Move to ${prev.label}` : 'No earlier status'} onClick={() => prev && onMove(prev.value)}><ChevronLeft /></Button>
            <Button variant="ghost" size="icon-sm" disabled={!next} aria-label={next ? `Move to ${next.label}` : 'No later status'} onClick={() => next && onMove(next.value)}><ChevronRight /></Button>
          </div>
        )}
      </div>
    </li>
  );
}

export function TasksPage() {
  const { eventId = '' } = useParams();
  const { org, can, assignedOnly } = useOrg();
  const allowed = can(PERMISSIONS.TASK_VIEW, eventId);
  const onlyMine = assignedOnly(PERMISSIONS.TASK_VIEW, eventId);
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const [priority, setPriority] = useState<TaskPriority | ''>('');
  const [open, setOpen] = useState<Task | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<Task | null>(null);

  const tasks = useTasks(org.id, eventId, { mine: mine || onlyMine, q, priority: priority || undefined }, allowed);
  const setStatus = useSetTaskStatus(org.id, eventId);
  const del = useDeleteTask(org.id, eventId);

  if (!allowed) return <PermissionDenied />;
  const canMove = can(PERMISSIONS.TASK_UPDATE, eventId);
  const canCreate = can(PERMISSIONS.TASK_CREATE, eventId);
  const filtered = Boolean(q || priority || mine);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">{onlyMine ? 'My tasks' : 'Tasks'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{onlyMine ? 'What you need to do for this event.' : 'Track who is doing what, and what needs attention.'}</p>
        </div>
        {canCreate && <Button onClick={() => setOpen('new')}><Plus /> New task</Button>}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search tasks" className="pl-8" placeholder="Search tasks" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select aria-label="Filter by priority" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority | '')}
          className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm">
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        {!onlyMine && (
          <button aria-pressed={mine} onClick={() => setMine((m) => !m)}
            className={cn('h-9 rounded-full border px-3.5 text-sm transition-colors', mine ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>
            Assigned to me
          </button>
        )}
      </div>

      <div className="mt-5">
        {tasks.isPending && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-56 rounded-xl" />)}</div>}
        {tasks.isError && <ErrorState message={tasks.error.message} onRetry={() => void tasks.refetch()} />}
        {tasks.data && tasks.data.length === 0 && (
          <div className="rounded-xl border bg-card shadow-sm">
            <EmptyState
              title={filtered ? 'No matching tasks' : onlyMine ? 'Nothing assigned to you yet' : 'No tasks yet'}
              action={!filtered && canCreate ? <Button onClick={() => setOpen('new')}><Plus /> Create the first task</Button> : undefined}
            >
              {filtered ? 'Try a different search or filter.' : onlyMine ? 'When someone assigns you a task it will show up here.' : 'Break the event into tasks and give each one an owner.'}
            </EmptyState>
          </div>
        )}
        {tasks.data && tasks.data.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {STATUSES.map((col) => {
              const list = tasks.data.filter((t) => t.status === col.value);
              return (
                <section key={col.value} aria-label={col.label} className="rounded-2xl bg-muted/50 p-2.5">
                  <h3 className="flex items-center gap-2 px-1.5 py-1 font-sans text-sm font-semibold">
                    <span className={cn('size-2 rounded-full', COLUMN_TONE[col.value])} />
                    {col.label}
                    <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">{list.length}</span>
                  </h3>
                  <ul className="mt-2 space-y-2.5">
                    {list.map((t) => <TaskCard key={t.id} task={t} canMove={canMove} onOpen={() => setOpen(t)} onMove={(status) => setStatus.mutate({ id: t.id, status })} />)}
                    {list.length === 0 && <li className="flex items-center gap-2 px-2 py-6 text-xs text-muted-foreground"><ListTodo className="size-4" />Nothing here</li>}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        {setStatus.isError && <p role="alert" className="mt-3 text-sm text-destructive">Couldn't move that task. Please try again.</p>}
      </div>

      <TaskDialog eventId={eventId} task={open} onOpenChange={(o) => !o && setOpen(null)} onDelete={(t) => { setOpen(null); setToDelete(t); }} />
      <ConfirmDialog
        open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)} title={`Delete "${toDelete?.title ?? ''}"?`}
        description="The task and its assignments will be permanently removed." confirmLabel="Delete task" pending={del.isPending}
        onConfirm={() => toDelete && del.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </div>
  );
}
