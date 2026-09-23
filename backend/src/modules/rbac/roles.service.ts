import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { assertOrgMembers } from '../assignments/assignments.service';
import { PLATFORM_ONLY } from './system-roles';
import type { RoleInput, UpdateRoleInput } from './roles.schemas';

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

// ---------------------------------------------------------------------------------------------
// Permission catalog
// ---------------------------------------------------------------------------------------------

export const listPermissions = () => prisma.permission.findMany({ orderBy: [{ resource: 'asc' }, { action: 'asc' }] });

/** What an org admin may pick from when building a custom role — the catalog minus platform-only actions. */
export async function listAssignablePermissions() {
  const platformOnly = new Set<string>(PLATFORM_ONLY);
  return (await listPermissions()).filter((p) => !platformOnly.has(p.key));
}

export async function createPermission(actorId: string, input: { key: string; description?: string }) {
  const [resource, action] = input.key.split('.') as [string, string];
  try {
    const p = await prisma.permission.create({ data: { key: input.key, resource, action, description: input.description } });
    await audit({ actorId, action: 'permission.created', entity: 'permission', entityId: p.id, metadata: { key: p.key } });
    return p;
  } catch (e) {
    if (isUniqueViolation(e)) throw HttpError.conflict('That permission key already exists');
    throw e;
  }
}

export async function deletePermission(actorId: string, permissionId: string) {
  const p = await prisma.permission.findUnique({ where: { id: permissionId } });
  if (!p) throw HttpError.notFound('Permission not found');
  const inUse = await prisma.rolePermission.count({ where: { permissionId } });
  if (inUse > 0) throw HttpError.conflict(`${inUse} role(s) still grant this permission — remove it from them first`);
  await prisma.permission.delete({ where: { id: permissionId } });
  await audit({ actorId, action: 'permission.deleted', entity: 'permission', entityId: permissionId, metadata: { key: p.key } });
}

// ---------------------------------------------------------------------------------------------
// Roles — orgId === null means a platform (system) role; otherwise an organization's own role.
// ---------------------------------------------------------------------------------------------

function dedupeGrants(grants: RoleInput['grants']) {
  const byKey = new Map(grants.map((g) => [g.permissionKey, g]));
  return [...byKey.values()];
}

async function resolveGrants(grants: RoleInput['grants'], orgId: string | null) {
  const deduped = dedupeGrants(grants);
  const perms = await prisma.permission.findMany({ where: { key: { in: deduped.map((g) => g.permissionKey) } } });
  const permId = new Map(perms.map((p) => [p.key, p.id]));
  const missing = deduped.filter((g) => !permId.has(g.permissionKey));
  if (missing.length > 0) throw HttpError.badRequest(`Unknown permission key(s): ${missing.map((g) => g.permissionKey).join(', ')}`);

  if (orgId !== null) {
    const platformOnly = new Set<string>(PLATFORM_ONLY);
    const disallowed = deduped.filter((g) => platformOnly.has(g.permissionKey) || g.scope === 'GLOBAL');
    if (disallowed.length > 0) {
      throw HttpError.forbidden('Organization roles cannot grant platform-only permissions or global scope');
    }
  }
  return deduped.map((g) => ({ permissionId: permId.get(g.permissionKey)!, scope: g.scope }));
}

export async function createRole(actorId: string, orgId: string | null, input: RoleInput) {
  const permissions = await resolveGrants(input.grants, orgId);
  try {
    const role = await prisma.role.create({
      data: {
        orgId, name: input.name, description: input.description ?? null, isSystem: orgId === null,
        permissions: { create: permissions },
      },
    });
    await audit({ actorId, orgId: orgId ?? undefined, action: 'role.created', entity: 'role', entityId: role.id, metadata: { name: role.name } });
    return role;
  } catch (e) {
    if (isUniqueViolation(e)) throw HttpError.conflict('A role with that name already exists');
    throw e;
  }
}

/** Loads a role, but only if it's editable through this route — protects seeded system roles and other orgs' roles. */
async function getEditableRole(orgId: string | null, roleId: string) {
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role || role.orgId !== orgId) throw HttpError.notFound('Role not found');
  if (role.key !== null) throw HttpError.forbidden('Built-in roles cannot be changed — create a new role instead');
  return role;
}

export async function updateRole(actorId: string, orgId: string | null, roleId: string, input: UpdateRoleInput) {
  await getEditableRole(orgId, roleId);
  const permissions = input.grants ? await resolveGrants(input.grants, orgId) : null;

  try {
    const role = await prisma.$transaction(async (tx) => {
      const updated = await tx.role.update({
        where: { id: roleId },
        data: { ...(input.name ? { name: input.name } : {}), ...(input.description !== undefined ? { description: input.description } : {}) },
      });
      if (permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId } });
        await tx.rolePermission.createMany({ data: permissions.map((p) => ({ roleId, ...p })) });
      }
      return updated;
    });
    await audit({ actorId, orgId: orgId ?? undefined, action: 'role.updated', entity: 'role', entityId: roleId, metadata: { fields: Object.keys(input) } });
    return role;
  } catch (e) {
    if (isUniqueViolation(e)) throw HttpError.conflict('A role with that name already exists');
    throw e;
  }
}

export async function deleteRole(actorId: string, orgId: string | null, roleId: string) {
  const role = await getEditableRole(orgId, roleId);
  const holders = await prisma.userRoleAssignment.count({ where: { roleId } });
  if (holders > 0) throw HttpError.conflict(`${holders} ${holders === 1 ? 'person holds' : 'people hold'} this role — remove it from them first`);
  await prisma.role.delete({ where: { id: roleId } });
  await audit({ actorId, orgId: orgId ?? undefined, action: 'role.deleted', entity: 'role', entityId: roleId, metadata: { name: role.name } });
}

/**
 * Every role a given org can see: its own roles, plus every system role except the platform-wide
 * super_admin. `key: { not: 'super_admin' }` alone would silently drop system roles with a NULL key
 * too — SQL's `<> 'x'` never matches NULL — so NULL keys are let through explicitly.
 */
export const rolesVisibleToOrg = (orgId: string) => ({
  OR: [{ orgId: null, OR: [{ key: null }, { key: { not: 'super_admin' } }] }, { orgId }],
});

// ---------------------------------------------------------------------------------------------
// Member role assignment (an org member can hold several roles at once, each optionally
// narrowed to one event — the same UserRoleAssignment model system roles already use).
// ---------------------------------------------------------------------------------------------

/** A role is assignable within an org if it's a system role (minus the platform-wide super_admin) or the org's own. */
async function getAssignableRole(orgId: string, roleId: string) {
  const role = await prisma.role.findFirst({ where: { id: roleId, ...rolesVisibleToOrg(orgId) } });
  if (!role) throw HttpError.notFound('Role not found');
  return role;
}

async function assertEventInOrg(orgId: string, eventId: string | null | undefined) {
  if (!eventId) return;
  const event = await prisma.event.findFirst({ where: { id: eventId, orgId }, select: { id: true } });
  if (!event) throw HttpError.badRequest('That event does not belong to this organization');
}

export async function assignRole(actorId: string, orgId: string, userId: string, input: { roleId: string; eventId?: string | null }) {
  await assertOrgMembers(orgId, [userId]);
  const role = await getAssignableRole(orgId, input.roleId);
  await assertEventInOrg(orgId, input.eventId);
  const eventId = input.eventId ?? null;

  const existing = await prisma.userRoleAssignment.findFirst({ where: { userId, roleId: role.id, orgId, eventId } });
  if (existing) return existing;

  const assignment = await prisma.userRoleAssignment.create({ data: { userId, roleId: role.id, orgId, eventId } });
  await audit({ actorId, orgId, action: 'member.role_assigned', entity: 'userRoleAssignment', entityId: assignment.id, metadata: { userId, role: role.name, eventId } });
  return assignment;
}

export async function removeRoleAssignment(actorId: string, orgId: string, userId: string, assignmentId: string) {
  const assignment = await prisma.userRoleAssignment.findFirst({ where: { id: assignmentId, userId, orgId } });
  if (!assignment) throw HttpError.notFound('Assignment not found');
  await prisma.userRoleAssignment.delete({ where: { id: assignmentId } });
  await audit({ actorId, orgId, action: 'member.role_removed', entity: 'userRoleAssignment', entityId: assignmentId, metadata: { userId } });
}

/** Adds an existing platform account to the organization and grants it a first role in one step. */
export async function addMember(actorId: string, orgId: string, input: { email: string; roleId: string; eventId?: string | null }) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) throw HttpError.notFound('No account with that email yet — they need to sign up first');

  const role = await getAssignableRole(orgId, input.roleId);
  await assertEventInOrg(orgId, input.eventId);
  const eventId = input.eventId ?? null;

  await prisma.organizationMember.upsert({
    where: { userId_orgId: { userId: user.id, orgId } },
    update: {},
    create: { userId: user.id, orgId },
  });
  const assignment = await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: role.id, orgId, eventId } });
  await audit({ actorId, orgId, action: 'member.added', entity: 'organizationMember', entityId: user.id, metadata: { email: user.email, role: role.name } });
  return { user, assignment };
}
