import { useEffect, useMemo, useState } from 'react';
import type { Permission, PermissionScope } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { RoleGrant, RoleInput } from './roles.api';

const SCOPE_LABEL: Record<PermissionScope, string> = {
  GLOBAL: 'Platform-wide',
  ORGANIZATION: 'Whole organization',
  EVENT: 'One event',
  SUB_EVENT: 'One sub-event',
  ASSIGNED_ONLY: 'Assigned items only',
};

const selectClass = 'h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description: string;
  permissions: Permission[];
  allowedScopes: PermissionScope[];
  defaultScope: PermissionScope;
  initial?: { name: string; description: string | null; grants: RoleGrant[] } | null;
  pending: boolean;
  submitLabel: string;
  onSubmit: (input: RoleInput) => void;
  /** Server-side error from the last submit attempt (validation errors are handled internally). */
  serverError?: string | null;
}

/** Shared builder for both org custom roles and platform system roles — only the permission catalog and allowed scopes differ. */
export function RoleFormDialog({ open, onOpenChange, title, description, permissions, allowedScopes, defaultScope, initial, pending, submitLabel, onSubmit, serverError }: Props) {
  const [name, setName] = useState('');
  const [roleDescription, setRoleDescription] = useState('');
  const [grants, setGrants] = useState<Map<string, PermissionScope>>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? '');
    setRoleDescription(initial?.description ?? '');
    setGrants(new Map((initial?.grants ?? []).map((g) => [g.permissionKey, g.scope])));
    setError(null);
  }, [open, initial]);

  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of permissions) map.set(p.resource, [...(map.get(p.resource) ?? []), p]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [permissions]);

  const toggle = (key: string, on: boolean) =>
    setGrants((g) => { const next = new Map(g); if (on) next.set(key, defaultScope); else next.delete(key); return next; });
  const setScope = (key: string, scope: PermissionScope) => setGrants((g) => new Map(g).set(key, scope));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Give the role a name.');
    if (grants.size === 0) return setError('Pick at least one permission.');
    onSubmit({
      name: name.trim(),
      description: roleDescription.trim() || null,
      grants: [...grants.entries()].map(([permissionKey, scope]) => ({ permissionKey, scope })),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="role-name">Role name</Label>
              <Input id="role-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-desc">Description</Label>
              <Input id="role-desc" value={roleDescription} onChange={(e) => setRoleDescription(e.target.value)} placeholder="What this role is for" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Permissions</Label>
            <div className="max-h-80 space-y-4 overflow-y-auto rounded-lg border p-3">
              {groups.map(([resource, items]) => (
                <div key={resource}>
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{resource}</p>
                  <div className="mt-1.5 space-y-1.5">
                    {items.map((p) => {
                      const checked = grants.has(p.key);
                      return (
                        <div key={p.key} className="flex items-center gap-2.5">
                          <label className="flex flex-1 items-center gap-2 text-sm">
                            <input type="checkbox" className="accent-[var(--ek-primary)]" checked={checked} onChange={(e) => toggle(p.key, e.target.checked)} />
                            <span>{p.action}</span>
                            {p.description && <span className="text-xs text-muted-foreground">— {p.description}</span>}
                          </label>
                          {checked && (
                            <select className={selectClass} value={grants.get(p.key)} onChange={(e) => setScope(p.key, e.target.value as PermissionScope)}>
                              {allowedScopes.map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {groups.length === 0 && <p className="text-sm text-muted-foreground">No permissions available.</p>}
            </div>
          </div>

          {(error || serverError) && <p role="alert" className="text-sm text-destructive">{error ?? serverError}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? 'Saving…' : submitLabel}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
