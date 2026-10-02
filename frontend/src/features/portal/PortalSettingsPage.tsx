import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PERMISSIONS } from '@/config/permissions';
import { useOrg } from '@/hooks/useOrg';
import { cn } from '@/lib/utils';
import { TYPE_LABEL, usePortalSettings, useSavePortalSettings, type ParticipantType, type PortalCardKey, type PortalSettings } from './portal.api';

const TYPES: ParticipantType[] = ['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE'];
const CARDS: { key: PortalCardKey; label: string; hint: string }[] = [
  { key: 'pass', label: 'Entry pass (QR)', hint: 'The code shown at the entrance.' },
  { key: 'updates', label: 'Updates', hint: 'Announcements that reach them (by audience).' },
  { key: 'schedule', label: 'Schedule', hint: 'The whole programme.' },
  { key: 'mySessions', label: 'My sessions', hint: 'Sessions they are assigned to.' },
  { key: 'tasks', label: 'My tasks', hint: 'Tasks assigned to their account.' },
  { key: 'shifts', label: 'Shifts', hint: 'Volunteer shifts to pick from.' },
  { key: 'todo', label: 'To do', hint: 'Forms you pointed at this kind of person.' },
  { key: 'certificates', label: 'Certificate', hint: 'Once issued.' },
  { key: 'feedback', label: 'Feedback prompt', hint: 'A link to the feedback form.' },
  { key: 'team', label: 'Team', hint: 'Their team and join code (needs teams switched on below).' },
  { key: 'results', label: 'Judging results', hint: 'Rank and scores, only for rounds you publish.' },
];

/** Event > Portal: what each kind of person sees on their page, and a welcome note for each. */
export function PortalSettingsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.EVENT_UPDATE, eventId);
  const q = usePortalSettings(org.id, eventId, allowed);
  const save = useSavePortalSettings(org.id, eventId);
  const [draft, setDraft] = useState<PortalSettings>({ hidden: {}, welcome: {}, teams: { enabled: false, maxSize: 4 } });
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => { if (q.data && !dirty) setDraft({ hidden: q.data.hidden ?? {}, welcome: q.data.welcome ?? {}, teams: q.data.teams ?? { enabled: false, maxSize: 4 } }); }, [q.data, dirty]);

  if (!allowed) return <PermissionDenied />;
  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) return <ErrorState message="Could not load the portal settings." onRetry={() => void q.refetch()} />;

  const shown = (t: ParticipantType, c: PortalCardKey) => !(draft.hidden[t] ?? []).includes(c);
  const toggle = (t: ParticipantType, c: PortalCardKey) => {
    setDraft((d) => {
      const cur = d.hidden[t] ?? [];
      return { ...d, hidden: { ...d.hidden, [t]: cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c] } };
    });
    setDirty(true); setMsg(null);
  };
  const setNote = (t: ParticipantType, v: string) => { setDraft((d) => ({ ...d, welcome: { ...d.welcome, [t]: v } })); setDirty(true); setMsg(null); };

  const onSave = () => save.mutate(draft, {
    onSuccess: () => { setDirty(false); setMsg({ tone: 'ok', text: 'Saved. People see the change the next time they open their page.' }); },
    onError: (e) => setMsg({ tone: 'err', text: e instanceof ApiError ? e.message : 'Could not save. Please try again.' }),
  });

  return (
    <div className="max-w-4xl space-y-6 pb-24">
      <div>
        <h2 className="text-2xl font-semibold">Participant portal</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          What people see on their event page (open by reference code, or under <span className="font-medium text-foreground">My events</span> after signing in).
          Set who someone is, per registration, in <span className="font-medium text-foreground">Responses</span>. Their status and registration details always show.
        </p>
      </div>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <h3 className="text-lg font-semibold">Cards for each kind of person</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">Untick a card to hide it from that kind of person. Someone who is two things (say attendee and volunteer) sees a card if either allows it.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">Card</th>
                {TYPES.map((t) => <th key={t} scope="col" className="px-2 py-2 text-center font-medium">{TYPE_LABEL[t]}</th>)}
              </tr>
            </thead>
            <tbody>
              {CARDS.map((c) => (
                <tr key={c.key} className="border-b last:border-0">
                  <th scope="row" className="py-2.5 pr-3 text-left font-normal"><span className="block font-medium">{c.label}</span><span className="block text-xs text-muted-foreground">{c.hint}</span></th>
                  {TYPES.map((t) => (
                    <td key={t} className="px-2 py-2.5 text-center">
                      <input type="checkbox" className="size-4 accent-[var(--ek-primary)]" aria-label={`${c.label} for ${TYPE_LABEL[t]}`} checked={shown(t, c.key)} onChange={() => toggle(t, c.key)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <h3 className="text-lg font-semibold">Teams</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">Let approved participants form teams from their portal: one creates a team and shares its code, the others join. You can always manage teams yourself on the Teams tab.</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4 accent-[var(--ek-primary)]" checked={draft.teams.enabled} onChange={(e) => { setDraft((d) => ({ ...d, teams: { ...d.teams, enabled: e.target.checked } })); setDirty(true); setMsg(null); }} /> Let participants form teams</label>
          <label className="flex items-center gap-2 text-sm">Largest team
            <input type="number" min={1} max={20} aria-label="Largest team size" className="h-9 w-20 rounded-lg border border-input bg-transparent px-2 text-center" value={draft.teams.maxSize} onChange={(e) => { setDraft((d) => ({ ...d, teams: { ...d.teams, maxSize: Math.min(20, Math.max(1, Number(e.target.value) || 1)) } })); setDirty(true); setMsg(null); }} />
          </label>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <h3 className="text-lg font-semibold">Welcome notes</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">A short message at the top of their page: where to report, dress code, what to bring. Leave blank for none.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {TYPES.map((t) => (
            <div key={t} className="space-y-1.5">
              <Label htmlFor={`wn-${t}`}>{TYPE_LABEL[t]}s</Label>
              <Textarea id={`wn-${t}`} rows={3} maxLength={600} value={draft.welcome[t] ?? ''} onChange={(e) => setNote(t, e.target.value)} />
            </div>
          ))}
        </div>
      </section>

      <div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-xl border bg-card/95 p-3 shadow-md backdrop-blur">
        <Button onClick={onSave} disabled={!dirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        <a href="/me" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">Open My events <ExternalLink className="size-3.5" /></a>
        {msg && <p role={msg.tone === 'err' ? 'alert' : 'status'} className={cn('text-sm', msg.tone === 'err' ? 'text-destructive' : 'text-success')}>{msg.text}</p>}
        {dirty && !msg && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
      </div>
    </div>
  );
}
