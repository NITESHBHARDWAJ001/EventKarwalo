import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { audit } from '../audit/audit.service';
import { readThemeOverride, resetThemeOverride, resolveTheme, saveThemeOverride } from '../themes/themes.service';
import * as roles from '../rbac/roles.service';
import { marketplaceAdminRouter } from '../vendors/vendors.routes';
import * as admin from './platform-admin.service';
import { z } from 'zod';
import { createPermissionSchema, roleInputSchema, updateRoleSchema } from '../rbac/roles.schemas';

/**
 * Platform-level (super admin) administration: the permission catalog and system roles.
 * Mounted at /platform, with no :orgId param, so requirePermission() only matches GLOBAL-scope grants.
 */
export const platformRouter = Router();
platformRouter.use(authenticate);
platformRouter.use('/marketplace', marketplaceAdminRouter);

platformRouter.get('/permissions', requirePermission(P.PERMISSION_VIEW), handler(async (_req, res) => {
  res.json({ permissions: await roles.listPermissions() });
}));

platformRouter.post('/permissions', requirePermission(P.PLATFORM_MANAGE), handler(async (req, res) => {
  const permission = await roles.createPermission(req.user!.id, createPermissionSchema.parse(req.body));
  res.status(201).json({ permission });
}));

platformRouter.delete('/permissions/:permissionId', requirePermission(P.PLATFORM_MANAGE), handler(async (req, res) => {
  await roles.deletePermission(req.user!.id, req.params.permissionId as string);
  res.status(204).end();
}));

/** Every platform-wide role, including Super Admin (read-only — its grants are fixed in code). */
platformRouter.get('/roles', requirePermission(P.ROLE_VIEW), handler(async (_req, res) => {
  const systemRoles = await prisma.role.findMany({
    where: { orgId: null },
    include: { permissions: { include: { permission: { select: { key: true } } } } },
    orderBy: [{ name: 'asc' }],
  });
  res.json({
    roles: systemRoles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      editable: r.key === null,
      permissions: r.permissions.map((p) => ({ key: p.permission.key, scope: p.scope })),
    })),
  });
}));

platformRouter.post('/roles', requirePermission(P.ROLE_CREATE), handler(async (req, res) => {
  const role = await roles.createRole(req.user!.id, null, roleInputSchema.parse(req.body));
  res.status(201).json({ role });
}));

platformRouter.patch('/roles/:roleId', requirePermission(P.ROLE_UPDATE), handler(async (req, res) => {
  const role = await roles.updateRole(req.user!.id, null, req.params.roleId as string, updateRoleSchema.parse(req.body));
  res.json({ role });
}));

platformRouter.delete('/roles/:roleId', requirePermission(P.ROLE_DELETE), handler(async (req, res) => {
  await roles.deleteRole(req.user!.id, null, req.params.roleId as string);
  res.status(204).end();
}));

// The platform default look: every organization and event inherits from it unless they override it.
const PLATFORM = { level: 'PLATFORM', ownerId: null } as const;
const platformTheme = async () => ({ override: await readThemeOverride(PLATFORM), theme: await resolveTheme({}) });

platformRouter.get('/theme', requirePermission(P.PLATFORM_MANAGE), handler(async (_req, res) => {
  res.json(await platformTheme());
}));

platformRouter.put('/theme', requirePermission(P.PLATFORM_MANAGE), handler(async (req, res) => {
  const tokens = await saveThemeOverride(PLATFORM, req.body);
  await audit({ actorId: req.user!.id, action: 'platform.theme_updated', entity: 'theme', entityId: 'platform', metadata: { keys: Object.keys(tokens) } });
  res.json(await platformTheme());
}));

platformRouter.delete('/theme', requirePermission(P.PLATFORM_MANAGE), handler(async (req, res) => {
  await resetThemeOverride(PLATFORM);
  await audit({ actorId: req.user!.id, action: 'platform.theme_reset', entity: 'theme', entityId: 'platform' });
  res.json(await platformTheme());
}));

// ------------------------------------------------------------------ the platform's own home: numbers, organizations, people, switches, activity

const manage = requirePermission(P.PLATFORM_MANAGE);
const noStore = (res: { setHeader: (k: string, v: string) => void }) => res.setHeader('Cache-Control', 'no-store');
const active = z.object({ isActive: z.boolean() });

platformRouter.get('/overview', manage, handler(async (_req, res) => { noStore(res); res.json(await admin.overview()); }));

platformRouter.get('/organizations', manage, handler(async (req, res) => { noStore(res); res.json(await admin.listOrganizations(z.string().trim().max(80).optional().parse(req.query.q))); }));
platformRouter.patch('/organizations/:orgId', manage, handler(async (req, res) => { await admin.setOrganizationActive(req.user!.id, req.params.orgId as string, active.parse(req.body).isActive); res.status(204).end(); }));

platformRouter.get('/users', manage, handler(async (req, res) => {
  noStore(res);
  const q = z.object({ q: z.string().trim().max(80).optional(), page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
  res.json(await admin.listUsers(q.q, q.page));
}));
platformRouter.patch('/users/:userId', manage, handler(async (req, res) => { await admin.setUserActive(req.user!.id, req.params.userId as string, active.parse(req.body).isActive); res.status(204).end(); }));

platformRouter.get('/feature-flags', manage, handler(async (_req, res) => { noStore(res); res.json(await admin.listFlags()); }));
platformRouter.put('/feature-flags', manage, handler(async (req, res) => { await admin.setFlag(req.user!.id, admin.flagSchema.parse(req.body)); res.json(await admin.listFlags()); }));

platformRouter.get('/activity', manage, handler(async (req, res) => { noStore(res); res.json(await admin.activity(admin.activityQuerySchema.parse(req.query))); }));
