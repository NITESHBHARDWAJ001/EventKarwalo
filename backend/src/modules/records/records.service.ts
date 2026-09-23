import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { toCsv } from '../../common/utils/csv';
import { audit } from '../audit/audit.service';
import type { FormField } from '../forms/form-definition';
import { validateSubmission } from '../forms/form-engine';
import { SubmissionValidationError } from '../submissions/submissions.service';
import { getCollectionInEvent } from '../collections/collections.service';

type Collection = Awaited<ReturnType<typeof getCollectionInEvent>>;

/** Validate a record's data against the collection's field definitions (same engine as forms). */
function validateRecord(fields: FormField[], raw: Record<string, unknown>) {
  const { data, errors } = validateSubmission({ steps: [{ id: 's', title: 'Record' }], fields }, raw);
  if (Object.keys(errors).length) throw new SubmissionValidationError(errors);
  return data;
}

export const filterSchema = z.object({
  key: z.string().max(40),
  op: z.enum(['eq', 'contains']),
  value: z.string().max(200),
});
export type RecordFilter = z.infer<typeof filterSchema>;

export interface RecordQuery {
  q?: string;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
  filters: RecordFilter[];
}

function buildWhere(collection: Collection, q: RecordQuery): Prisma.Sql {
  const byKey = new Map(collection.fields.map((f) => [f.key, f]));
  const parts: Prisma.Sql[] = [Prisma.sql`"collectionId" = ${collection.id}`];

  if (q.q) parts.push(Prisma.sql`data::text ILIKE ${'%' + q.q.replace(/[%_\\]/g, '\\$&') + '%'}`);

  for (const f of q.filters) {
    const field = byKey.get(f.key); // whitelist: only real field keys reach the query
    if (!field) throw HttpError.badRequest(`Unknown field "${f.key}"`);
    if (f.op === 'contains') parts.push(Prisma.sql`data ->> ${f.key} ILIKE ${'%' + f.value.replace(/[%_\\]/g, '\\$&') + '%'}`);
    else if (field.type === 'multiselect') parts.push(Prisma.sql`data -> ${f.key} @> to_jsonb(${f.value}::text)`);
    else parts.push(Prisma.sql`data ->> ${f.key} = ${f.value}`);
  }
  return Prisma.join(parts, ' AND ');
}

function buildOrder(collection: Collection, q: RecordQuery): Prisma.Sql {
  const dir = q.dir === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  if (q.sort === 'createdAt' || q.sort === 'updatedAt') return Prisma.sql`${Prisma.raw(`"${q.sort}"`)} ${dir}, id ${dir}`;
  const field = collection.fields.find((f) => f.key === q.sort);
  if (!field) throw HttpError.badRequest(`Cannot sort by "${q.sort}"`);
  const expr = field.type === 'number' || field.type === 'rating' ? Prisma.sql`(data ->> ${q.sort})::numeric` : Prisma.sql`lower(data ->> ${q.sort})`;
  return Prisma.sql`${expr} ${dir} NULLS LAST, id ${dir}`;
}

export async function listRecords(collection: Collection, q: RecordQuery) {
  const where = buildWhere(collection, q);
  const order = buildOrder(collection, q);
  const [rows, count] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "DataRecord" WHERE ${where} ORDER BY ${order}
      LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "DataRecord" WHERE ${where}`,
  ]);
  const ids = rows.map((r) => r.id);
  const items = await prisma.dataRecord.findMany({ where: { id: { in: ids } } });
  items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return { items, total: Number(count[0]?.n ?? 0), page: q.page, pageSize: q.pageSize };
}

async function getRecord(collection: Collection, recordId: string) {
  const r = await prisma.dataRecord.findFirst({ where: { id: recordId, collectionId: collection.id } });
  if (!r) throw HttpError.notFound('Record not found');
  return r;
}

export async function createRecord(actorId: string, orgId: string, collection: Collection, raw: Record<string, unknown>) {
  const data = validateRecord(collection.fields, raw);
  const rec = await prisma.dataRecord.create({
    data: { collectionId: collection.id, orgId, eventId: collection.eventId, data: data as Prisma.InputJsonValue, createdById: actorId },
  });
  await audit({ actorId, orgId, eventId: collection.eventId, action: 'record.created', entity: 'record', entityId: rec.id, metadata: { collection: collection.name } });
  return rec;
}

export async function updateRecord(actorId: string, orgId: string, collection: Collection, recordId: string, raw: Record<string, unknown>) {
  await getRecord(collection, recordId);
  const data = validateRecord(collection.fields, raw);
  const rec = await prisma.dataRecord.update({ where: { id: recordId }, data: { data: data as Prisma.InputJsonValue } });
  await audit({ actorId, orgId, eventId: collection.eventId, action: 'record.updated', entity: 'record', entityId: recordId, metadata: { collection: collection.name } });
  return rec;
}

export async function deleteRecords(actorId: string, orgId: string, collection: Collection, ids: string[]) {
  const { count } = await prisma.dataRecord.deleteMany({ where: { collectionId: collection.id, id: { in: ids } } });
  await audit({ actorId, orgId, eventId: collection.eventId, action: 'record.deleted', entity: 'record', metadata: { collection: collection.name, count } });
  return count;
}

/** Bulk "set field to value" — this is how status changes are applied to many rows at once. */
export async function bulkSetField(
  actorId: string, orgId: string, collection: Collection, ids: string[], key: string, value: unknown,
) {
  const field = collection.fields.find((f) => f.key === key);
  if (!field) throw HttpError.badRequest(`Unknown field "${key}"`);
  const result = validateSubmission({ steps: [{ id: 's', title: 'x' }], fields: [{ ...field, required: false }] }, { [key]: value });
  if (result.errors[key]) throw new SubmissionValidationError(result.errors);
  const normalized = result.data[key];

  const rows = await prisma.dataRecord.findMany({ where: { collectionId: collection.id, id: { in: ids } }, select: { id: true, data: true } });
  await prisma.$transaction(
    rows.map((r) => {
      const next = { ...(r.data as Record<string, unknown>) };
      if (normalized === undefined) delete next[key]; else next[key] = normalized;
      return prisma.dataRecord.update({ where: { id: r.id }, data: { data: next as Prisma.InputJsonValue } });
    }),
  );
  await audit({ actorId, orgId, eventId: collection.eventId, action: 'record.bulk_updated', entity: 'record', metadata: { collection: collection.name, field: key, count: rows.length } });
  return rows.length;
}

export const MAX_IMPORT_ROWS = 2000;

/** Validates every row; valid rows are inserted, invalid ones are reported back by row number. */
export async function importRecords(actorId: string, orgId: string, collection: Collection, rows: Record<string, unknown>[]) {
  if (rows.length > MAX_IMPORT_ROWS) throw HttpError.badRequest(`Import at most ${MAX_IMPORT_ROWS} rows at a time`);
  const valid: Prisma.DataRecordCreateManyInput[] = [];
  const failed: { row: number; errors: Record<string, string> }[] = [];

  rows.forEach((raw, i) => {
    const { data, errors } = validateSubmission({ steps: [{ id: 's', title: 'Record' }], fields: collection.fields }, raw);
    if (Object.keys(errors).length) failed.push({ row: i + 1, errors });
    else valid.push({ collectionId: collection.id, orgId, eventId: collection.eventId, data: data as Prisma.InputJsonValue, createdById: actorId });
  });

  if (valid.length) await prisma.dataRecord.createMany({ data: valid });
  await audit({ actorId, orgId, eventId: collection.eventId, action: 'record.imported', entity: 'record', metadata: { collection: collection.name, created: valid.length, failed: failed.length } });
  return { created: valid.length, failed };
}

export async function exportRecordsCsv(collection: Collection): Promise<string> {
  const fields = collection.fields.filter((f) => f.type !== 'password' && f.type !== 'signature');
  const rows = await prisma.dataRecord.findMany({ where: { collectionId: collection.id }, orderBy: { createdAt: 'asc' }, take: 50_000 });
  const show = (v: unknown) => (Array.isArray(v) ? v.join('; ') : v && typeof v === 'object' ? Object.values(v).filter(Boolean).join(', ') : v);
  return toCsv(fields.map((f) => f.label), rows.map((r) => fields.map((f) => show((r.data as Record<string, unknown>)[f.key]))));
}
