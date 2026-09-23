import { ApiError, api } from '@/api/client';
import { rosterRepository } from '@/db/indexeddb/repositories/roster.repository';
import { queueRepository, scanRepository } from '@/db/indexeddb/repositories/qr.repository';
import type { CachedPass, PendingOperation, RosterSession } from '@/db/indexeddb/schemas';
import { resolveSyncResult, type ServerOutcome } from './conflict-handler';
import { connectivity } from './connectivity';
import { sha256Hex } from './sync-queue';

interface SyncResponse { results: { operationId: string; result: ServerOutcome['result']; checkedInAt?: string }[] }
interface RosterResponse {
  eventId: string;
  version: string;
  sessions: RosterSession[];
  passes: { id: string; h: string; label: string; checkedIn: Record<string, string> }[];
}

export interface FlushReport { sent: number; refused: number; failed: boolean; error?: string }

const BATCH = 100;
const base = (orgId: string, eventId: string) => `/organizations/${orgId}/events/${eventId}/attendance`;

/** Upload one batch for one event and reconcile the answers with what this device believed. */
async function flushGroup(orgId: string, eventId: string, ops: PendingOperation[]): Promise<FlushReport> {
  const { results } = await api<SyncResponse>(`${base(orgId, eventId)}/sync`, {
    method: 'POST',
    body: { operations: ops.map((o) => ({ operationId: o.operationId, token: o.token, subEventId: o.subEventId, scannedAt: o.scannedAt, deviceId: o.deviceId })) },
  });
  const byId = new Map(results.map((r) => [r.operationId, r]));
  let refused = 0;

  for (const op of ops) {
    const server = byId.get(op.operationId);
    if (!server) continue; // not answered: leave it queued and try again
    const scope = op.subEventId ?? 'EVENT';
    const local = await scanRepository.get(op.operationId);
    const resolution = resolveSyncResult({ result: local?.result ?? 'checked_in' }, server);

    await scanRepository.update(op.operationId, {
      synced: true, result: resolution.result, note: resolution.note, needsAttention: resolution.needsAttention,
    });
    const h = await sha256Hex(op.token);
    if (resolution.revertLocalCheckIn) await rosterRepository.clearCheckedIn(eventId, h, scope);
    else if (resolution.adoptServerTime) await rosterRepository.setCheckedIn(eventId, h, scope, resolution.adoptServerTime);
    if (resolution.needsAttention) refused += 1;
    await queueRepository.remove([op.operationId]);
  }
  return { sent: ops.length, refused, failed: false };
}

/** Send everything waiting in the outbox. Network trouble leaves it queued; nothing is ever dropped silently. */
export async function flushOutbox(): Promise<FlushReport> {
  let sent = 0;
  let refused = 0;
  for (;;) {
    const batch = await queueRepository.batch(BATCH);
    if (batch.length === 0) return { sent, refused, failed: false };

    // A batch can mix events (someone switched events while offline); the API is per event.
    const groups = new Map<string, PendingOperation[]>();
    for (const op of batch) groups.set(`${op.orgId}|${op.eventId}`, [...(groups.get(`${op.orgId}|${op.eventId}`) ?? []), op]);

    for (const [key, ops] of groups) {
      const [orgId, eventId] = key.split('|') as [string, string];
      try {
        const r = await flushGroup(orgId, eventId, ops);
        sent += r.sent;
        refused += r.refused;
        connectivity.reportSuccess();
      } catch (e) {
        const message = e instanceof ApiError ? e.message : 'Sync failed';
        await queueRepository.recordFailure(ops.map((o) => o.operationId), message);
        if (e instanceof ApiError && e.status === 0) connectivity.reportFailure();
        return { sent, refused, failed: true, error: message };
      }
    }
    if (batch.length < BATCH) return { sent, refused, failed: false };
  }
}

/**
 * Download the roster and store it. Check-ins made on this device that the server hasn't seen yet are
 * merged back in, so a refresh in the middle of an offline stretch never "forgets" a scan.
 */
export async function refreshRoster(orgId: string, eventId: string): Promise<void> {
  let roster: RosterResponse;
  try {
    roster = await api<RosterResponse>(`${base(orgId, eventId)}/roster`);
    connectivity.reportSuccess();
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) connectivity.reportFailure();
    throw e;
  }

  const pending = (await queueRepository.all()).filter((o) => o.eventId === eventId);
  const unsynced = new Map<string, Record<string, string>>();
  for (const op of pending) {
    const h = await sha256Hex(op.token);
    unsynced.set(h, { ...(unsynced.get(h) ?? {}), [op.subEventId ?? 'EVENT']: op.scannedAt });
  }

  const passes: CachedPass[] = roster.passes.map((p) => ({
    eventId, h: p.h, id: p.id, label: p.label, checkedIn: { ...(unsynced.get(p.h) ?? {}), ...p.checkedIn },
  }));
  await rosterRepository.replace({ eventId, version: roster.version, fetchedAt: new Date().toISOString(), sessions: roster.sessions }, passes);
}
