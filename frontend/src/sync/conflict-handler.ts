import type { LocalResult } from '@/db/indexeddb/schemas';

/** What the server says about a check-in we uploaded. */
export type ServerResult = 'checked_in' | 'already_checked_in' | 'invalid' | 'revoked' | 'not_approved';

export interface ServerOutcome {
  result: ServerResult;
  /** The time the server holds for this person's check-in (may be earlier than ours). */
  checkedInAt?: string;
}

export interface Resolution {
  /** How the local scan record should now read. */
  result: LocalResult;
  note?: string;
  /** Surface this to a human (a scan we accepted offline was refused). */
  needsAttention: boolean;
  /** We optimistically marked the person as checked in locally; take that back. */
  revertLocalCheckIn: boolean;
  /** Adopt this time for the local check-in (the server kept an earlier scan from another device). */
  adoptServerTime?: string;
}

const REFUSED: Record<'invalid' | 'revoked' | 'not_approved', string> = {
  invalid: 'The server does not recognise this pass.',
  revoked: 'This pass was revoked.',
  not_approved: 'This registration is no longer approved.',
};

/**
 * Decide what a server answer means for a check-in this device recorded earlier.
 *
 * Deliberate policy (kept simple and deterministic):
 *  - server accepted it            -> done.
 *  - someone else got there first  -> not an error; the earliest scan time wins, we just adopt it.
 *  - server refused it             -> undo our optimistic "checked in" and flag it for a human, never silently drop it.
 */
export function resolveSyncResult(local: { result: LocalResult }, server: ServerOutcome): Resolution {
  const wasOptimistic = local.result === 'checked_in';

  switch (server.result) {
    case 'checked_in':
      return { result: 'checked_in', needsAttention: false, revertLocalCheckIn: false, adoptServerTime: server.checkedInAt };

    case 'already_checked_in':
      return {
        result: wasOptimistic ? 'checked_in' : 'already_checked_in',
        note: wasOptimistic ? 'Also scanned on another device. The earliest scan time was kept.' : 'Already checked in.',
        needsAttention: false,
        revertLocalCheckIn: false,
        adoptServerTime: server.checkedInAt,
      };

    default:
      return {
        result: 'rejected',
        note: REFUSED[server.result],
        needsAttention: true,
        revertLocalCheckIn: wasOptimistic,
      };
  }
}

/** Retry delay for failed uploads: 1s, 2s, 4s ... capped at 30s. */
export function backoffMs(attempts: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.max(0, attempts));
}
