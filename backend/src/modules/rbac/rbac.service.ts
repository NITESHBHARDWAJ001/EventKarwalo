import type { PermissionScope } from '@prisma/client';
import { prisma } from '../../database/prisma';
import type { PermissionKey } from '../permissions/permission-keys';

export interface AuthzContext {
  orgId?: string;
  eventId?: string;
  subEventId?: string;
  /**
   * For org-level surfaces (workspace context, event lists) where a user whose roles are all
   * narrowed to specific events still needs entry. Handlers must then filter by visibleEvents().
   */
  ignoreNarrowing?: boolean;
}

export interface Decision {
  allowed: boolean;
  /** True when the only matching grants are ASSIGNED_ONLY: the handler must filter to the user's own items. */
  assignedOnly: boolean;
}

export interface EffectiveGrant {
  permission: string;
  scope: PermissionScope;
  eventId: string | null;
  subEventId: string | null;
}

/** Loads the grants that apply to a user within an org (plus platform-level assignments). */
export async function getEffectiveGrants(userId: string, orgId?: string): Promise<EffectiveGrant[]> {
  const assignments = await prisma.userRoleAssignment.findMany({
    where: { userId, OR: [{ orgId: null }, ...(orgId ? [{ orgId }] : [])] },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });

  return assignments.flatMap((a) =>
    a.role.permissions.map((rp) => ({
      permission: rp.permission.key,
      scope: rp.scope,
      eventId: a.eventId,
      subEventId: a.subEventId,
    })),
  );
}

/** Authoritative authorization decision. Frontend checks are cosmetic; this is the real gate. */
export async function authorize(userId: string, permission: PermissionKey, ctx: AuthzContext): Promise<Decision> {
  const grants = await getEffectiveGrants(userId, ctx.orgId);

  const matching = grants.filter((g) => {
    if (g.permission !== permission) return false;
    if (ctx.ignoreNarrowing) return true;
    if (g.eventId && g.eventId !== ctx.eventId) return false;
    if (g.subEventId && g.subEventId !== ctx.subEventId) return false;
    return true;
  });

  if (matching.length === 0) return { allowed: false, assignedOnly: false };
  const assignedOnly = matching.every((g) => g.scope === 'ASSIGNED_ONLY');
  return { allowed: true, assignedOnly };
}

/**
 * Which events a permission applies to: 'all' when the user holds it org-wide,
 * otherwise only the events their assignments are narrowed to.
 */
export async function visibleEvents(userId: string, permission: PermissionKey, orgId: string): Promise<'all' | string[]> {
  const grants = (await getEffectiveGrants(userId, orgId)).filter((g) => g.permission === permission);
  if (grants.some((g) => !g.eventId)) return 'all';
  return [...new Set(grants.map((g) => g.eventId!))];
}
