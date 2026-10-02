import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Check, CircleDashed, Clock, LogIn, MapPin, Megaphone, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QrImage } from '@/components/QrImage';
import { cn } from '@/lib/utils';
import { resolveMode, themeStyle } from '@/theme/theme-engine';
import { formatDateRange, formatDateTime } from '@/utils/format';
import { ApiError } from '@/api/client';
import { TeamCard, ResultsCard } from './TeamCards';
import { TYPE_LABEL, useMyShift, useUpdateMyTask, type PortalView, type RegStatus, type TaskStatus } from './portal.api';

const STEPS: { key: RegStatus[]; label: string }[] = [
  { key: ['received', 'in_review', 'approved'], label: 'Received' },
  { key: ['in_review', 'approved'], label: 'In review' },
  { key: ['approved'], label: 'Approved' },
];

const COPY: Record<RegStatus, { title: string; body: string; tone: string }> = {
  received: { title: 'We have your registration', body: 'The organizers will review it soon. Check back here for updates.', tone: 'text-info' },
  in_review: { title: 'Your registration is being reviewed', body: 'The organizers are looking at it now.', tone: 'text-warning' },
  approved: { title: "You're in!", body: 'Your registration is approved. See you at the event.', tone: 'text-success' },
  not_approved: { title: "We couldn't approve this registration", body: 'Please contact the organizers if you think this is a mistake.', tone: 'text-destructive' },
  closed: { title: 'This registration is closed', body: 'It is no longer active. Contact the organizers if you need help.', tone: 'text-muted-foreground' },
};

const STATUS_TEXT: Record<RegStatus, string> = { received: 'Received', in_review: 'In review', approved: 'Approved', not_approved: 'Not approved', closed: 'Closed' };
const RANK: Record<RegStatus, number> = { approved: 4, in_review: 3, received: 2, not_approved: 1, closed: 0 };
const PRIORITY_BAR: Record<string, string> = { LOW: 'bg-border', MEDIUM: 'bg-border', NORMAL: 'bg-border', HIGH: 'bg-warning', IMPORTANT: 'bg-warning', URGENT: 'bg-destructive' };
const TASK_LABEL: Record<TaskStatus, string> = { TODO: 'To do', IN_PROGRESS: 'In progress', BLOCKED: 'Blocked', COMPLETED: 'Done' };

const timeFmt = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

function Card({ title, icon, children, id }: { title: string; icon?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <h2 className="flex items-center gap-2 font-heading text-xl font-semibold">{icon}{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function PassCard({ token, eventName, className }: { token: string; eventName: string; className?: string }) {
  return (
    <section className={cn('flex-col items-center gap-2 rounded-2xl border bg-card p-6 text-center shadow-sm', className)}>
      <QrImage value={token} size={220} label={`Your entry pass for ${eventName}`} />
      <p className="text-sm font-medium">Your entry pass</p>
      <p className="text-xs text-muted-foreground">Show this at the entrance. It works with no signal once opened. Don&apos;t share it: anyone with it can check in as you.</p>
    </section>
  );
}

/**
 * Everything a person needs for one event they registered for. The same component serves guests (reference code,
 * read-only) and signed-in people (email-linked, with tasks): the server decides what is in the payload.
 */
export function PortalDashboard({ view, slugForTasks, onRefresh, refreshing }: { view: PortalView; slugForTasks: string; onRefresh?: () => void; refreshing?: boolean }) {
  const { event, theme, registrations, capabilities } = view;
  const best = registrations.reduce<RegStatus>((b, r) => (RANK[r.status] > RANK[b] ? r.status : b), 'closed');
  const copy = COPY[best];
  const bad = best === 'not_approved' || best === 'closed';
  const mine = view.schedule.filter((s) => s.mine);
  const days = [...new Set(view.schedule.map((s) => dayOf(s.startsAt)))];
  const update = useUpdateMyTask(slugForTasks);
  const shiftApi = useMyShift(slugForTasks);
  const [shiftError, setShiftError] = useState<string | null>(null);
  const myShifts = view.shifts.filter((s) => s.mine);
  const shiftDays = [...new Set(view.shifts.map((s) => dayOf(s.startsAt)))];
  const shiftErr = (e: unknown) => setShiftError(e instanceof ApiError ? e.message : 'Could not update that shift. Please try again.');
  // A copy cached on the device before these settings existed has neither field: treat that as "show everything".
  const cards = view.cards ?? { pass: true, tasks: true, shifts: true, todo: true, mySessions: true, schedule: true, updates: true, certificates: true, feedback: true, team: true, results: true };
  const welcome = view.welcome ?? [];
  const openTasks = view.tasks.filter((t) => t.status !== 'COMPLETED').length;

  return (
    <div style={themeStyle(theme)} className={cn('min-h-screen bg-background text-foreground', resolveMode(theme.mode) === 'dark' && 'dark')}>
      <div className="relative isolate overflow-hidden text-white" style={{ background: 'linear-gradient(135deg, var(--ek-secondary), color-mix(in oklab, var(--ek-secondary) 40%, var(--ek-primary)))' }}>
        {event.coverImageUrl && <><img src={event.coverImageUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover" /><div className="absolute inset-0 -z-10 bg-black/60" /></>}
        <div className="mx-auto max-w-5xl px-5 py-8 sm:py-12">
          <Link to={`/e/${event.slug}`} className="text-sm text-white/75 hover:text-white">← {event.organizer.name} · event page</Link>
          <h1 className="mt-3 text-3xl leading-tight font-semibold sm:text-5xl">{event.name}</h1>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/85">
            {event.startsAt && <span>{formatDateRange(event.startsAt, event.endsAt)}</span>}
            {event.location && <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" />{event.location}</span>}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {view.person && <span className="text-sm text-white/85">Hi {view.person.name.split(' ')[0]},</span>}
            {view.types.map((t) => <span key={t} className="rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium backdrop-blur">{TYPE_LABEL[t]}</span>)}
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-6 px-5 py-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <section className="rounded-2xl border bg-card p-6 text-center shadow-sm sm:p-8" role="status">
            <span className={cn('mx-auto grid size-14 place-items-center rounded-full bg-muted', copy.tone)}>
              {best === 'approved' ? <Check className="size-7" /> : bad ? <XCircle className="size-7" /> : best === 'in_review' ? <Clock className="size-7" /> : <CircleDashed className="size-7" />}
            </span>
            <h2 className="mt-4 font-heading text-2xl font-semibold sm:text-3xl">{copy.title}</h2>
            <p className="mt-1.5 text-muted-foreground">{copy.body}</p>
            {!bad && (
              <ol className="mx-auto mt-6 flex max-w-xs items-center" aria-label="Progress">
                {STEPS.map((st, i) => {
                  const reached = st.key.includes(best);
                  return (
                    <li key={st.label} className="flex flex-1 items-center last:flex-none">
                      <span className="flex flex-col items-center gap-1.5">
                        <span className={cn('grid size-7 place-items-center rounded-full text-xs font-semibold', reached ? 'bg-primary text-primary-foreground' : 'border text-muted-foreground')}>{reached ? <Check className="size-3.5" /> : i + 1}</span>
                        <span className={cn('text-xs', reached ? 'font-medium' : 'text-muted-foreground')}>{st.label}</span>
                      </span>
                      {i < STEPS.length - 1 && <span className={cn('mx-2 mb-5 h-px flex-1', STEPS[i + 1]!.key.includes(best) ? 'bg-primary' : 'bg-border')} />}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {view.passes.map((p) => <PassCard key={p.token} token={p.token} eventName={event.name} className="flex lg:hidden" />)}

          {welcome.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-primary/30 bg-primary/5 p-5 text-sm">
              {welcome.map((w) => <p key={w} className="whitespace-pre-line">{w}</p>)}
            </section>
          )}

          {!capabilities.signedIn && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-5">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-medium">Want your tasks and all your events in one place?</p>
                <p className="mt-0.5 text-sm text-muted-foreground">Sign in (or create a free account) with the same email you registered with. Volunteers pick their shifts and see their tasks there.</p>
              </div>
              <Button render={<Link to="/login" state={{ from: `/me/events/${event.slug}` }} />} nativeButton={false}><LogIn /> Sign in</Button>
            </section>
          )}

          {view.tasks.length > 0 && (
            <Card id="tasks" title={`My tasks${openTasks ? ` (${openTasks} open)` : ''}`}>
              <ul className="space-y-3">
                {view.tasks.map((t) => (
                  <li key={t.id} className="flex overflow-hidden rounded-xl border">
                    <span className={cn('w-1.5 shrink-0', PRIORITY_BAR[t.priority] ?? 'bg-border')} aria-hidden />
                    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className={cn('font-medium', t.status === 'COMPLETED' && 'text-muted-foreground line-through')}>{t.title}</p>
                        {t.description && <p className="mt-0.5 text-sm text-muted-foreground">{t.description}</p>}
                        {t.dueAt && <p className="mt-1 text-xs text-muted-foreground">Due {formatDateTime(t.dueAt)}</p>}
                      </div>
                      {capabilities.canUpdateTasks && (
                        <select aria-label={`Status of ${t.title}`} value={t.status} disabled={update.isPending}
                          onChange={(e) => update.mutate({ id: t.id, status: e.target.value as TaskStatus })}
                          className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm">
                          {(Object.keys(TASK_LABEL) as TaskStatus[]).map((s) => <option key={s} value={s}>{TASK_LABEL[s]}</option>)}
                        </select>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {update.isError && <p role="alert" className="mt-3 text-sm text-destructive">Could not update that task. Please try again.</p>}
            </Card>
          )}

          {view.team && <TeamCard slug={slugForTasks} team={view.team} />}
          {(view.results ?? []).length > 0 && <ResultsCard results={view.results} />}

          {view.shifts.length > 0 && (
            <Card id="shifts" title={`Shifts${myShifts.length ? ` (${myShifts.length} yours)` : ''}`}>
              <p className="-mt-2 mb-4 text-sm text-muted-foreground">Pick the time slots you can work. You can leave a shift until it starts.</p>
              <div className="space-y-5">
                {shiftDays.map((d) => (
                  <div key={d}>
                    <p className="mb-2 text-sm font-medium text-muted-foreground">{d}</p>
                    <ul className="space-y-2">
                      {view.shifts.filter((s) => dayOf(s.startsAt) === d).map((s) => (
                        <li key={s.id} className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5', s.mine && 'border-primary/40 bg-primary/5')}>
                          <div className="min-w-0 flex-1 basis-52">
                            <p className="font-medium">{s.title}</p>
                            <p className="text-sm text-muted-foreground">{timeFmt(s.startsAt)} – {timeFmt(s.endsAt)}{s.location ? ` · ${s.location}` : ''}</p>
                            {s.description && <p className="mt-0.5 text-xs text-muted-foreground">{s.description}</p>}
                            <p className="mt-1 text-xs text-muted-foreground">{s.taken}/{s.capacity} taken{!s.mine && s.note ? ` · ${s.note}` : ''}</p>
                          </div>
                          {s.mine ? (
                            s.canLeave
                              ? <Button size="sm" variant="outline" disabled={shiftApi.leave.isPending} onClick={() => { setShiftError(null); shiftApi.leave.mutate(s.id, { onError: shiftErr }); }}>Leave shift</Button>
                              : <span className="text-sm font-medium text-success">You&apos;re on this</span>
                          ) : (
                            <Button size="sm" disabled={!s.canJoin || shiftApi.join.isPending} onClick={() => { setShiftError(null); shiftApi.join.mutate(s.id, { onError: shiftErr }); }}>{s.full ? 'Full' : 'Take shift'}</Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {shiftError && <p role="alert" className="mt-3 text-sm text-destructive">{shiftError}</p>}
            </Card>
          )}

          {view.todos.length > 0 && (
            <Card id="todo" title={`To do${view.todos.some((t) => t.done !== true) ? '' : ' (all done)'}`}>
              <ul className="space-y-3">
                {view.todos.map((t) => (
                  <li key={t.code} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="flex items-center gap-2 font-medium">
                        {t.done ? <Check className="size-4 text-success" /> : <CircleDashed className="size-4 text-muted-foreground" />}{t.name}
                      </p>
                      {t.description && <p className="mt-0.5 text-sm text-muted-foreground">{t.description}</p>}
                    </div>
                    <Button size="sm" variant={t.done ? 'outline' : 'default'} render={<Link to={`/f/${t.code}`} />} nativeButton={false}>{t.done ? 'Send again' : 'Open form'}</Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {cards.mySessions && mine.length > 0 && (
            <Card id="my-schedule" title="My sessions">
              <ul className="space-y-2">
                {mine.map((s) => (
                  <li key={s.id} className="flex gap-4 rounded-xl border border-primary/40 bg-primary/5 p-4">
                    <div className="w-24 shrink-0 text-sm tabular-nums"><span className="block font-semibold">{timeFmt(s.startsAt)}</span><span className="text-muted-foreground">{timeFmt(s.endsAt)}</span></div>
                    <div className="min-w-0"><p className="font-semibold">{s.name}</p><p className="text-sm text-muted-foreground">{[dayOf(s.startsAt), s.location, s.myRole && `as ${s.myRole}`].filter(Boolean).join(' · ')}</p></div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {view.announcements.length > 0 && (
            <Card id="updates" title="Updates" icon={<Megaphone className="size-5 text-primary" />}>
              <ul className="space-y-3">
                {view.announcements.map((a) => (
                  <li key={a.id} className="flex overflow-hidden rounded-xl border">
                    <span className={cn('w-1.5 shrink-0', PRIORITY_BAR[a.priority])} aria-hidden />
                    <div className="p-4">
                      <p className="font-semibold">{a.priority !== 'NORMAL' && <span className={cn('mr-2 text-xs tracking-wide uppercase', a.priority === 'URGENT' ? 'text-destructive' : 'text-warning')}>{a.priority.toLowerCase()}</span>}{a.title}</p>
                      <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{a.content}</p>
                      <p className="mt-2 text-xs text-muted-foreground">{formatDateTime(a.publishedAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {cards.schedule && view.schedule.length > 0 && (
            <Card id="schedule" title="Schedule">
              <div className="space-y-6">
                {days.map((d) => (
                  <div key={d}>
                    <p className="mb-2 text-sm font-medium text-muted-foreground">{d}</p>
                    <ol className="space-y-2">
                      {view.schedule.filter((s) => dayOf(s.startsAt) === d).map((s) => (
                        <li key={s.id} className={cn('flex gap-4 rounded-xl border p-3.5', s.mine && 'border-primary/40 bg-primary/5')}>
                          <div className="w-20 shrink-0 text-sm tabular-nums"><span className="block font-semibold">{timeFmt(s.startsAt)}</span><span className="text-muted-foreground">{timeFmt(s.endsAt)}</span></div>
                          <div className="min-w-0"><p className="font-medium">{s.name}</p>{s.location && <p className="text-sm text-muted-foreground">{s.location}</p>}</div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {view.certificates.length > 0 && (
            <Card id="certificates" title={view.certificates.length > 1 ? 'Your certificates' : 'Your certificate'} icon={<Award className="size-5 text-primary" />}>
              <div className="grid gap-6 sm:grid-cols-2">
                {view.certificates.map((c) => (
                  <div key={c.verifyCode} className="flex flex-col items-center gap-3">
                    <img src={c.imageUrl} alt={`Certificate for ${c.recipientName}`} className="w-full rounded-lg border shadow-sm" />
                    <div className="flex gap-2">
                      <Button size="sm" render={<a href={c.imageUrl} download target="_blank" rel="noopener noreferrer" />} nativeButton={false}>Download</Button>
                      <Button size="sm" variant="outline" render={<Link to={`/verify/${c.verifyCode}`} />} nativeButton={false}>Verify link</Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {cards.feedback && best === 'approved' && (
            <Card title="Feedback">
              <p className="text-sm text-muted-foreground">Once the event is underway or over, the organizers would love to hear how it went.</p>
              <Button className="mt-3" variant="outline" render={<Link to={`/e/${event.slug}#feedback`} />} nativeButton={false}>Give feedback</Button>
            </Card>
          )}
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-6 lg:self-start">
          {view.passes.map((p) => <PassCard key={p.token} token={p.token} eventName={event.name} className="hidden lg:flex" />)}
          <section className="rounded-2xl border bg-card p-5 shadow-sm">
            <h2 className="font-heading text-lg font-semibold">Your registration{registrations.length > 1 ? 's' : ''}</h2>
            <ul className="mt-3 space-y-3 text-sm">
              {registrations.map((r, i) => (
                <li key={r.reference ?? i} className="space-y-1 border-b pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-3"><span className="font-medium">{r.form}</span><span className="rounded-full bg-muted px-2 py-0.5 text-xs">{TYPE_LABEL[r.type]}</span></div>
                  <div className="flex items-center justify-between gap-3 text-muted-foreground"><span>{STATUS_TEXT[r.status]}</span><span>{formatDateTime(r.submittedAt)}</span></div>
                  {r.reference && <p className="font-mono text-xs text-muted-foreground">{r.reference}</p>}
                </li>
              ))}
            </ul>
          </section>
          {onRefresh && <Button variant="ghost" size="sm" className="w-full" disabled={refreshing} onClick={onRefresh}>{refreshing ? 'Refreshing…' : 'Refresh'}</Button>}
        </aside>
      </div>
    </div>
  );
}
