import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { GrantedPermission, OrganizationSummary } from '@/api/types';
import type { FeatureFlagKey, FeatureFlags } from '@/config/feature-flags';
import type { PermissionKey } from '@/config/permissions';

interface OrgValue {
  org: OrganizationSummary;
  permissions: GrantedPermission[];
  flags: FeatureFlags;
  /**
   * UI-visibility check only — the backend re-verifies every request.
   * Without an eventId: true only for org-wide grants. With one: org-wide grants or grants narrowed to that event.
   */
  can: (permission: PermissionKey, eventId?: string) => boolean;
  /** True if the user holds the permission anywhere (org-wide or on some event). For nav/entry points. */
  canAny: (permission: PermissionKey) => boolean;
  /** True when the user holds the permission only as ASSIGNED_ONLY (e.g. a volunteer editing their own tasks). */
  assignedOnly: (permission: PermissionKey, eventId?: string) => boolean;
  hasFeature: (flag: FeatureFlagKey) => boolean;
}

const OrgCtx = createContext<OrgValue | null>(null);

export function OrgProvider({
  org, permissions, flags, children,
}: { org: OrganizationSummary; permissions: GrantedPermission[]; flags: FeatureFlags; children: ReactNode }) {
  const value = useMemo<OrgValue>(() => ({
    org,
    permissions,
    flags,
    can: (p, eventId) => permissions.some((g) => g.key === p && (!g.eventId || g.eventId === eventId)),
    canAny: (p) => permissions.some((g) => g.key === p),
    assignedOnly: (p, eventId) => {
      const grants = permissions.filter((g) => g.key === p && (!g.eventId || g.eventId === eventId));
      return grants.length > 0 && grants.every((g) => g.scope === 'ASSIGNED_ONLY');
    },
    hasFeature: (f) => flags[f],
  }), [org, permissions, flags]);
  return <OrgCtx.Provider value={value}>{children}</OrgCtx.Provider>;
}

export function useOrg(): OrgValue {
  const v = useContext(OrgCtx);
  if (!v) throw new Error('useOrg must be used inside <OrgProvider>');
  return v;
}
