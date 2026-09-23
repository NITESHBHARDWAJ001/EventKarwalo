import { ApiError, api } from '@/api/client';
import { db } from '@/db/indexeddb/database';
import { queueRepository, scanRepository } from '@/db/indexeddb/repositories/qr.repository';
import { rosterRepository } from '@/db/indexeddb/repositories/roster.repository';
import type { LocalResult, LocalScan } from '@/db/indexeddb/schemas';
import { connectivity } from '@/sync/connectivity';
import { buildOperation, newOperationId, sha256Hex } from '@/sync/sync-queue';
import { syncManager } from '@/sync/sync-manager';

const TOKEN = /^EK1-[A-Za-z0-9_-]{22}$/;

export interface ScanView {
  id: string;
  result: LocalResult;
  label?: string;
  /** When the person is/was checked in (ISO) */
  at: string;
  scope: string;
  /** true when the outcome still has to reach the server */
  queued: boolean;
  note?: string;
}

interface ServerScan { operationId: string; result: 'checked_in' | 'already_checked_in' | 'invalid' | 'revoked' | 'not_approved'; label?: string; checkedInAt?: string }

/**
 * One scan, local-first:  validate locally -> record locally -> queue for sync -> (sync happens in the background).
 * It works identically online and offline, so a scan is never slower or different just because the network is bad.
 * The ONLY time we ask the server directly is when a pass isn't on this device's roster (e.g. issued a minute ago).
 */
export async function scanToken(opts: { orgId: string; eventId: string; raw: string; scope: string }): Promise<ScanView> {
  const { orgId, eventId, scope } = opts;
  const token = opts.raw.trim();
  const id = newOperationId();
  const at = new Date().toISOString();
  const base = { id, eventId, at, scope };
  const finish = async (result: LocalResult, extra: Partial<LocalScan> & { queued?: boolean } = {}): Promise<ScanView> => {
    const { queued = false, ...rest } = extra;
    await scanRepository.add({ ...base, result, synced: !queued, ...rest });
    return { id, result, at: rest.at ?? at, scope, queued, label: rest.label, note: rest.note };
  };

  if (!TOKEN.test(token)) return finish('invalid', { note: 'That is not an Event Karwalo pass.' });

  const h = await sha256Hex(token);
  const pass = await rosterRepository.findPass(eventId, h);

  if (!pass) {
    // Unknown on this device. If we can, ask the server (the roster may simply be a minute old).
    if (connectivity.isOnline()) {
      try {
        const r = await api<ServerScan>(`/organizations/${orgId}/events/${eventId}/attendance/scan`, {
          method: 'POST', body: { token, subEventId: scope === 'EVENT' ? null : scope, operationId: id, scannedAt: at },
        });
        connectivity.reportSuccess();
        void syncManager.refresh();
        return finish(r.result, { label: r.label, at: r.checkedInAt ?? at });
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 0)) throw e;
        connectivity.reportFailure();
      }
    }
    // Offline and unknown: don't guess. Record it and let the server decide when we reconnect.
    const op = await buildOperation({ operationId: id, eventId, orgId, token, scope, scannedAt: at });
    await db.transaction('rw', db.pendingOperations, db.qrScans, async () => {
      await queueRepository.enqueue(op);
      await scanRepository.add({ ...base, result: 'pending_verification', synced: false, note: 'Not on this device’s list. It will be verified when you are back online.' });
    });
    return { id, result: 'pending_verification', at, scope, queued: true, note: 'Recorded. It will be verified when you are back online.' };
  }

  const already = pass.checkedIn[scope];
  if (already) return finish('already_checked_in', { label: pass.label, at: already });

  // Accept locally, atomically: the roster state, the outbox entry and the log line all land together or not at all.
  const op = await buildOperation({ operationId: id, eventId, orgId, token, scope, scannedAt: at });
  await db.transaction('rw', db.passes, db.pendingOperations, db.qrScans, async () => {
    await rosterRepository.setCheckedIn(eventId, h, scope, at);
    await queueRepository.enqueue(op);
    await scanRepository.add({ ...base, result: 'checked_in', synced: false, label: pass.label });
  });
  void syncManager.kick();
  return { id, result: 'checked_in', label: pass.label, at, scope, queued: true };
}
