import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import type { RoleSummary } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RoleFormDialog } from '@/features/roles/RoleFormDialog';
import {
  useCreatePermission, useCreatePlatformRole, useDeletePermission, useDeletePlatformRole,
  usePlatformPermissions, usePlatformRoles, useUpdatePlatformRole, type RoleInput,
} from '@/features/roles/roles.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { ActivityTab, OrganizationsTab, PlatformOverview, SwitchesTab, UsersTab } from '@/features/platform/PlatformTabs';
import { useSession } from '@/stores/session.store';

const ALL_SCOPES = ['GLOBAL', 'ORGANIZATION', 'EVENT', 'SUB_EVENT', 'ASSIGNED_ONLY'] as const;
const SCOPE_LABEL: Record<string, string> = { GLOBAL: 'Platform', ORGANIZATION: 'Organization', EVENT: 'Event', SUB_EVENT: 'Sub-event', ASSIGNED_ONLY: 'Assigned only' };

function NewPermissionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const create = useCreatePermission();
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setKey(''); setDescription(''); setError(null); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/.test(key.trim())) return setError('Must look like "resource.action", e.g. "sponsor.manage".');
    create.mutate(
      { key: key.trim(), description: description.trim() || undefined },
      { onSuccess: () => { onOpenChange(false); reset(); }, onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not create it.') },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>New permission</DialogTitle>
            <DialogDescription>Adds a key to the catalog so roles can grant it. It has no effect until code checks for it.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="np-key">Key</Label>
            <Input id="np-key" autoFocus value={key} onChange={(e) => setKey(e.target.value)} placeholder="resource.action" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="np-desc">Description</Label>
            <Input id="np-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What holding this lets someone do" />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create permission'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PermissionsTab() {
  const { data, isPending, isError, error, refetch } = usePlatformPermissions();
  const del = useDeletePermission();
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<{ id: string; key: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; action: string; description: string | null }[]>();
    for (const p of data ?? []) map.set(p.resource, [...(map.get(p.resource) ?? []), { id: p.id, action: p.action, description: p.description }]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [data]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-sm text-muted-foreground">Every permission key roles can grant. A new one does nothing until a developer wires a check for it into the code.</p>
        <Button onClick={() => setCreating(true)}><Plus /> New permission</Button>
      </div>
      <div className="mt-5">
        {isPending && <ListSkeleton />}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data && (
          <div className="grid gap-4 sm:grid-cols-2">
            {groups.map(([resource, items]) => (
              <div key={resource} className="rounded-xl border bg-card p-4 shadow-sm">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{resource}</p>
                <ul className="mt-2 space-y-1.5">
                  {items.map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-2 text-sm">
                      <span><span className="font-medium">{i.action}</span>{i.description && <span className="text-muted-foreground"> — {i.description}</span>}</span>
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${resource}.${i.action}`} onClick={() => setToDelete({ id: i.id, key: `${resource}.${i.action}` })}><Trash2 /></Button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
      <NewPermissionDialog open={creating} onOpenChange={setCreating} />
      <ConfirmDialog
        open={toDelete !== null} onOpenChange={(o) => { if (!o) { setToDelete(null); setDeleteError(null); } }}
        title={`Delete "${toDelete?.key}"?`} confirmLabel="Delete permission" pending={del.isPending}
        description={deleteError ?? 'This only works while no role currently grants it.'}
        onConfirm={() => toDelete && del.mutate(toDelete.id, { onSuccess: () => setToDelete(null), onError: (e) => setDeleteError(e instanceof ApiError ? e.message : 'Could not delete it.') })}
      />
    </div>
  );
}

function RolesTab() {
  const { data, isPending, isError, error, refetch } = usePlatformRoles();
  const permissions = usePlatformPermissions();
  const create = useCreatePlatformRole();
  const del = useDeletePlatformRole();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<RoleSummary | null>(null);
  const [toDelete, setToDelete] = useState<RoleSummary | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const update = useUpdatePlatformRole(editing?.id ?? '');

  const selected = data?.find((r) => r.id === selectedId) ?? data?.[0];
  const groups = useMemo(() => {
    if (!selected) return [];
    const map = new Map<string, { action: string; scope: string }[]>();
    for (const p of selected.permissions) {
      const [resource, action] = p.key.split('.') as [string, string];
      map.set(resource, [...(map.get(resource) ?? []), { action, scope: p.scope }]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [selected]);

  const submitCreate = (input: RoleInput) => {
    setFormError(null);
    create.mutate(input, { onSuccess: (role) => { setCreating(false); setSelectedId(role.id); }, onError: (e) => setFormError(e instanceof ApiError ? e.message : 'Could not create the role.') });
  };
  const submitUpdate = (input: RoleInput) => {
    setFormError(null);
    update.mutate(input, { onSuccess: () => setEditing(null), onError: (e) => setFormError(e instanceof ApiError ? e.message : 'Could not update the role.') });
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-sm text-muted-foreground">Roles available to every organization on the platform.</p>
        <Button onClick={() => setCreating(true)}><Plus /> New system role</Button>
      </div>
      <div className="mt-5">
        {isPending && <ListSkeleton />}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data && data.length === 0 && <EmptyState title="No roles found" />}
        {data && selected && (
          <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <ul className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible" role="tablist" aria-label="System roles">
              {data.map((r) => (
                <li key={r.id} className="shrink-0">
                  <button
                    role="tab" aria-selected={r.id === selected.id} onClick={() => setSelectedId(r.id)}
                    className={cn('flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted', r.id === selected.id && 'border-primary/40 bg-primary/5 text-primary')}
                  >
                    {r.name}
                    <span className="text-xs text-muted-foreground tabular-nums">{r.permissions.length}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-semibold">{selected.name}</h2>
                  {!selected.editable && <Badge variant="outline" className="gap-1"><Lock className="size-3" />Built-in</Badge>}
                </div>
                {selected.editable && (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${selected.name}`} onClick={() => setEditing(selected)}><Pencil /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${selected.name}`} onClick={() => setToDelete(selected)}><Trash2 /></Button>
                  </div>
                )}
              </div>
              {selected.description && <p className="mt-1 text-sm text-muted-foreground">{selected.description}</p>}
              <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {groups.map(([resource, items]) => (
                  <div key={resource}>
                    <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{resource}</dt>
                    <dd className="mt-1.5 flex flex-wrap gap-1.5">
                      {items.map((i) => <span key={i.action} title={SCOPE_LABEL[i.scope]} className="rounded-md bg-muted px-2 py-0.5 text-xs">{i.action}</span>)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}
      </div>

      <RoleFormDialog
        open={creating} onOpenChange={(o) => { setCreating(o); if (!o) setFormError(null); }}
        title="New system role" description="Available to every organization on the platform."
        permissions={permissions.data ?? []} allowedScopes={[...ALL_SCOPES]} defaultScope="GLOBAL"
        pending={create.isPending} submitLabel="Create role" onSubmit={submitCreate} serverError={formError}
      />
      <RoleFormDialog
        open={editing !== null} onOpenChange={(o) => { if (!o) { setEditing(null); setFormError(null); } }}
        title={`Edit ${editing?.name ?? 'role'}`} description="Changes apply immediately, everywhere this role is used."
        permissions={permissions.data ?? []} allowedScopes={[...ALL_SCOPES]} defaultScope="GLOBAL"
        initial={editing ? { name: editing.name, description: editing.description, grants: editing.permissions.map((p) => ({ permissionKey: p.key, scope: p.scope })) } : null}
        pending={update.isPending} submitLabel="Save changes" onSubmit={submitUpdate} serverError={formError}
      />
      <ConfirmDialog
        open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.name ?? 'role'}?`} confirmLabel="Delete role" pending={del.isPending}
        description="This only works while no one anywhere currently holds the role."
        onConfirm={() => toDelete && del.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </div>
  );
}

import { ThemeEditor } from '@/features/theme/ThemeEditor';

const TABS = [
  ['overview', 'Overview'], ['organizations', 'Organizations'], ['people', 'People'], ['switches', 'Switches'], ['activity', 'Activity'],
  ['permissions', 'Permissions'], ['roles', 'System roles'], ['appearance', 'Appearance'],
] as const;
type Tab = (typeof TABS)[number][0];

export function PlatformAdminPage() {
  const { can } = useOrg();
  const [params, setParams] = useSearchParams();
  const selfEmail = useSession((s) => s.me?.user.email);
  const tab: Tab = TABS.some(([k]) => k === params.get('tab')) ? (params.get('tab') as Tab) : 'overview';
  const go = (t: string) => setParams(t === 'overview' ? {} : { tab: t }, { replace: true });

  if (!can(PERMISSIONS.PLATFORM_MANAGE)) return <PermissionDenied />;

  return (
    <div className="max-w-5xl">
      <h1 className="text-3xl font-semibold">Platform admin</h1>
      <p className="mt-1 text-sm text-muted-foreground">Run the whole platform: what needs a decision, who is on it, what is switched on, and what has been happening.</p>

      <nav className="-mx-1 mt-6 flex gap-1 overflow-x-auto border-b px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Platform sections">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)}
            className={cn('-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium', tab === k ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground')}>{label}</button>
        ))}
      </nav>

      <div className="mt-6">
        {tab === 'overview' && <PlatformOverview onGo={go} />}
        {tab === 'organizations' && <OrganizationsTab />}
        {tab === 'people' && <UsersTab selfEmail={selfEmail} />}
        {tab === 'switches' && <SwitchesTab />}
        {tab === 'activity' && <ActivityTab />}
        {tab === 'permissions' && <PermissionsTab />}
        {tab === 'roles' && <RolesTab />}
        {tab === 'appearance' && (
          <div className="max-w-3xl rounded-xl border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-semibold">Platform look</h2>
            <p className="mt-0.5 mb-5 text-sm text-muted-foreground">The default for every organization and event page. Organizations and events can override it with their own.</p>
            <ThemeEditor scope="platform" />
          </div>
        )}
      </div>
    </div>
  );
}
