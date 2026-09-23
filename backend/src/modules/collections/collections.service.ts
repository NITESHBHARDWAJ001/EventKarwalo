import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { fieldSchema, isLayoutType, OPTION_TYPES, type FormField } from '../forms/form-definition';

/** Collection fields reuse the form field model (same types, same validation) minus layout blocks. */
export const collectionFieldsSchema = z
  .array(fieldSchema)
  .min(1, 'Add at least one field')
  .max(60)
  .superRefine((fields, ctx) => {
    const keys = new Set<string>();
    fields.forEach((f, i) => {
      if (isLayoutType(f.type)) ctx.addIssue({ code: 'custom', message: 'Sections and info blocks are not allowed', path: [i, 'type'] });
      if (keys.has(f.key)) ctx.addIssue({ code: 'custom', message: `Duplicate key "${f.key}"`, path: [i, 'key'] });
      keys.add(f.key);
      if (!f.label) ctx.addIssue({ code: 'custom', message: 'Field needs a label', path: [i, 'label'] });
      if (OPTION_TYPES.includes(f.type) && !f.options?.length) ctx.addIssue({ code: 'custom', message: 'Add at least one option', path: [i, 'options'] });
    });
  });

const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').slice(0, 40) || 'collection';

export async function getCollectionInEvent(eventId: string, collectionId: string) {
  const c = await prisma.collection.findFirst({ where: { id: collectionId, eventId } });
  if (!c) throw HttpError.notFound('Collection not found');
  return { ...c, fields: collectionFieldsSchema.parse(c.fields) as FormField[] };
}

export const listCollections = (eventId: string) =>
  prisma.collection.findMany({
    where: { eventId },
    select: { id: true, name: true, key: true, description: true, updatedAt: true, _count: { select: { records: true } } },
    orderBy: { createdAt: 'asc' },
  });

export async function createCollection(
  actorId: string, orgId: string, eventId: string, input: { name: string; description?: string | null; fields: unknown },
) {
  const fields = collectionFieldsSchema.parse(input.fields);
  const base = slugify(input.name);
  let key = base;
  for (let i = 2; await prisma.collection.findUnique({ where: { eventId_key: { eventId, key } }, select: { id: true } }); i++) key = `${base}-${i}`;

  const c = await prisma.collection.create({
    data: { orgId, eventId, name: input.name, key, description: input.description ?? null, fields: fields as Prisma.InputJsonValue },
  });
  await audit({ actorId, orgId, eventId, action: 'collection.created', entity: 'collection', entityId: c.id, metadata: { name: c.name } });
  return c;
}

export async function updateCollection(
  actorId: string, orgId: string, eventId: string, collectionId: string,
  input: { name?: string; description?: string | null; fields?: unknown },
) {
  await getCollectionInEvent(eventId, collectionId);
  const { fields, ...rest } = input;
  const c = await prisma.collection.update({
    where: { id: collectionId },
    data: { ...rest, ...(fields !== undefined ? { fields: collectionFieldsSchema.parse(fields) as Prisma.InputJsonValue } : {}) },
  });
  await audit({ actorId, orgId, eventId, action: 'collection.updated', entity: 'collection', entityId: collectionId, metadata: { fields: Object.keys(input) } });
  return c;
}

export async function deleteCollection(actorId: string, orgId: string, eventId: string, collectionId: string) {
  const c = await getCollectionInEvent(eventId, collectionId);
  await prisma.collection.delete({ where: { id: collectionId } });
  await audit({ actorId, orgId, eventId, action: 'collection.deleted', entity: 'collection', entityId: collectionId, metadata: { name: c.name } });
}
