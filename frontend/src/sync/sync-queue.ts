import { queueRepository } from '@/db/indexeddb/repositories/qr.repository';
import { syncRepository } from '@/db/indexeddb/repositories/sync.repository';
import type { PendingOperation } from '@/db/indexeddb/schemas';

/** SHA-256 of a token, hex. Same function the server uses to build the roster. */
export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newOperationId = (): string => crypto.randomUUID();

/**
 * Build an outbox entry. Every mutation carries its own id, so a retry can never double-count.
 * (Async because of the device id lookup, so do this BEFORE opening a Dexie transaction.)
 */
export async function buildOperation(input: {
  operationId: string; eventId: string; orgId: string; token: string; scope: string; scannedAt: string;
}): Promise<PendingOperation> {
  return {
    operationId: input.operationId, eventId: input.eventId, orgId: input.orgId, token: input.token,
    subEventId: input.scope === 'EVENT' ? null : input.scope, scannedAt: input.scannedAt,
    deviceId: await syncRepository.deviceId(), createdAt: new Date().toISOString(), attempts: 0,
  };
}

export async function enqueueCheckIn(input: Parameters<typeof buildOperation>[0]): Promise<void> {
  await queueRepository.enqueue(await buildOperation(input));
}

export const pendingCount = (eventId: string) => queueRepository.count(eventId);
