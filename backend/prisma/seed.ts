import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { ALL_PERMISSION_KEYS } from '../src/modules/permissions/permission-keys';
import { SYSTEM_ROLES } from '../src/modules/rbac/system-roles';
import { DEFAULT_THEME } from '../src/modules/themes/theme.schema';
import { seedFormsAndData } from './seed-demo';
import { seedOperations } from './seed-ops';
import { seedCertificatesAndFeedback } from './seed-certificates';
import { DEFAULT_FEATURE_FLAGS } from '../src/modules/feature-flags/feature-flags.constants';

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'EventKarwalo@123';

async function main() {
  // 1. Permissions
  for (const key of ALL_PERMISSION_KEYS) {
    const [resource, action] = key.split('.') as [string, string];
    await prisma.permission.upsert({ where: { key }, update: { resource, action }, create: { key, resource, action } });
  }
  const permissions = await prisma.permission.findMany();
  const permId = new Map(permissions.map((p) => [p.key, p.id]));

  // 2. System roles (org_id = NULL, is_system = true) — findFirst because NULL breaks compound uniques
  const roleId = new Map<string, string>();
  for (const def of SYSTEM_ROLES) {
    const existing = await prisma.role.findFirst({ where: { orgId: null, key: def.key } });
    const role = existing
      ? await prisma.role.update({ where: { id: existing.id }, data: { name: def.name, description: def.description } })
      : await prisma.role.create({ data: { key: def.key, name: def.name, description: def.description, isSystem: true, orgId: null } });
    roleId.set(def.key, role.id);
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: def.grants.map((g) => ({ roleId: role.id, permissionId: permId.get(g.permission)!, scope: g.scope })),
    });
  }

  // 3. Platform theme + flags
  const platformTheme = await prisma.themeConfig.findFirst({ where: { level: 'PLATFORM', ownerId: null } });
  if (!platformTheme) await prisma.themeConfig.create({ data: { level: 'PLATFORM', ownerId: null, tokens: DEFAULT_THEME } });
  for (const [key, enabled] of Object.entries(DEFAULT_FEATURE_FLAGS)) {
    const f = await prisma.featureFlag.findFirst({ where: { key, level: 'PLATFORM', ownerId: null } });
    if (f) await prisma.featureFlag.update({ where: { id: f.id }, data: { enabled } });
    else await prisma.featureFlag.create({ data: { key, level: 'PLATFORM', ownerId: null, enabled } });
  }

  // 4. Demo organization
  const org = await prisma.organization.upsert({
    where: { slug: 'siet' },
    update: {},
    create: { name: 'SIET', slug: 'siet', type: 'COLLEGE' },
  });

  // 5. Demo event with sub-events
  let event = await prisma.event.findUnique({ where: { slug: 'siet-tech-fest-2026' } });
  if (!event) {
    event = await prisma.event.create({
      data: {
        orgId: org.id,
        slug: 'siet-tech-fest-2026',
        name: 'SIET Tech Fest 2026',
        category: 'Tech fest',
        description: 'Two days of hackathons, coding contests, robotics and a cultural night at the SIET campus.',
        location: 'SIET Campus, Main Auditorium',
        startsAt: new Date('2026-11-12T09:00:00+05:30'),
        endsAt: new Date('2026-11-13T21:00:00+05:30'),
        expectedParticipants: 600,
        status: 'DRAFT',
        subEvents: {
          create: [
            { name: 'Hackathon', kind: 'SUB_EVENT', position: 0, location: 'Innovation Lab' },
            { name: 'Coding Contest', kind: 'SUB_EVENT', position: 1, location: 'Computer Lab 2' },
            { name: 'Robotics', kind: 'SUB_EVENT', position: 2, location: 'Workshop Hall' },
            { name: 'Cultural Night', kind: 'SUB_EVENT', position: 3, location: 'Open-air Theatre' },
          ],
        },
      },
    });
    const hack = await prisma.subEvent.findFirstOrThrow({ where: { eventId: event.id, name: 'Hackathon' } });
    await prisma.subEvent.createMany({
      data: ['Registration', 'Screening', 'Final Round', 'Judging'].map((name, position) => ({
        eventId: event!.id, parentId: hack.id, kind: 'ROUND' as const, name, position,
      })),
    });
  }
  const EVENT_SCOPED = ['event_manager', 'volunteer', 'judge', 'speaker', 'participant'];

  // 6. Demo users, one per role
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const users: Array<{ email: string; name: string; role: string; platform?: boolean }> = [
    { email: 'superadmin@eventkarwalo.dev', name: 'Platform Admin', role: 'super_admin', platform: true },
    { email: 'admin@siet.edu', name: 'Anita Sharma', role: 'org_admin' },
    { email: 'manager@siet.edu', name: 'Rohan Verma', role: 'event_manager' },
    { email: 'volunteer@siet.edu', name: 'Priya Nair', role: 'volunteer' },
    { email: 'judge@siet.edu', name: 'Dr. Kabir Mehta', role: 'judge' },
    { email: 'speaker@siet.edu', name: 'Dr. Meera Kapoor', role: 'speaker' },
    { email: 'participant@siet.edu', name: 'Aarav Singh', role: 'participant' },
  ];

  for (const u of users) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name },
      create: { email: u.email, name: u.name, passwordHash },
    });
    if (!u.platform) {
      await prisma.organizationMember.upsert({
        where: { userId_orgId: { userId: user.id, orgId: org.id } },
        update: {},
        create: { userId: user.id, orgId: org.id },
      });
    }
    const orgId = u.platform ? null : org.id;
    const eventId = EVENT_SCOPED.includes(u.role) ? event.id : null;
    // Earlier seeds gave these roles org-wide access; narrow them to the demo event.
    if (eventId) await prisma.userRoleAssignment.deleteMany({ where: { userId: user.id, roleId: roleId.get(u.role)!, orgId, eventId: null } });
    const has = await prisma.userRoleAssignment.findFirst({
      where: { userId: user.id, roleId: roleId.get(u.role)!, orgId, eventId, subEventId: null },
    });
    if (!has) await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: roleId.get(u.role)!, orgId, eventId } });
  }

  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@siet.edu' } });
  await seedFormsAndData(prisma, org.id, event.id, adminUser.id);
  await seedOperations(prisma, org.id, event.id, adminUser.id);
  await seedCertificatesAndFeedback(prisma, org.id, event.id, adminUser.id);

  console.log(`Seed complete. Demo password for all users: ${DEMO_PASSWORD}`);
}

main().finally(() => prisma.$disconnect());
