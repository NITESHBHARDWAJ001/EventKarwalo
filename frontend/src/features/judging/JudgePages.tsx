import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { ApiError } from '@/api/client';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useJudgeRound, useJudgeRounds, useSubmitScore, type Criterion, type JudgeDetail } from './judging.api';

const STATUS_TONE = { OPEN: 'bg-success/15 text-success', CLOSED: 'bg-muted text-muted-foreground', DRAFT: 'bg-muted text-muted-foreground' } as const;

/** Same formula as the server (backend/.../judging-math.ts): a weighted percentage. The server is authoritative. */
function preview(criteria: Criterion[], values: Record<string, number | ''>): number | null {
  const filled = criteria.every((c) => typeof values[c.id] === 'number');
  if (!filled) return null;
  const w = criteria.reduce((n, c) => n + c.weight, 0);
  if (!w) return 0;
  return Math.round((criteria.reduce((n, c) => n + c.weight * ((values[c.id] as number) / c.maxScore), 0) / w) * 10000) / 100;
}

/** /me/judging — the rounds this person has been asked to judge. */
export function JudgeHomePage() {
  const q = useJudgeRounds();
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="text-3xl font-semibold">Judging</h1>
      <p className="mt-1 text-sm text-muted-foreground">Rounds you have been asked to score. Your scores are private to the organizers.</p>
      {q.isPending ? <div className="mt-8"><ListSkeleton rows={3} /></div>
        : q.isError ? <ErrorState message="Could not load your rounds." onRetry={() => void q.refetch()} />
        : q.data.length === 0 ? <EmptyState title="Nothing to judge yet">When an organizer opens a round and adds you as a judge, it appears here.</EmptyState>
        : (
          <ul className="mt-8 space-y-3">
            {q.data.map((r) => (
              <li key={r.roundId}>
                <Link to={`/me/judging/${r.roundId}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
                  <div className="min-w-0">
                    <p className="font-heading text-lg font-semibold">{r.name}</p>
                    <p className="text-sm text-muted-foreground">{r.event?.name}</p>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="tabular-nums text-muted-foreground">{r.scored}/{r.teams} scored</span>
                    <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', STATUS_TONE[r.status])}>{r.status === 'OPEN' ? 'Open' : 'Closed'}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </main>
  );
}

function TeamScoreCard({ roundId, criteria, team, open }: { roundId: string; criteria: Criterion[]; team: JudgeDetail['teams'][number]; open: boolean }) {
  const submit = useSubmitScore(roundId);
  const [values, setValues] = useState<Record<string, number | ''>>(() => Object.fromEntries(criteria.map((c) => [c.id, team.values?.[c.id] ?? ''])));
  const [comment, setComment] = useState(team.comment);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [savedOnce, setSavedOnce] = useState(team.values !== null);
  const total = preview(criteria, values);

  const save = () => {
    setErrors({}); setMessage(null);
    const payload: Record<string, number> = {};
    for (const c of criteria) if (typeof values[c.id] === 'number') payload[c.id] = values[c.id] as number;
    submit.mutate({ teamId: team.teamId, values: payload, comment }, {
      onSuccess: () => { setSavedOnce(true); setMessage('Saved'); },
      onError: (e) => {
        if (e instanceof ApiError && e.code === 'SCORE_INVALID') setErrors(e.details as Record<string, string>);
        setMessage(e instanceof ApiError ? e.message : 'Could not save. Please try again.');
      },
    });
  };

  return (
    <li className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-heading text-xl font-semibold">{team.name}</h2>
          {team.members.length > 0 && <p className="text-sm text-muted-foreground">{team.members.join(', ')}</p>}
        </div>
        <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', savedOnce ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning')}>
          {savedOnce ? <><Check className="size-3" /> Scored</> : 'Not scored'}
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {criteria.map((c) => (
          <div key={c.id} className="grid grid-cols-[1fr_6.5rem] items-center gap-3">
            <label htmlFor={`sc-${team.teamId}-${c.id}`} className="min-w-0 text-sm">
              <span className="font-medium">{c.label}</span>
              <span className="block text-xs text-muted-foreground">out of {c.maxScore}{c.weight !== 1 ? ` · weight ${c.weight}` : ''}</span>
              {errors[c.id] && <span role="alert" className="block text-xs text-destructive">{errors[c.id]}</span>}
            </label>
            <input
              id={`sc-${team.teamId}-${c.id}`} type="number" inputMode="decimal" min={0} max={c.maxScore} step={0.5} disabled={!open}
              value={values[c.id]} onChange={(e) => setValues((v) => ({ ...v, [c.id]: e.target.value === '' ? '' : Number(e.target.value) }))}
              className={cn('h-11 w-full rounded-lg border bg-transparent px-3 text-center text-lg tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60', errors[c.id] ? 'border-destructive' : 'border-input')}
            />
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-1.5">
        <label htmlFor={`cm-${team.teamId}`} className="text-sm font-medium">Comment <span className="font-normal text-muted-foreground">(optional; teams see it only if the organizer allows)</span></label>
        <Textarea id={`cm-${team.teamId}`} rows={2} maxLength={1000} disabled={!open} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Total: <span className="font-semibold tabular-nums text-foreground">{total === null ? '—' : `${total}%`}</span></p>
        <div className="flex items-center gap-3">
          {message && <span role={message === 'Saved' ? 'status' : 'alert'} className={cn('text-sm', message === 'Saved' ? 'text-success' : 'text-destructive')}>{message}</span>}
          <Button onClick={save} disabled={!open || submit.isPending}>{submit.isPending ? 'Saving…' : savedOnce ? 'Update score' : 'Save score'}</Button>
        </div>
      </div>
    </li>
  );
}

/** /me/judging/:roundId — score each team. */
export function JudgeRoundPage() {
  const { roundId = '' } = useParams();
  const q = useJudgeRound(roundId);
  if (q.isPending) return <div className="mx-auto max-w-3xl px-5 py-10"><ListSkeleton rows={3} /></div>;
  if (q.isError) {
    return (
      <div className="grid place-items-center px-5 py-20">
        {q.error instanceof ApiError && q.error.status === 404
          ? <EmptyState title="We couldn't find that round" action={<Link to="/me/judging" className="text-sm font-medium text-primary hover:underline">Back to judging</Link>}>It may not be open yet, or you may not be a judge for it.</EmptyState>
          : <ErrorState message="Could not load this round." onRetry={() => void q.refetch()} />}
      </div>
    );
  }
  const { round, event, criteria, teams } = q.data;
  const open = round.status === 'OPEN';
  const scored = teams.filter((t) => t.values !== null).length;
  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Link to="/me/judging" className="text-sm text-muted-foreground hover:text-foreground">← All rounds</Link>
      <h1 className="mt-2 text-3xl font-semibold">{round.name}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{event?.name} · {scored} of {teams.length} scored</p>
      {!open && <p role="status" className="mt-4 rounded-lg border bg-muted/50 px-4 py-3 text-sm">This round is closed. Scores are locked; you can still see what you gave.</p>}
      {teams.length === 0 ? <div className="mt-8"><EmptyState title="No teams to score">Teams you belong to are never shown to you.</EmptyState></div> : (
        <ul className="mt-6 space-y-4">
          {teams.map((t) => <TeamScoreCard key={t.teamId + JSON.stringify(t.values)} roundId={roundId} criteria={criteria} team={t} open={open} />)}
        </ul>
      )}
    </main>
  );
}
