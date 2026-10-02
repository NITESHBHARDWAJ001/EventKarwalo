import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Copy, Lock, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PERMISSIONS } from '@/config/permissions';
import { useOrg } from '@/hooks/useOrg';
import { useTeamMutations, useTeams, useUnassigned, type TeamRow } from './judging.api';

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

function NewTeamDialog({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const { org } = useOrg();
  const m = useTeamMutations(org.id, eventId);
  const people = useUnassigned(org.id, eventId);
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('4');
  const [leader, setLeader] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cap = Number(capacity);
    if (name.trim().length < 2) return setError('Give the team a name.');
    if (!Number.isInteger(cap) || cap < 1 || cap > 20) return setError('Team size must be between 1 and 20.');
    setError(null);
    m.create.mutate({ name: name.trim(), capacity: cap, memberUserIds: leader ? [leader] : [] }, { onSuccess: onClose, onError: (err) => setError(errText(err)) });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>New team</DialogTitle>
            <DialogDescription>Participants can also create their own teams from their portal once you switch that on.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="nt-name">Team name</Label><Input id="nt-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="nt-cap">Team size (max)</Label><Input id="nt-cap" type="number" min={1} max={20} value={capacity} onChange={(e) => setCapacity(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="nt-lead">First member (leader)</Label>
              <select id="nt-lead" value={leader} onChange={(e) => setLeader(e.target.value)} className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                <option value="">Add people later</option>
                {(people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={m.create.isPending}>{m.create.isPending ? 'Creating…' : 'Create team'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TeamCard({ team, eventId, onDelete }: { team: TeamRow; eventId: string; onDelete: () => void }) {
  const { org } = useOrg();
  const m = useTeamMutations(org.id, eventId);
  const people = useUnassigned(org.id, eventId);
  const [pick, setPick] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = team.members.length >= team.capacity;

  return (
    <li className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold">{team.name}{team.locked && <span title="Judging has started" className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground"><Lock className="size-3" /> Locked</span>}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{team.members.length}/{team.capacity} people · join code <code className="font-mono font-medium text-foreground">{team.joinCode}</code>
            <button type="button" aria-label="Copy join code" className="ml-1 inline-grid size-6 place-items-center rounded align-middle hover:bg-muted" onClick={() => { void navigator.clipboard?.writeText(team.joinCode); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              <Copy className="size-3.5" />
            </button>{copied && <span className="ml-1 text-xs text-success">Copied</span>}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label={`Delete ${team.name}`} onClick={onDelete}><Trash2 /></Button>
      </div>

      <ul className="mt-3 flex flex-wrap gap-2">
        {team.members.map((p) => (
          <li key={p.userId} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-1 pl-3 text-sm" title={p.email}>
            {p.name}{p.isLeader && <span className="text-xs text-muted-foreground"> (leader)</span>}
            <button type="button" aria-label={`Remove ${p.name}`} disabled={m.removeMember.isPending} onClick={() => m.removeMember.mutate({ id: team.id, userId: p.userId }, { onError: (e) => setError(errText(e)) })} className="grid size-6 place-items-center rounded-full hover:bg-background"><X className="size-3.5" /></button>
          </li>
        ))}
        {team.members.length === 0 && <li className="text-sm text-muted-foreground">No members yet.</li>}
      </ul>

      {!full && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label={`Add a person to ${team.name}`} value={pick} onChange={(e) => setPick(e.target.value)} className="h-9 min-w-48 rounded-lg border border-input bg-transparent px-2 text-sm">
            <option value="">{people.data?.length ? 'Add a person…' : 'Nobody left to add'}</option>
            {(people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!pick || m.addMember.isPending} onClick={() => m.addMember.mutate({ id: team.id, userId: pick }, { onSuccess: () => setPick(''), onError: (e) => setError(errText(e)) })}><UserPlus /> Add</Button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </li>
  );
}

/** Organizer view of teams: who is on which team, and manual create / add / remove. */
export function TeamsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.JUDGING_MANAGE, eventId);
  const q = useTeams(org.id, eventId, allowed);
  const m = useTeamMutations(org.id, eventId);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<TeamRow | null>(null);

  if (!allowed) return <PermissionDenied />;
  if (q.isPending) return <ListSkeleton rows={3} />;
  if (q.isError) return <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Teams</h2>
          <p className="text-sm text-muted-foreground">Only approved participants can be on a team, one team each. Teams are what gets judged.</p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus /> New team</Button>
      </div>
      {q.data.length === 0 ? (
        <div className="rounded-xl border bg-card shadow-sm">
          <EmptyState title="No teams yet" action={<Button onClick={() => setCreating(true)}><Plus /> Create a team</Button>}>
            Create teams here, or switch on <span className="font-medium">Let participants form teams</span> in the Portal tab so they create and join their own with a code.
          </EmptyState>
        </div>
      ) : <ul className="space-y-3">{q.data.map((t) => <TeamCard key={t.id} team={t} eventId={eventId} onDelete={() => setDeleting(t)} />)}</ul>}

      {creating && <NewTeamDialog eventId={eventId} onClose={() => setCreating(false)} />}
      <ConfirmDialog
        open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this team?"
        description={deleting ? `"${deleting.name}" and any scores it received will be removed. Its ${deleting.members.length} member${deleting.members.length === 1 ? '' : 's'} will be free to join another team.` : ''}
        confirmLabel="Delete" pending={m.remove.isPending}
        onConfirm={() => deleting && m.remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </div>
  );
}
