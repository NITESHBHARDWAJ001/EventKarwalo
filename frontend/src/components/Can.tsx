import type { ReactNode } from 'react';
import { useOrg } from '@/hooks/useOrg';
import type { PermissionKey } from '@/config/permissions';

/** Renders children only when the user holds the permission. Cosmetic; the API enforces it. */
export function Can({ permission, children, fallback = null }: { permission: PermissionKey; children: ReactNode; fallback?: ReactNode }) {
  return useOrg().can(permission) ? <>{children}</> : <>{fallback}</>;
}
