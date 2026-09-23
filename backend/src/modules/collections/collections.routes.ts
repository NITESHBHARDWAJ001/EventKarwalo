import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg } from '../events/event-access';
import * as collections from './collections.service';
import * as records from '../records/records.service';

/** Mounted at /organizations/:orgId/events/:eventId/collections */
export const collectionsRouter = Router({ mergeParams: true });
collectionsRouter.use(authenticate);

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  collectionId: req.params.collectionId as string,
  recordId: req.params.recordId as string,
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).nullish(),
  fields: z.unknown(),
});

// ---- collections ----
collectionsRouter.get('/', requirePermission(P.COLLECTION_VIEW), eventInOrg, handler(async (req, res) => {
  res.json({ collections: await collections.listCollections(ids(req).eventId) });
}));

collectionsRouter.post('/', requirePermission(P.COLLECTION_CREATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.status(201).json({ collection: await collections.createCollection(req.user!.id, orgId, eventId, createSchema.parse(req.body)) });
}));

collectionsRouter.get('/:collectionId', requirePermission(P.COLLECTION_VIEW), eventInOrg, handler(async (req, res) => {
  const { eventId, collectionId } = ids(req);
  res.json({ collection: await collections.getCollectionInEvent(eventId, collectionId) });
}));

collectionsRouter.put('/:collectionId', requirePermission(P.COLLECTION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, collectionId } = ids(req);
  res.json({ collection: await collections.updateCollection(req.user!.id, orgId, eventId, collectionId, createSchema.partial().parse(req.body)) });
}));

collectionsRouter.delete('/:collectionId', requirePermission(P.COLLECTION_DELETE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, collectionId } = ids(req);
  await collections.deleteCollection(req.user!.id, orgId, eventId, collectionId);
  res.status(204).end();
}));

// ---- records ----
const filtersParam = z
  .string()
  .optional()
  .transform((s, ctx) => {
    if (!s) return [];
    try { return z.array(records.filterSchema).max(10).parse(JSON.parse(s)); }
    catch { ctx.addIssue({ code: 'custom', message: 'Invalid filters' }); return z.NEVER; }
  });

const recordQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  sort: z.string().max(40).default('createdAt'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  filters: filtersParam,
});

const dataSchema = z.object({ data: z.record(z.string(), z.unknown()) });

collectionsRouter.get('/:collectionId/records', requirePermission(P.COLLECTION_VIEW), eventInOrg, handler(async (req, res) => {
  const { eventId, collectionId } = ids(req);
  const collection = await collections.getCollectionInEvent(eventId, collectionId);
  res.json(await records.listRecords(collection, recordQuerySchema.parse(req.query)));
}));

collectionsRouter.get('/:collectionId/records/export', requirePermission(P.COLLECTION_EXPORT), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, collectionId } = ids(req);
  const collection = await collections.getCollectionInEvent(eventId, collectionId);
  const csv = await records.exportRecordsCsv(collection);
  const { audit } = await import('../audit/audit.service');
  await audit({ actorId: req.user!.id, orgId, eventId, action: 'collection.exported', entity: 'collection', entityId: collectionId });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${collection.key}.csv"`);
  res.send('﻿' + csv);
}));

collectionsRouter.post('/:collectionId/records', requirePermission(P.COLLECTION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, collectionId } = ids(req);
  const collection = await collections.getCollectionInEvent(eventId, collectionId);
  res.status(201).json({ record: await records.createRecord(req.user!.id, orgId, collection, dataSchema.parse(req.body).data) });
}));

collectionsRouter.patch('/:collectionId/records/:recordId', requirePermission(P.COLLECTION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, collectionId, recordId } = ids(req);
  const collection = await collections.getCollectionInEvent(eventId, collectionId);
  res.json({ record: await records.updateRecord(req.user!.id, orgId, collection, recordId, dataSchema.parse(req.body).data) });
}));

collectionsRouter.post('/:collectionId/records/bulk', requirePermission(P.COLLECTION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, collectionId } = ids(req);
  const collection = await collections.getCollectionInEvent(eventId, collectionId);
  const body = z.discriminatedUnion('action', [
    z.object({ action: z.literal('delete'), ids: z.array(z.string()).min(1).max(500) }),
    z.object({ action: z.literal('set'), ids: z.array(z.string()).min(1).max(500), key: z.string().max(40), value: z.unknown() }),
  ]).parse(req.body);

  if (body.action === 'delete') {
    // Deleting is a stronger action than editing, so it needs collection.delete too.
    const { authorize } = await import('../rbac/rbac.service');
    const { HttpError } = await import('../../common/utils/http-error');
    if (!(await authorize(req.user!.id, P.COLLECTION_DELETE, { orgId, eventId })).allowed) throw HttpError.forbidden();
    res.json({ affected: await records.deleteRecords(req.user!.id, orgId, collection, body.ids) });
  } else {
    res.json({ affected: await records.bulkSetField(req.user!.id, orgId, collection, body.ids, body.key, body.value) });
  }
}));

collectionsRouter.post('/:collectionId/records/import', requirePermission(P.COLLECTION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, collectionId } = ids(req);
  const collection = await collections.getCollectionInEvent(eventId, collectionId);
  const { rows } = z.object({ rows: z.array(z.record(z.string(), z.unknown())).min(1) }).parse(req.body);
  res.json(await records.importRecords(req.user!.id, orgId, collection, rows));
}));
