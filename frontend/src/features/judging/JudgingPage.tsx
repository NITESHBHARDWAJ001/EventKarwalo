import { Fragment, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChevronDown, Download, Plus, Trash2, X } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PERMISSIONS } from '@/config/permissions';
import { useMembers } from '@/features/members/members.api';
import { downloadCsv } from '@/features/forms/forms.api';
import { useOrg } from '@/hooks/useOrg';
import { cn } from '@/lib/utils';
import { useLeaderboard, useRoundEntries, useRoundMutations, useRounds, type Criterion, type Round } from './judging.api';

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
const STATUS = { DRAFT: { label: 'Draft', tone: 'bg-muted text-muted-foreground' }, OPEN: { label: 'Open for scoring', tone: 'bg-success/15 text-success' }, CLOSED: { label: 'Closed', tone: 'bg-secondary text-secondary-foreground' } } as const;
const DEFAULT_CRITERIA: Criterion[] = [
  { id: 'innovation', label: 'Innovation', maxScore: 10, weight: 1 },
  { id: 'execution', label: 'Execution', maxScore: 10, weight: 1 },
  { id: 'presentation', label: 'Presentation', maxScore: 10, weight: 1 },
];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'criterion';

function RoundDialog({ eventId, round, onClose }: { eventId: string; round: Round | null; onClose: () => void }) {
  const { org } = useOrg();
  const m = useRoundMutations(org.id, eventId);
  const [name, setName] = useState(round?.name ?? '');
  const [criteria, setCriteria] = useState<Criterion[]>(round?.criteria ?? DEFAULT_CRITERIA);
  const [error, setError] = useState<string | null>(null);
  const editable = !round || round.status === 'DRAFT';

  const setC = (i: number, patch: Partial<Criterion>) => setCriteria((c) => c.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Give the round a name.');
    if (editable && criteria.length === 0) return setError('Add at least one scoring criterion.');
    if (editable && criteria.some((c) => !c.label.trim() || !(c.maxScore >= 1) || !(c.weight >= 0.1))) return setError('Every criterion needs a name, a maximum of at least 1, and a weight of at least 0.1.');
    setError(null);
    // Ids are stable once a criterion exists; new ones are made from the label and made unique.
    const seen = new Set<string>();
    const cleaned = criteria.map((c) => { let id = c.id || slug(c.label); while (seen.has(id)) id += '_2'; seen.add(id); return { ...c, id, label: c.label.trim() }; });
    const opts = { onSuccess: onClose, onError: (err: unknown) => setError(errText(err)) };
    if (round) m.update.mutate({ id: round.id, patch: { name: name.trim(), ...(editable ? { criteria: cleaned } : {}) } }, opts);
    else m.create.mutate({ name: name.trim(), criteria: cleaned }, opts);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>{round ? 'Edit round' : 'New judging round'}</DialogTitle>
            <DialogDescription>Judges score each team on every criterion. A team&apos;s result is the weighted average across judges, shown as a percentage.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="jr-name">Round name</Label><Input id="jr-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Final pitch" /></div>
          <fieldset className="space-y-2" disabled={!editable}>
            <legend className="text-sm font-medium">Scoring criteria</legend>
            {!editable && <p className="text-xs text-muted-foreground">Criteria are locked once scoring has started.</p>}
            <div className="hidden grid-cols-[1fr_5rem_5rem_2rem] gap-2 px-1 text-xs text-muted-foreground sm:grid"><span>Name</span><span>Max score</span><span>Weight</span><span /></div>
            {criteria.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_4.5rem_4.5rem_2rem] items-center gap-2">
                <Input aria-label={`Criterion ${i + 1} name`} value={c.label} onChange={(e) => setC(i, { label: e.target.value })} placeholder="Criterion" />
                <Input aria-label={`Criterion ${i + 1} maximum`} type="number" min={1} max={100} value={c.maxScore} onChange={(e) => setC(i, { maxScore: Number(e.target.value) })} />
                <Input aria-label={`Criterion ${i + 1} weight`} type="number" min={0.1} max={10} step={0.5} value={c.weight} onChange={(e) => setC(i, { weight: Number(e.target.value) })} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove criterion ${i + 1}`} onClick={() => setCriteria((l) => l.filter((_, j) => j !== i))}><X /></Button>
              </div>
            ))}
            {criteria.length < 10 && <Button type="button" variant="outline" size="sm" onClick={() => setCriteria((l) => [...l, { id: '', label: '', maxScore: 10, weight: 1 }])}><Plus /> Add criterion</Button>}
          </fieldset>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={m.create.isPending || m.update.isPending}>{m.create.isPending || m.update.isPending ? 'Saving…' : 'Save round'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Leaderboard({ eventId, round }: { eventId: string; round: Round }) {
  const { org } = useOrg();
  const q = useLeaderboard(org.id, eventId, round.id, true);
  const [open, setOpen] = useState<string | null>(null);
  if (q.isPending) return <ListSkeleton rows={2} />;
  if (q.isError) return <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />;
  const { rows, criteria } = q.data;
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No teams in this round yet.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[32rem] text-sm">
        <thead><tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
          <th className="px-3 py-2 font-medium">Rank</th><th className="px-3 py-2 font-medium">Team</th><th className="px-3 py-2 text-right font-medium">Score</th>
          <th className="px-3 py-2 text-right font-medium">Judges</th>{criteria.map((c) => <th key={c.id} className="hidden px-3 py-2 text-right font-medium md:table-cell">{c.label}</th>)}
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={r.teamId}>
              <tr onClick={() => setOpen(open === r.teamId ? null : r.teamId)} className="cursor-pointer border-b hover:bg-muted/40">
                <td className="px-3 py-2.5 font-semibold tabular-nums">{r.rank ?? '–'}</td>
                <td className="px-3 py-2.5 font-medium">{r.name}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.total === null ? '–' : `${r.total}%`}</td>
                <td className={cn('px-3 py-2.5 text-right tabular-nums', r.judges < r.expectedJudges && 'text-warning')}>{r.judges}/{r.expectedJudges}</td>
                {criteria.map((c) => <td key={c.id} className="hidden px-3 py-2.5 text-right tabular-nums text-muted-foreground md:table-cell">{r.criteria[c.id] === undefined ? '–' : `${r.criteria[c.id]}%`}</td>)}
              </tr>
              {open === r.teamId && (
                <tr className="border-b bg-muted/20">
                  <td colSpan={4 + criteria.length} className="px-3 py-3">
                    {r.scores.length === 0 ? <p className="text-muted-foreground">Nobody has scored this team yet.</p> : (
                      <ul className="space-y-1.5">
                        {r.scores.map((s) => (
                          <li key={s.judge}><span className="font-medium">{s.judge}</span> · {s.total}% ({criteria.map((c) => `${c.label} ${s.values[c.id]}/${c.maxScore}`).join(', ')}){s.comment && <span className="text-muted-foreground"> — “{s.comment}”</span>}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoundCard({ round, rounds, eventId, onEdit, onDelete }: { round: Round; rounds: Round[]; eventId: string; onEdit: () => void; onDelete: () => void }) {
  const { org, can } = useOrg();
  const m = useRoundMutations(org.id, eventId);
  const members = useMembers(org.id, can(PERMISSIONS.USER_VIEW));
  const entries = useRoundEntries(org.id, eventId, round.id);
  const [show, setShow] = useState(round.status !== 'DRAFT');
  const [panel, setPanel] = useState<'setup' | 'results'>(round.status === 'DRAFT' ? 'setup' : 'results');
  const [top, setTop] = useState('3');
  const [from, setFrom] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = round.status === 'DRAFT';
  const judgeIds = round.judges.map((j) => j.id);
  const earlier = rounds.filter((r) => r.id !== round.id && r.status !== 'DRAFT');
  const fail = (e: unknown) => { setError(errText(e)); setNote(null); };
  const ok = (text?: string) => () => { setError(null); setNote(text ?? null); };
  const s = STATUS[round.status];

  return (
    <li className="rounded-xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <button type="button" onClick={() => setShow((v) => !v)} aria-expanded={show} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown className={cn('size-4 shrink-0 transition-transform', !show && '-rotate-90')} />
          <span className="min-w-0"><span className="block truncate font-semibold">{round.name}</span>
            <span className="block text-xs text-muted-foreground">{round.entries} team{round.entries === 1 ? '' : 's'} · {round.judges.length} judge{round.judges.length === 1 ? '' : 's'} · {round.criteria.length} criteria · {round.scoresGiven} score{round.scoresGiven === 1 ? '' : 's'} given</span></span>
        </button>
        <div className="flex items-center gap-2">
          <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', s.tone)}>{s.label}</span>
          {round.resultsPublished && <span className="rounded-full bg-info/15 px-2.5 py-0.5 text-xs font-medium text-info">Results published</span>}
          <Button variant="ghost" size="sm" onClick={onEdit}>Edit</Button>
          <Button variant="ghost" size="icon" aria-label={`Delete ${round.name}`} onClick={onDelete}><Trash2 /></Button>
        </div>
      </div>

      {show && (
        <div className="space-y-4 border-t p-4">
          <div className="flex flex-wrap items-center gap-2">
            {draft && <Button size="sm" disabled={m.status.isPending} onClick={() => m.status.mutate({ id: round.id, status: 'OPEN' }, { onSuccess: () => { ok('Scoring is open. Judges can see this round now.')(); setPanel('results'); }, onError: fail })}>Open for scoring</Button>}
            {round.status === 'OPEN' && <Button size="sm" disabled={m.status.isPending} onClick={() => m.status.mutate({ id: round.id, status: 'CLOSED' }, { onSuccess: ok('Round closed. Scores are locked.'), onError: fail })}>Close round</Button>}
            {round.status === 'CLOSED' && !round.resultsPublished && <Button size="sm" variant="outline" disabled={m.status.isPending} onClick={() => m.status.mutate({ id: round.id, status: 'OPEN' }, { onSuccess: ok('Reopened for scoring.'), onError: fail })}>Reopen</Button>}
            {round.status === 'CLOSED' && (
              <Button size="sm" variant={round.resultsPublished ? 'outline' : 'default'} disabled={m.publish.isPending} onClick={() => m.publish.mutate({ id: round.id, published: !round.resultsPublished }, { onSuccess: ok(round.resultsPublished ? 'Results hidden from teams.' : 'Results are now visible to the teams.'), onError: fail })}>{round.resultsPublished ? 'Unpublish results' : 'Publish results'}</Button>
            )}
            {!draft && <Button size="sm" variant="outline" onClick={() => void downloadCsv(`/organizations/${org.id}/events/${eventId}/judging/rounds/${round.id}/leaderboard.csv`, `${round.name.replace(/[^\w]+/g, '-')}-leaderboard.csv`).catch(() => setError('Export failed'))}><Download /> CSV</Button>}
            {!draft && <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[var(--ek-primary)]" checked={round.showComments} onChange={(e) => m.update.mutate({ id: round.id, patch: { showComments: e.target.checked } }, { onError: fail })} /> Show judges&apos; comments to teams</label>}
          </div>
          {note && <p role="status" className="text-sm text-success">{note}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <div className="flex gap-1 border-b text-sm" role="tablist">
            {(['setup', 'results'] as const).map((t) => <button key={t} role="tab" aria-selected={panel === t} onClick={() => setPanel(t)} className={cn('border-b-2 px-3 py-1.5 font-medium', panel === t ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground')}>{t === 'setup' ? 'Judges & teams' : 'Leaderboard'}</button>)}
          </div>

          {panel === 'results' ? (draft ? <p className="text-sm text-muted-foreground">Open the round to start scoring. The leaderboard fills in as judges submit scores.</p> : <Leaderboard eventId={eventId} round={round} />) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <section>
                <h3 className="text-sm font-semibold">Judges</h3>
                <p className="mb-2 text-xs text-muted-foreground">Members of your organization. A judge never sees or scores a team they belong to.</p>
                {members.isPending && can(PERMISSIONS.USER_VIEW) ? <ListSkeleton rows={2} /> : !can(PERMISSIONS.USER_VIEW) ? <p className="text-sm text-muted-foreground">Ask an organization admin to choose judges (it needs access to the member list).</p> : (
                  <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
                    {(members.data ?? []).filter((u) => u.isActive).map((u) => (
                      <li key={u.id}>
                        <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted">
                          <input type="checkbox" className="accent-[var(--ek-primary)]" checked={judgeIds.includes(u.id)} disabled={m.judges.isPending}
                            onChange={(e) => m.judges.mutate({ id: round.id, userIds: e.target.checked ? [...judgeIds, u.id] : judgeIds.filter((x) => x !== u.id) }, { onSuccess: ok(), onError: fail })} />
                          <span className="min-w-0 truncate">{u.name} <span className="text-xs text-muted-foreground">{u.email}</span></span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h3 className="text-sm font-semibold">Teams in this round</h3>
                {draft && (
                  <div className="my-2 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" disabled={m.addEntries.isPending} onClick={() => m.addEntries.mutate({ id: round.id, body: { all: true } }, { onSuccess: (r) => ok(`${r.added} teams added.`)(), onError: fail })}>Add all teams</Button>
                    {earlier.length > 0 && (
                      <span className="flex flex-wrap items-center gap-1.5 text-sm">
                        or top
                        <Input aria-label="How many teams go through" className="h-8 w-14" type="number" min={1} value={top} onChange={(e) => setTop(e.target.value)} />
                        from
                        <select aria-label="Earlier round" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm">
                          <option value="">choose…</option>{earlier.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                        <Button size="sm" variant="outline" disabled={!from || m.addEntries.isPending} onClick={() => m.addEntries.mutate({ id: round.id, body: { fromRoundId: from, top: Number(top) || 1 } }, { onSuccess: (r) => ok(`${r.added} teams shortlisted.`)(), onError: fail })}>Shortlist</Button>
                      </span>
                    )}
                  </div>
                )}
                {entries.isPending ? <ListSkeleton rows={2} /> : entries.data && entries.data.length > 0 ? (
                  <ul className="flex flex-wrap gap-2">
                    {entries.data.map((t) => (
                      <li key={t.id} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pl-3 text-sm" style={{ paddingRight: draft ? '0.25rem' : '0.75rem' }}>
                        {t.name}
                        {draft && <button type="button" aria-label={`Remove ${t.name}`} onClick={() => m.removeEntry.mutate({ id: round.id, teamId: t.id }, { onError: fail })} className="grid size-6 place-items-center rounded-full hover:bg-background"><X className="size-3.5" /></button>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted-foreground">No teams yet. Create teams on the Teams tab first.</p>}
              </section>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** Organizer view of judging: rounds, criteria, judges, teams, live leaderboard and results. */
export function JudgingPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.JUDGING_MANAGE, eventId);
  const q = useRounds(org.id, eventId, allowed);
  const m = useRoundMutations(org.id, eventId);
  const [editing, setEditing] = useState<Round | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Round | null>(null);
  const [delError, setDelError] = useState<string | null>(null);

  if (!allowed) return <PermissionDenied />;
  if (q.isPending) return <ListSkeleton rows={3} />;
  if (q.isError) return <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Judging</h2>
          <p className="text-sm text-muted-foreground">Rounds with criteria, judges and teams. Judges score from their own page (<span className="font-medium text-foreground">Judging</span> under My events); you publish the results.</p>
        </div>
        <Button onClick={() => setEditing('new')}><Plus /> New round</Button>
      </div>
      {q.data.length === 0 ? (
        <div className="rounded-xl border bg-card shadow-sm">
          <EmptyState title="No rounds yet" action={<Button onClick={() => setEditing('new')}><Plus /> Create a round</Button>}>
            A round is one judging session: pick the criteria, the judges and the teams, open it, and watch the leaderboard fill in.
          </EmptyState>
        </div>
      ) : <ul className="space-y-4">{q.data.map((r) => <RoundCard key={r.id} round={r} rounds={q.data} eventId={eventId} onEdit={() => setEditing(r)} onDelete={() => { setDelError(null); setDeleting(r); }} />)}</ul>}

      {editing && <RoundDialog eventId={eventId} round={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this round?"
        description={deleting ? `"${deleting.name}" will be removed.${delError ? ` ${delError}` : ''}` : ''}
        confirmLabel="Delete" pending={m.remove.isPending}
        onConfirm={() => deleting && m.remove.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => setDelError(errText(e)) })}
      />
    </div>
  );
}
