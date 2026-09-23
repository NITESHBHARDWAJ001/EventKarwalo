import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Permission, PermissionScope, RoleSummary } from '@/api/types';

export interface RoleGrant { permissionKey: string; scope: PermissionScope }
export interface RoleInput { name: string; description?: string | null; grants: RoleGrant[] }

// ---------------------------------------------------------------------------------------------
// Organization-scoped custom roles
// ---------------------------------------------------------------------------------------------

const orgRolesKey = (o: string) => ['roles', o] as const;

export const useOrgRoles = (o: string, enabled = true) =>
  useQuery({ queryKey: orgRolesKey(o), queryFn: () => api<{ roles: RoleSummary[] }>(`/organizations/${o}/roles`).then((r) => r.roles), enabled });

export const useOrgAssignablePermissions = (o: string, enabled = true) =>
  useQuery({ queryKey: ['org-permissions', o], queryFn: () => api<{ permissions: Permission[] }>(`/organizations/${o}/permissions`).then((r) => r.permissions), enabled });

export function useCreateOrgRole(o: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RoleInput) => api<{ role: RoleSummary }>(`/organizations/${o}/roles`, { method: 'POST', body: input }).then((r) => r.role),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgRolesKey(o) }),
  });
}

export function useUpdateOrgRole(o: string, roleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<RoleInput>) => api<{ role: RoleSummary }>(`/organizations/${o}/roles/${roleId}`, { method: 'PATCH', body: input }).then((r) => r.role),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgRolesKey(o) }),
  });
}

export function useDeleteOrgRole(o: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (roleId: string) => api(`/organizations/${o}/roles/${roleId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgRolesKey(o) }),
  });
}

// ---------------------------------------------------------------------------------------------
// Platform: permission catalog + system roles (super admin only)
// ---------------------------------------------------------------------------------------------

export const usePlatformPermissions = (enabled = true) =>
  useQuery({ queryKey: ['platform-permissions'], queryFn: () => api<{ permissions: Permission[] }>('/platform/permissions').then((r) => r.permissions), enabled });

export function useCreatePermission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { key: string; description?: string }) => api<{ permission: Permission }>('/platform/permissions', { method: 'POST', body: input }).then((r) => r.permission),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform-permissions'] }),
  });
}

export function useDeletePermission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (permissionId: string) => api(`/platform/permissions/${permissionId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform-permissions'] }),
  });
}

export const usePlatformRoles = (enabled = true) =>
  useQuery({ queryKey: ['platform-roles'], queryFn: () => api<{ roles: RoleSummary[] }>('/platform/roles').then((r) => r.roles), enabled });

export function useCreatePlatformRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RoleInput) => api<{ role: RoleSummary }>('/platform/roles', { method: 'POST', body: input }).then((r) => r.role),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform-roles'] }),
  });
}

export function useUpdatePlatformRole(roleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<RoleInput>) => api<{ role: RoleSummary }>(`/platform/roles/${roleId}`, { method: 'PATCH', body: input }).then((r) => r.role),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform-roles'] }),
  });
}

export function useDeletePlatformRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (roleId: string) => api(`/platform/roles/${roleId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform-roles'] }),
  });
}
