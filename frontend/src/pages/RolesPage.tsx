import { useMemo, useState } from 'react';
import { Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import type { RoleSummary } from '@/api/types';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RoleFormDialog } from '@/features/roles/RoleFormDialog';
import { useCreateOrgRole, useDeleteOrgRole, useOrgAssignablePermissions, useOrgRoles, useUpdateOrgRole, type RoleInput } from '@/features/roles/roles.api';
import { cn } from '@/lib/utils';

const SCOPE_LABEL: Record<string, string> = {
  GLOBAL: 'Platform',
  ORGANIZATION: 'Organization',
  EVENT: 'Event',
  SUB_EVENT: 'Sub-event',
  ASSIGNED_ONLY: 'Assigned only',
};
const ORG_SCOPES = ['ORGANIZATION', 'EVENT', 'SUB_EVENT', 'ASSIGNED_ONLY'] as const;

function PermissionMatrix({ role, onEdit, onDelete }: { role: RoleSummary; onEdit?: () => void; onDelete?: () => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, { action: string; scope: string }[]>();
    for (const p of role.permissions) {
      const [resource, action] = p.key.split('.') as [string, string];
      map.set(resource, [...(map.get(resource) ?? []), { action, scope: p.scope }]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [role]);

  return (
    <div className="rounded-xl border bg-card p-6 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold">{role.name}</h2>
          {role.isSystem && <Badge variant="outline" className="gap-1"><Lock className="size-3" />System</Badge>}
        </div>
        {role.editable && (
          <div className="flex gap-1">
            <Button variant="ghost" size="icon-sm" aria-label={`Edit ${role.name}`} onClick={onEdit}><Pencil /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${role.name}`} onClick={onDelete}><Trash2 /></Button>
          </div>
        )}
      </div>
      {role.description && <p className="mt-1 text-sm text-muted-foreground">{role.description}</p>}
      <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {groups.map(([resource, items]) => (
          <div key={resource}>
            <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{resource}</dt>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {items.map((i) => (
                <span key={i.action} title={SCOPE_LABEL[i.scope]} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                  {i.action}
                  {i.scope === 'ASSIGNED_ONLY' && <span className="ml-1 text-primary">· own</span>}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function RolesPage() {
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.ROLE_VIEW);
  const canCreate = can(PERMISSIONS.ROLE_CREATE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, isPending, isError, error, refetch } = useOrgRoles(org.id, allowed);
  const permissions = useOrgAssignablePermissions(org.id, canCreate);
  const create = useCreateOrgRole(org.id);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<RoleSummary | null>(null);
  const [toDelete, setToDelete] = useState<RoleSummary | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const update = useUpdateOrgRole(org.id, editing?.id ?? '');
  const del = useDeleteOrgRole(org.id);

  if (!allowed) return <PermissionDenied />;
  const selected = data?.find((r) => r.id === selectedId) ?? data?.[0];

  const submitCreate = (input: RoleInput) => {
    setFormError(null);
    create.mutate(input, {
      onSuccess: (role) => { setCreating(false); setSelectedId(role.id); },
      onError: (e) => setFormError(e instanceof ApiError ? e.message : 'Could not create the role.'),
    });
  };
  const submitUpdate = (input: RoleInput) => {
    setFormError(null);
    update.mutate(input, {
      onSuccess: () => setEditing(null),
      onError: (e) => setFormError(e instanceof ApiError ? e.message : 'Could not update the role.'),
    });
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Roles &amp; access</h1>
          <p className="mt-1 text-sm text-muted-foreground">What each role can do. Access is always checked on the server.</p>
        </div>
        {canCreate && <Button onClick={() => setCreating(true)}><Plus /> New role</Button>}
      </div>

      <div className="mt-8">
        {isPending && <ListSkeleton />}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data && data.length === 0 && <EmptyState title="No roles found">Roles will appear here once configured.</EmptyState>}
        {data && selected && (
          <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <ul className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible" role="tablist" aria-label="Roles">
              {data.map((r) => (
                <li key={r.id} className="shrink-0">
                  <button
                    role="tab"
                    aria-selected={r.id === selected.id}
                    onClick={() => setSelectedId(r.id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:bg-muted',
                      r.id === selected.id && 'border-primary/40 bg-primary/5 text-primary',
                    )}
                  >
                    {r.name}
                    <span className="text-xs text-muted-foreground tabular-nums">{r.permissions.length}</span>
                  </button>
                </li>
              ))}
            </ul>
            <PermissionMatrix role={selected} onEdit={() => setEditing(selected)} onDelete={() => setToDelete(selected)} />
          </div>
        )}
      </div>

      <RoleFormDialog
        open={creating} onOpenChange={(o) => { setCreating(o); if (!o) setFormError(null); }}
        title="New role" description="Choose exactly what this role can do. It stays within what your organization can already grant."
        permissions={permissions.data ?? []} allowedScopes={[...ORG_SCOPES]} defaultScope="ORGANIZATION"
        pending={create.isPending} submitLabel="Create role" onSubmit={submitCreate} serverError={formError}
      />
      <RoleFormDialog
        open={editing !== null} onOpenChange={(o) => { if (!o) { setEditing(null); setFormError(null); } }}
        title={`Edit ${editing?.name ?? 'role'}`} description="Changes apply immediately to everyone holding this role."
        permissions={permissions.data ?? []} allowedScopes={[...ORG_SCOPES]} defaultScope="ORGANIZATION"
        initial={editing ? { name: editing.name, description: editing.description, grants: editing.permissions.map((p) => ({ permissionKey: p.key, scope: p.scope })) } : null}
        pending={update.isPending} submitLabel="Save changes" onSubmit={submitUpdate} serverError={formError}
      />
      <ConfirmDialog
        open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.name ?? 'role'}?`} confirmLabel="Delete role" pending={del.isPending}
        description="This only works while no one currently holds the role."
        onConfirm={() => toDelete && del.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </div>
  );
}
