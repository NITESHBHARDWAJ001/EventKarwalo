import { useState } from 'react';
import { Copy, Lock, Trophy, Users } from 'lucide-react';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useMyTeam, type PortalView } from './portal.api';

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`; };

/** The participant's team: create one, join with a code, or manage the one they are on. */
export function TeamCard({ slug, team }: { slug: string; team: NonNullable<PortalView['team']> }) {
  const api = useMyTeam(slug);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [rename, setRename] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = team.team;
  const run = <T,>(m: { mutate: (v: T, o: { onError: (e: unknown) => void; onSuccess?: () => void }) => void }, v: T, onSuccess?: () => void) => { setError(null); m.mutate(v, { onError: (e) => setError(errText(e)), onSuccess }); };

  return (
    <section id="team" className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <h2 className="flex items-center gap-2 font-heading text-xl font-semibold"><Users className="size-5 text-primary" />{t ? 'Your team' : 'Team up'}</h2>

      {!t ? (
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2) run(api.create, name.trim(), () => setName('')); }}>
            <label htmlFor="team-name" className="text-sm font-medium">Start a team</label>
            <p className="text-xs text-muted-foreground">You become the leader and get a code to share (up to {team.maxSize} people).</p>
            <Input id="team-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Team name" />
            <Button type="submit" disabled={name.trim().length < 2 || api.create.isPending}>Create team</Button>
          </form>
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) run(api.join, code.trim(), () => setCode('')); }}>
            <label htmlFor="team-code" className="text-sm font-medium">Join a team</label>
            <p className="text-xs text-muted-foreground">Ask your team leader for the 8-character code.</p>
            <Input id="team-code" value={code} maxLength={12} className="font-mono uppercase" onChange={(e) => setCode(e.target.value)} placeholder="Team code" />
            <Button type="submit" variant="outline" disabled={!code.trim() || api.join.isPending}>Join team</Button>
          </form>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              {rename === null ? <p className="text-lg font-semibold">{t.name}</p> : (
                <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(api.rename, rename.trim(), () => setRename(null)); }}>
                  <Input aria-label="Team name" value={rename} maxLength={60} onChange={(e) => setRename(e.target.value)} className="h-9 w-56" />
                  <Button type="submit" size="sm" disabled={rename.trim().length < 2 || api.rename.isPending}>Save</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setRename(null)}>Cancel</Button>
                </form>
              )}
              <p className="text-sm text-muted-foreground">{t.members.length} of {t.capacity} people{t.isLeader ? ' · you lead this team' : ''}</p>
            </div>
            {t.locked && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground"><Lock className="size-3" /> Locked: judging has started</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Team code</span>
            <code className="font-mono text-base font-semibold tracking-wider">{t.joinCode}</code>
            <Button type="button" size="sm" variant="ghost" onClick={() => { void navigator.clipboard?.writeText(t.joinCode); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy /> {copied ? 'Copied' : 'Copy'}</Button>
            <span className="text-xs text-muted-foreground">Share it only with your teammates.</span>
          </div>

          <ul className="space-y-1.5">
            {t.members.map((m) => (
              <li key={m.userId} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                <span>{m.name}{m.isLeader && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">Leader</span>}</span>
                {t.isLeader && !m.isLeader && !t.locked && <Button size="sm" variant="ghost" disabled={api.removeMember.isPending} onClick={() => run(api.removeMember, m.userId)}>Remove</Button>}
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap gap-2">
            {t.isLeader && !t.locked && rename === null && <Button size="sm" variant="outline" onClick={() => setRename(t.name)}>Rename</Button>}
            {!t.locked && <Button size="sm" variant="outline" disabled={api.leave.isPending} onClick={() => { if (window.confirm('Leave this team?')) run(api.leave, undefined); }}>Leave team</Button>}
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </section>
  );
}

/** Results of judging rounds the organizer has published, for the person's own team only. */
export function ResultsCard({ results }: { results: PortalView['results'] }) {
  return (
    <section id="results" className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <h2 className="flex items-center gap-2 font-heading text-xl font-semibold"><Trophy className="size-5 text-primary" />Results</h2>
      <ul className="mt-4 space-y-4">
        {results.map((r) => (
          <li key={r.round} className="rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{r.round}</p>
              <p className="text-sm"><span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', r.rank === 1 ? 'bg-warning/20 text-warning' : 'bg-muted')}>{ordinal(r.rank)} of {r.of}</span>{r.total !== null && <span className="ml-2 tabular-nums text-muted-foreground">{r.total}%</span>}</p>
            </div>
            <ul className="mt-3 space-y-2">
              {r.criteria.map((c) => (
                <li key={c.label} className="text-sm">
                  <div className="flex justify-between"><span>{c.label}</span><span className="tabular-nums text-muted-foreground">{c.percent}%</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, c.percent)}%` }} /></div>
                </li>
              ))}
            </ul>
            {r.comments.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t pt-3">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Judges&apos; feedback</p>
                {r.comments.map((c, i) => <p key={i} className="text-sm text-muted-foreground">“{c}”</p>)}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
