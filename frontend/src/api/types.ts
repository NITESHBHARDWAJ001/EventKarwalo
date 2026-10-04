import type { FeatureFlags } from '@/config/feature-flags';
import type { ThemeConfig } from '@/theme/theme.schema';

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  type: string;
  logoUrl: string | null;
  description?: string | null;
  website?: string | null;
  city?: string | null;
}

export interface MeResponse {
  user: User;
  isSuperAdmin: boolean;
  organizations: OrganizationSummary[];
  /** The person's vendor profile, if they have one. */
  vendor: { id: string; slug: string; businessName: string; status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'BLOCKED'; logoUrl: string | null } | null;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}

export type PermissionScope = 'GLOBAL' | 'ORGANIZATION' | 'EVENT' | 'SUB_EVENT' | 'ASSIGNED_ONLY';

export interface GrantedPermission {
  key: string;
  scope: PermissionScope;
  eventId: string | null;
  subEventId: string | null;
}

export interface OrgContext {
  permissions: GrantedPermission[];
  featureFlags: FeatureFlags;
  theme: ThemeConfig;
}

export interface RoleAssignment {
  assignmentId: string;
  roleId: string;
  roleName: string;
  eventId: string | null;
  eventName: string | null;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
  joinedAt: string;
  roleAssignments: RoleAssignment[];
}

export interface Permission {
  id: string;
  key: string;
  resource: string;
  action: string;
  description: string | null;
}

export interface RoleSummary {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  editable: boolean;
  permissions: { key: string; scope: PermissionScope }[];
}

export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'LIVE' | 'COMPLETED' | 'ARCHIVED';
export type SubEventKind = 'SUB_EVENT' | 'SESSION' | 'ACTIVITY' | 'ROUND';

export interface EventSummary {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  category: string | null;
  description: string | null;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  expectedParticipants: number | null;
  status: EventStatus;
  coverImageUrl: string | null;
  _count: { subEvents: number };
}

export interface SubEvent {
  id: string;
  eventId: string;
  parentId: string | null;
  kind: SubEventKind;
  name: string;
  description: string | null;
  location: string | null;
  startsAt: string | null;
  endsAt: string | null;
  position: number;
}
