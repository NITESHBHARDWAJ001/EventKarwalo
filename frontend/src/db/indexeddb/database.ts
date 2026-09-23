import Dexie, { type Table } from 'dexie';
import type { CachedPass, LocalScan, MetaRow, PendingOperation, RosterMeta } from './schemas';

export class EventKarwaloDatabase extends Dexie {
  rosters!: Table<RosterMeta, string>;
  passes!: Table<CachedPass, [string, string]>;
  qrScans!: Table<LocalScan, string>;
  pendingOperations!: Table<PendingOperation, string>;
  syncMetadata!: Table<MetaRow, string>;

  constructor() {
    super('event-karwalo');
    // Bump the version and add an upgrade step in ./migrations when the shape changes.
    this.version(1).stores({
      rosters: 'eventId',
      passes: '[eventId+h], eventId',
      qrScans: 'id, eventId, at',
      pendingOperations: 'operationId, eventId, createdAt',
      syncMetadata: 'key',
    });
  }
}

export const db = new EventKarwaloDatabase();
