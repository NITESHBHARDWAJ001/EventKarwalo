import { CalendarDays, History, LayoutDashboard, Settings, ShieldAlert, ShieldCheck, Store, Users, type LucideIcon } from 'lucide-react';
import { PERMISSIONS, type PermissionKey } from './permissions';
import type { FeatureFlagKey } from './feature-flags';

export interface NavItem {
  id: string;
  label: string;
  /** Shorter label for the phone tab bar. */
  short?: string;
  /** Path relative to /o/:orgSlug */
  to: string;
  icon: LucideIcon;
  permission?: PermissionKey;
  flag?: FeatureFlagKey;
  /** Show if the permission is held anywhere (e.g. narrowed to one event), not only org-wide. */
  anyScope?: boolean;
}

/**
 * Navigation is data. Items are filtered by the user's permissions and the org's feature flags,
 * so unauthorised modules are never rendered. New modules add an entry here when their pages ship.
 */
export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Overview', to: 'dashboard', icon: LayoutDashboard },
  { id: 'events', label: 'Events', to: 'events', icon: CalendarDays, permission: PERMISSIONS.EVENT_VIEW, anyScope: true },
  { id: 'members', label: 'People', to: 'members', icon: Users, permission: PERMISSIONS.USER_VIEW },
  { id: 'roles', label: 'Roles & access', short: 'Roles', to: 'roles', icon: ShieldCheck, permission: PERMISSIONS.ROLE_VIEW },
  { id: 'activity', label: 'Activity', to: 'activity', icon: History, permission: PERMISSIONS.AUDIT_VIEW },
  { id: 'settings', label: 'Settings', to: 'settings', icon: Settings, permission: PERMISSIONS.ORGANIZATION_UPDATE },
  { id: 'marketplace', label: 'Marketplace', to: 'marketplace', icon: Store, permission: PERMISSIONS.PLATFORM_MANAGE },
  { id: 'platform', label: 'Platform admin', short: 'Platform', to: 'platform', icon: ShieldAlert, permission: PERMISSIONS.PLATFORM_MANAGE },
];
