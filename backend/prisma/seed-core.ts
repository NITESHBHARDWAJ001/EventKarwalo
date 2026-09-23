/**
 * Production-safe seed: only what the app needs to function. Idempotent, so it runs on every deploy.
 * Deliberately creates NO demo users, organizations or events (the full demo lives in seed.ts).
 */
import { PrismaClient } from '@prisma/client';
import { ALL_PERMISSION_KEYS } from '../src/modules/permissions/permission-keys';
import { SYSTEM_ROLES } from '../src/modules/rbac/system-roles';
import { DEFAULT_THEME } from '../src/modules/themes/theme.schema';
import { DEFAULT_FEATURE_FLAGS } from '../src/modules/feature-flags/feature-flags.constants';

const prisma = new PrismaClient();

async function main() {
  for (const key of ALL_PERMISSION_KEYS) {
    const [resource, action] = key.split('.') as [string, string];
    await prisma.permission.upsert({ where: { key }, update: { resource, action }, create: { key, resource, action } });
  }
  const permId = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));

  for (const def of SYSTEM_ROLES) {
    const existing = await prisma.role.findFirst({ where: { orgId: null, key: def.key } });
    const role = existing
      ? await prisma.role.update({ where: { id: existing.id }, data: { name: def.name, description: def.description } })
      : await prisma.role.create({ data: { key: def.key, name: def.name, description: def.description, isSystem: true, orgId: null } });
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({ data: def.grants.map((g) => ({ roleId: role.id, permissionId: permId.get(g.permission)!, scope: g.scope })) });
  }

  if (!(await prisma.themeConfig.findFirst({ where: { level: 'PLATFORM', ownerId: null } }))) {
    await prisma.themeConfig.create({ data: { level: 'PLATFORM', ownerId: null, tokens: DEFAULT_THEME } });
  }
  for (const [key, enabled] of Object.entries(DEFAULT_FEATURE_FLAGS)) {
    const f = await prisma.featureFlag.findFirst({ where: { key, level: 'PLATFORM', ownerId: null } });
    if (f) await prisma.featureFlag.update({ where: { id: f.id }, data: { enabled } });
    else await prisma.featureFlag.create({ data: { key, level: 'PLATFORM', ownerId: null, enabled } });
  }
  console.log(`Core seed complete: ${ALL_PERMISSION_KEYS.length} permissions, ${SYSTEM_ROLES.length} system roles.`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
