import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { getEffectiveGrants } from '../rbac/rbac.service';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import { readThemeOverride, resetThemeOverride, resolveTheme, saveThemeOverride } from '../themes/themes.service';
import { audit } from '../audit/audit.service';
import * as roles from '../rbac/roles.service';
import rateLimit from 'express-rate-limit';
import * as orgs from './organizations.service';
import { addMemberSchema, assignRoleSchema, roleInputSchema, updateRoleSchema } from '../rbac/roles.schemas';

export const organizationsRouter = Router();

const createLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false });

/** Any signed-in user can start an organization and becomes its admin. */
organizationsRouter.post('/', authenticate, createLimiter, handler(async (req, res) => {
  const org = await orgs.createOrganization(req.user!.id, orgs.createOrgSchema.parse(req.body));
  res.status(201).json({ organization: { id: org.id, name: org.name, slug: org.slug, type: org.type, logoUrl: org.logoUrl, description: org.description, website: org.website, city: org.city } });
}));

organizationsRouter.patch('/:orgId', authenticate, requirePermission(P.ORGANIZATION_UPDATE), handler(async (req, res) => {
  const org = await orgs.updateOrganization(req.user!.id, req.params.orgId as string, orgs.updateOrgSchema.parse(req.body));
  res.json({ organization: { id: org.id, name: org.name, slug: org.slug, type: org.type, logoUrl: org.logoUrl, description: org.description, website: org.website, city: org.city } });
}));

organizationsRouter.get('/:orgId/audit', authenticate, requirePermission(P.AUDIT_VIEW), handler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await orgs.listAudit(req.params.orgId as string, orgs.auditQuerySchema.parse(req.query)));
}));

organizationsRouter.get(
  '/:orgId/members',
  authenticate,
  requirePermission(P.USER_VIEW),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const members = await prisma.organizationMember.findMany({
      where: { orgId },
      include: {
        user: {
          select: {
            id: true, name: true, email: true, avatarUrl: true, isActive: true,
            roleAssignments: {
              where: { orgId },
              select: { id: true, eventId: true, role: { select: { id: true, name: true } } },
            },
          },
        },
      },
      orderBy: { joinedAt: 'asc' },
    });
    const eventIds = [...new Set(members.flatMap((m) => m.user.roleAssignments.map((a) => a.eventId).filter((id): id is string => id !== null)))];
    const events = eventIds.length > 0 ? await prisma.event.findMany({ where: { id: { in: eventIds } }, select: { id: true, name: true } }) : [];
    const eventName = new Map(events.map((e) => [e.id, e.name]));

    res.json({
      members: members.map((m) => ({
        id: m.user.id,
        name: m.user.name,
        email: m.user.email,
        avatarUrl: m.user.avatarUrl,
        isActive: m.user.isActive,
        joinedAt: m.joinedAt,
        roleAssignments: m.user.roleAssignments.map((a) => ({
          assignmentId: a.id,
          roleId: a.role.id,
          roleName: a.role.name,
          eventId: a.eventId,
          eventName: a.eventId ? (eventName.get(a.eventId) ?? null) : null,
        })),
      })),
    });
  }),
);

/** Adds an existing platform account to the organization with a first role. */
organizationsRouter.post(
  '/:orgId/members',
  authenticate,
  requirePermission(P.USER_CREATE),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const input = addMemberSchema.parse(req.body);
    const { user, assignment } = await roles.addMember(req.user!.id, orgId, input);
    res.status(201).json({ userId: user.id, assignmentId: assignment.id });
  }),
);

organizationsRouter.post(
  '/:orgId/members/:userId/roles',
  authenticate,
  requirePermission(P.USER_UPDATE),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const userId = req.params.userId as string;
    const input = assignRoleSchema.parse(req.body);
    const assignment = await roles.assignRole(req.user!.id, orgId, userId, input);
    res.status(201).json({ assignmentId: assignment.id });
  }),
);

organizationsRouter.delete(
  '/:orgId/members/:userId/roles/:assignmentId',
  authenticate,
  requirePermission(P.USER_UPDATE),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const userId = req.params.userId as string;
    const assignmentId = req.params.assignmentId as string;
    await roles.removeRoleAssignment(req.user!.id, orgId, userId, assignmentId);
    res.status(204).end();
  }),
);

/** The permission catalog an org admin may pick from when building a custom role (platform-only actions excluded). */
organizationsRouter.get(
  '/:orgId/permissions',
  authenticate,
  requirePermission(P.ROLE_VIEW),
  handler(async (_req, res) => {
    res.json({ permissions: await roles.listAssignablePermissions() });
  }),
);

/** System roles plus this organization's own roles, with their permission keys. */
organizationsRouter.get(
  '/:orgId/roles',
  authenticate,
  requirePermission(P.ROLE_VIEW),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const orgRoles = await prisma.role.findMany({
      where: roles.rolesVisibleToOrg(orgId),
      include: { permissions: { include: { permission: { select: { key: true } } } } },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    res.json({
      roles: orgRoles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        isSystem: r.isSystem,
        editable: !r.isSystem && r.key === null,
        permissions: r.permissions.map((p) => ({ key: p.permission.key, scope: p.scope })),
      })),
    });
  }),
);

organizationsRouter.post(
  '/:orgId/roles',
  authenticate,
  requirePermission(P.ROLE_CREATE),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const role = await roles.createRole(req.user!.id, orgId, roleInputSchema.parse(req.body));
    res.status(201).json({ role });
  }),
);

organizationsRouter.patch(
  '/:orgId/roles/:roleId',
  authenticate,
  requirePermission(P.ROLE_UPDATE),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const roleId = req.params.roleId as string;
    const role = await roles.updateRole(req.user!.id, orgId, roleId, updateRoleSchema.parse(req.body));
    res.json({ role });
  }),
);

organizationsRouter.delete(
  '/:orgId/roles/:roleId',
  authenticate,
  requirePermission(P.ROLE_DELETE),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const roleId = req.params.roleId as string;
    await roles.deleteRole(req.user!.id, orgId, roleId);
    res.status(204).end();
  }),
);

/**
 * Everything the frontend needs to render an org workspace:
 * effective permissions (for UI visibility only), feature flags and theme.
 * Gated by organization.view, so a non-member gets 403 — never trust the :orgId alone.
 */
organizationsRouter.get(
  '/:orgId/context',
  authenticate,
  requirePermission(P.ORGANIZATION_VIEW, { orgLevel: true }),
  handler(async (req, res) => {
    const orgId = req.params.orgId as string;
    const [grants, flags, theme] = await Promise.all([
      getEffectiveGrants(req.user!.id, orgId),
      resolveFeatureFlags({ orgId }),
      resolveTheme({ orgId }),
    ]);
    res.json({
      permissions: grants.map((g) => ({ key: g.permission, scope: g.scope, eventId: g.eventId, subEventId: g.subEventId })),
      featureFlags: flags,
      theme,
    });
  }),
);

// Organization branding for the workspace (and the default for its events): controlled tokens only, never CSS.
const orgTheme = async (orgId: string) => ({
  override: await readThemeOverride({ level: 'ORGANIZATION', ownerId: orgId }),
  inherited: await resolveTheme({}),
  theme: await resolveTheme({ orgId }),
});

organizationsRouter.get('/:orgId/theme', authenticate, requirePermission(P.ORGANIZATION_UPDATE), handler(async (req, res) => {
  res.json(await orgTheme(req.params.orgId as string));
}));

organizationsRouter.put('/:orgId/theme', authenticate, requirePermission(P.ORGANIZATION_UPDATE), handler(async (req, res) => {
  const orgId = req.params.orgId as string;
  const tokens = await saveThemeOverride({ level: 'ORGANIZATION', ownerId: orgId }, req.body);
  await audit({ actorId: req.user!.id, orgId, action: 'organization.theme_updated', entity: 'organization', entityId: orgId, metadata: { keys: Object.keys(tokens) } });
  res.json(await orgTheme(orgId));
}));

organizationsRouter.delete('/:orgId/theme', authenticate, requirePermission(P.ORGANIZATION_UPDATE), handler(async (req, res) => {
  const orgId = req.params.orgId as string;
  await resetThemeOverride({ level: 'ORGANIZATION', ownerId: orgId });
  await audit({ actorId: req.user!.id, orgId, action: 'organization.theme_reset', entity: 'organization', entityId: orgId });
  res.json(await orgTheme(orgId));
}));
