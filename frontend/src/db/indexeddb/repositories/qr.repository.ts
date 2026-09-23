import { db } from '../database';
import type { LocalScan, PendingOperation } from '../schemas';

/** This device's scan log. */
export const scanRepository = {
  add: (scan: LocalScan) => db.qrScans.put(scan),
  update: (id: string, patch: Partial<LocalScan>) => db.qrScans.update(id, patch),
  get: (id: string) => db.qrScans.get(id),
  recent: (eventId: string, limit = 25) => db.qrScans.where('eventId').equals(eventId).reverse().sortBy('at').then((r) => r.slice(0, limit)),
  needsAttention: (eventId: string) => db.qrScans.where('eventId').equals(eventId).filter((s) => Boolean(s.needsAttention) && !s.dismissed).toArray(),
};

/** The outbox: check-ins that happened here and haven't reached the server yet. */
export const queueRepository = {
  enqueue: (op: PendingOperation) => db.pendingOperations.put(op),
  count: (eventId: string) => db.pendingOperations.where('eventId').equals(eventId).count(),
  all: () => db.pendingOperations.orderBy('createdAt').toArray(),
  batch: (limit: number) => db.pendingOperations.orderBy('createdAt').limit(limit).toArray(),
  remove: (operationIds: string[]) => db.pendingOperations.bulkDelete(operationIds),
  async recordFailure(operationIds: string[], error: string): Promise<void> {
    await db.pendingOperations.where('operationId').anyOf(operationIds).modify((op) => { op.attempts += 1; op.lastError = error; });
  },
};
