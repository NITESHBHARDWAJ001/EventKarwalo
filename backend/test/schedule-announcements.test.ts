import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findConflicts, type ScheduleItem } from '../src/modules/schedule/schedule-conflicts';
import { audienceMatches, isLive } from '../src/modules/announcements/audience';

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 12, h, m));
const item = (id: string, from: [number, number?] | null, to: [number, number?] | null, location: string | null): ScheduleItem => ({
  id, location, startsAt: from ? at(...from) : null, endsAt: to ? at(...to) : null,
});

test('room conflicts: overlap in the same room (case-insensitive) is flagged', () => {
  const c = findConflicts([item('a', [9], [11], 'Hall A'), item('b', [10], [12], 'hall a ')], new Map());
  assert.deepEqual(c, [{ type: 'room', a: 'a', b: 'b', subject: 'Hall A' }]);
});

test('back-to-back items and different rooms are not conflicts', () => {
  assert.deepEqual(findConflicts([item('a', [9], [10], 'Hall A'), item('b', [10], [11], 'Hall A')], new Map()), []);
  assert.deepEqual(findConflicts([item('a', [9], [11], 'Hall A'), item('b', [10], [12], 'Hall B')], new Map()), []);
});

test('unscheduled items never conflict', () => {
  assert.deepEqual(findConflicts([item('a', null, null, 'Hall A'), item('b', [10], [12], 'Hall A')], new Map()), []);
});

test('person conflicts: one person on two overlapping items, even in different rooms', () => {
  const people = new Map([['a', ['u1', 'u2']], ['b', ['u2']], ['c', ['u1']]]);
  const c = findConflicts([item('a', [9], [11], 'Hall A'), item('b', [10], [12], 'Hall B'), item('c', [11], [12], 'Hall C')], people);
  assert.deepEqual(c, [{ type: 'person', a: 'a', b: 'b', subject: 'u2' }]);
});

test('audience matching by role, sub-event and everyone', () => {
  const a = (audience: never, subEventId: string | null = null) => ({ audience, subEventId });
  assert.equal(audienceMatches(a('EVERYONE' as never), [], []), true);
  assert.equal(audienceMatches(a('VOLUNTEERS' as never), ['volunteer'], []), true);
  assert.equal(audienceMatches(a('VOLUNTEERS' as never), ['participant'], []), false);
  assert.equal(audienceMatches(a('JUDGES' as never), ['participant', 'judge'], []), true);
  assert.equal(audienceMatches(a('SUB_EVENT' as never, 's1'), ['participant'], ['s1']), true);
  assert.equal(audienceMatches(a('SUB_EVENT' as never, 's1'), ['participant'], ['s2']), false);
  assert.equal(audienceMatches(a('SUB_EVENT' as never, null), [], ['s1']), false);
  assert.equal(audienceMatches(a('PARTICIPANTS' as never), ['some_custom_role'], []), false);
});

test('isLive: draft, scheduled, live and expired', () => {
  const now = new Date('2026-11-12T10:00:00Z');
  const d = (s: string) => new Date(s);
  assert.equal(isLive({ publishedAt: null, expiresAt: null }, now), false, 'draft');
  assert.equal(isLive({ publishedAt: d('2026-11-13T00:00:00Z'), expiresAt: null }, now), false, 'scheduled');
  assert.equal(isLive({ publishedAt: d('2026-11-12T09:00:00Z'), expiresAt: null }, now), true, 'live');
  assert.equal(isLive({ publishedAt: d('2026-11-12T09:00:00Z'), expiresAt: d('2026-11-12T09:30:00Z') }, now), false, 'expired');
});
