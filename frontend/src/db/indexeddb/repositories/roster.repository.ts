import { db } from '../database';
import type { CachedPass, RosterMeta } from '../schemas';

export const rosterRepository = {
  meta: (eventId: string) => db.rosters.get(eventId),

  findPass: (eventId: string, h: string) => db.passes.get([eventId, h]),

  count: (eventId: string) => db.passes.where('eventId').equals(eventId).count(),

  /** Replace the whole cached roster for an event atomically (revoked passes simply disappear). */
  async replace(meta: RosterMeta, passes: CachedPass[]): Promise<void> {
    await db.transaction('rw', db.rosters, db.passes, async () => {
      await db.passes.where('eventId').equals(meta.eventId).delete();
      await db.passes.bulkPut(passes);
      await db.rosters.put(meta);
    });
  },

  async setCheckedIn(eventId: string, h: string, scope: string, at: string): Promise<void> {
    await db.passes.where('[eventId+h]').equals([eventId, h]).modify((p) => { p.checkedIn = { ...p.checkedIn, [scope]: at }; });
  },

  async clearCheckedIn(eventId: string, h: string, scope: string): Promise<void> {
    await db.passes.where('[eventId+h]').equals([eventId, h]).modify((p) => { const { [scope]: _drop, ...rest } = p.checkedIn; p.checkedIn = rest; });
  },
};
