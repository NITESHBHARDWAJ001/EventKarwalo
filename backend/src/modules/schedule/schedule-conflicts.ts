export interface ScheduleItem {
  id: string;
  startsAt: Date | null;
  endsAt: Date | null;
  location: string | null;
}

export interface Conflict {
  type: 'room' | 'person';
  a: string;
  b: string;
  /** Room name, or the id of the person who is double-booked. */
  subject: string;
}

const overlaps = (a: ScheduleItem, b: ScheduleItem) =>
  Boolean(a.startsAt && a.endsAt && b.startsAt && b.endsAt && a.startsAt < b.endsAt && b.startsAt < a.endsAt);

/**
 * Finds double-bookings: two items overlapping in the same room, or one person assigned to two overlapping items.
 * Back-to-back items (one ends exactly when the next starts) are not conflicts.
 * `people` maps item id -> ids of people assigned to it.
 */
export function findConflicts(items: ScheduleItem[], people: Map<string, string[]>): Conflict[] {
  const out: Conflict[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]!;
      const b = items[j]!;
      if (!overlaps(a, b)) continue;
      if (a.location && b.location && a.location.trim().toLowerCase() === b.location.trim().toLowerCase()) {
        out.push({ type: 'room', a: a.id, b: b.id, subject: a.location.trim() });
      }
      const shared = (people.get(a.id) ?? []).filter((p) => (people.get(b.id) ?? []).includes(p));
      for (const p of new Set(shared)) out.push({ type: 'person', a: a.id, b: b.id, subject: p });
    }
  }
  return out;
}
