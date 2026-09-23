import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';

const ORG_TYPES = ['COLLEGE', 'UNIVERSITY', 'COMPANY', 'EVENT_COMPANY', 'NGO', 'COMMUNITY', 'INDIVIDUAL'] as const;

export const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: z.enum(ORG_TYPES).default('COLLEGE'),
});

export const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  type: z.enum(ORG_TYPES).optional(),
  description: z.string().trim().max(600).nullable().optional(),
  website: z.string().trim().url().max(200).refine((u) => u.startsWith('https://'), 'Website must start with https://').nullable().optional(),
  city: z.string().trim().max(60).nullable().optional(),
  logoUrl: z.string().trim().url().refine((u) => u.startsWith('https://res.cloudinary.com/'), 'Upload the logo instead of linking to it').nullable().optional(),
});

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  entity: z.string().trim().max(60).optional(),
  q: z.string().trim().max(80).optional(),
  actorId: z.string().trim().max(40).optional(),
});

const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

async function uniqueOrgSlug(name: string) {
  const base = slugify(name) || 'org';
  let slug = base;
  for (let i = 2; await prisma.organization.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
  return slug;
}

/** Self-serve onboarding: whoever creates an organization becomes its admin. */
export async function createOrganization(userId: string, input: z.infer<typeof createOrgSchema>) {
  const adminRole = await prisma.role.findFirst({ where: { orgId: null, key: 'org_admin' }, select: { id: true } });
  if (!adminRole) throw HttpError.badRequest('Platform is not set up: run the seed first');
  const slug = await uniqueOrgSlug(input.name);
  const org = await prisma.$transaction(async (tx) => {
    const created = await tx.organization.create({ data: { name: input.name, type: input.type, slug } });
    await tx.organizationMember.create({ data: { userId, orgId: created.id } });
    await tx.userRoleAssignment.create({ data: { userId, roleId: adminRole.id, orgId: created.id } });
    return created;
  });
  await audit({ actorId: userId, orgId: org.id, action: 'organization.created', entity: 'organization', entityId: org.id, metadata: { name: org.name } });
  return org;
}

export async function updateOrganization(actorId: string, orgId: string, input: z.infer<typeof updateOrgSchema>) {
  const org = await prisma.organization.update({ where: { id: orgId }, data: input });
  await audit({ actorId, orgId, action: 'organization.updated', entity: 'organization', entityId: orgId, metadata: { fields: Object.keys(input) } });
  return org;
}

export async function listAudit(orgId: string, q: z.infer<typeof auditQuerySchema>) {
  const where: Prisma.AuditLogWhereInput = {
    orgId,
    ...(q.entity ? { entity: q.entity } : {}),
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.q ? { action: { contains: q.q, mode: 'insensitive' } } : {}),
  };
  const [total, rows, entities] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
      include: { actor: { select: { id: true, name: true, email: true } } },
    }),
    prisma.auditLog.findMany({ where: { orgId }, distinct: ['entity'], select: { entity: true }, orderBy: { entity: 'asc' } }),
  ]);
  const eventIds = [...new Set(rows.map((r) => r.eventId).filter((id): id is string => id !== null))];
  const events = eventIds.length ? await prisma.event.findMany({ where: { id: { in: eventIds } }, select: { id: true, name: true } }) : [];
  const eventName = new Map(events.map((e) => [e.id, e.name]));
  return {
    items: rows.map((r) => ({
      id: r.id, action: r.action, entity: r.entity, entityId: r.entityId, metadata: r.metadata, createdAt: r.createdAt,
      actor: r.actor, eventId: r.eventId, eventName: r.eventId ? (eventName.get(r.eventId) ?? null) : null,
    })),
    total, page: q.page, pageSize: q.pageSize,
    entities: entities.map((e) => e.entity),
  };
}
