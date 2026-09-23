import { useState } from 'react';
import { Plus, Shield, X } from 'lucide-react';
import { ApiError } from '@/api/client';
import type { Member } from '@/api/types';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useEvents } from '@/features/events/events.api';
import { useAddMember, useAssignRole, useMembers, useRemoveRoleAssignment } from '@/features/members/members.api';
import { useOrgRoles } from '@/features/roles/roles.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

function AddMemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { org } = useOrg();
  const roles = useOrgRoles(org.id, open);
  const events = useEvents(org.id);
  const addMember = useAddMember(org.id);
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [eventId, setEventId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setEmail(''); setRoleId(''); setEventId(''); setError(null); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return setError('Enter their email address.');
    if (!roleId) return setError('Pick a starting role.');
    addMember.mutate(
      { email: email.trim(), roleId, eventId: eventId || null },
      { onSuccess: () => { onOpenChange(false); reset(); }, onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not add them.') },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>Add someone to {org.name}</DialogTitle>
            <DialogDescription>They need an Event Karwalo account already — ask them to sign up first if they don't have one.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="am-email">Email</Label>
            <Input id="am-email" type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="am-role">Starting role</Label>
              <select id="am-role" className={selectClass} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                <option value="">Choose…</option>
                {roles.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="am-event">Limited to event</Label>
              <select id="am-event" className={selectClass} value={eventId} onChange={(e) => setEventId(e.target.value)}>
                <option value="">Whole organization</option>
                {events.data?.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
              </select>
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={addMember.isPending}>{addMember.isPending ? 'Adding…' : 'Add to organization'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ManageRolesDialog({ member, onOpenChange }: { member: Member | null; onOpenChange: (o: boolean) => void }) {
  const { org } = useOrg();
  const roles = useOrgRoles(org.id, member !== null);
  const events = useEvents(org.id);
  const assign = useAssignRole(org.id);
  const remove = useRemoveRoleAssignment(org.id);
  const [roleId, setRoleId] = useState('');
  const [eventId, setEventId] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!member) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleId) return setError('Pick a role to add.');
    assign.mutate(
      { userId: member.id, roleId, eventId: eventId || null },
      { onSuccess: () => { setRoleId(''); setEventId(''); setError(null); }, onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not assign that role.') },
    );
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{member.name}'s roles</DialogTitle>
          <DialogDescription>A person can hold more than one role at once, each optionally limited to a single event.</DialogDescription>
        </DialogHeader>

        <ul className="space-y-1.5">
          {member.roleAssignments.map((a) => (
            <li key={a.assignmentId} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
              <span><span className="font-medium">{a.roleName}</span>{a.eventName && <span className="text-muted-foreground"> · {a.eventName}</span>}</span>
              <Button
                variant="ghost" size="icon-sm" aria-label={`Remove ${a.roleName}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate({ userId: member.id, assignmentId: a.assignmentId })}
              >
                <X />
              </Button>
            </li>
          ))}
          {member.roleAssignments.length === 0 && <p className="text-sm text-muted-foreground">No roles yet.</p>}
        </ul>

        <form onSubmit={submit} className="space-y-3 border-t pt-4" noValidate>
          <p className="text-sm font-medium">Add a role</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <select aria-label="Role to add" className={selectClass} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              <option value="">Choose a role…</option>
              {roles.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select aria-label="Limit to event" className={selectClass} value={eventId} onChange={(e) => setEventId(e.target.value)}>
              <option value="">Whole organization</option>
              {events.data?.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
            </select>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="sm" disabled={assign.isPending}><Plus /> {assign.isPending ? 'Adding…' : 'Add role'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MembersPage() {
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.USER_VIEW);
  const canManage = can(PERMISSIONS.USER_UPDATE);
  const canAdd = can(PERMISSIONS.USER_CREATE);
  const { data, isPending, isError, error, refetch } = useMembers(org.id, allowed);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState<Member | null>(null);

  if (!allowed) return <PermissionDenied />;

  const managingLive = managing ? (data?.find((m) => m.id === managing.id) ?? managing) : null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">People</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everyone with access to {org.name}, and the roles they hold.</p>
        </div>
        {canAdd && <Button onClick={() => setAdding(true)}><Plus /> Add member</Button>}
      </div>

      <div className="mt-8">
        {isPending && <ListSkeleton />}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data && data.length === 0 && <EmptyState title="No one here yet">People you add to {org.name} will appear here.</EmptyState>}
        {data && data.length > 0 && (
          <ul className="divide-y rounded-xl border bg-card shadow-sm">
            {data.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ek-secondary text-sm font-semibold text-white">{m.name.charAt(0)}</span>
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block truncate font-medium">{m.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">{m.email}</span>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {m.roleAssignments.map((a) => (
                    <Badge key={a.assignmentId} variant="secondary">{a.roleName}{a.eventName && ` · ${a.eventName}`}</Badge>
                  ))}
                </span>
                {canManage && <Button variant="outline" size="sm" onClick={() => setManaging(m)}><Shield /> Manage roles</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {canAdd && <AddMemberDialog open={adding} onOpenChange={setAdding} />}
      {canManage && <ManageRolesDialog member={managingLive} onOpenChange={(o) => !o && setManaging(null)} />}
    </div>
  );
}
