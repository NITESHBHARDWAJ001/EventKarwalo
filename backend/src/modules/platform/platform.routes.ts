import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import * as roles from '../rbac/roles.service';
import { createPermissionSchema, roleInputSchema, updateRoleSchema } from '../rbac/roles.schemas';

/**
 * Platform-level (super admin) administration: the permission catalog and system roles.
 * Mounted at /platform, with no :orgId param, so requirePermission() only matches GLOBAL-scope grants.
 */
export const platformRouter = Router();
platformRouter.use(authenticate);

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
