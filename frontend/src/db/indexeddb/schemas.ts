/**
 * Local (browser) data. PostgreSQL is the source of truth; everything here is a cache or an outbox.
 * - rosters / passes: what a scanner needs to validate passes without a network
 * - qrScans:          this device's scan log (for the UI, and to show what still needs attention)
 * - pendingOperations: the outbox of check-ins waiting to reach the server
 */

/** Where in the flow a scan ended up, from this device's point of view. */
export type LocalResult =
  | 'checked_in'
  | 'already_checked_in'
  | 'invalid'
  | 'revoked'
  | 'not_approved'
  /** Not on this device's roster and we're offline: recorded, the server decides when we reconnect. */
  | 'pending_verification'
  /** The server refused a scan we had accepted offline. Needs a human look. */
  | 'rejected';

export interface RosterSession { id: string; name: string; startsAt: string | null; endsAt: string | null }

export interface RosterMeta {
  eventId: string;
  version: string;
  fetchedAt: string;
  sessions: RosterSession[];
}

export interface CachedPass {
  eventId: string;
  /** sha256(token), hex. The raw token is never stored in the roster. */
  h: string;
  id: string;
  label: string;
  /** scope ("EVENT" or a sub-event id) -> ISO time of check-in */
  checkedIn: Record<string, string>;
}

export interface LocalScan {
  /** Same as the operation id. */
  id: string;
  eventId: string;
  /** When the scan physically happened (ISO). */
  at: string;
  label?: string;
  scope: string;
  result: LocalResult;
  /** false while the server hasn't confirmed it yet */
  synced: boolean;
  note?: string;
  needsAttention?: boolean;
  dismissed?: boolean;
}

export interface PendingOperation {
  operationId: string;
  eventId: string;
  orgId: string;
  token: string;
  subEventId: string | null;
  scannedAt: string;
  deviceId: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface MetaRow { key: string; value: unknown }
