import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backoffMs, resolveSyncResult } from './conflict-handler';

test('server accepted the check-in: nothing to undo, adopt the server time', () => {
  const r = resolveSyncResult({ result: 'checked_in' }, { result: 'checked_in', checkedInAt: '2026-11-12T04:00:00.000Z' });
  assert.equal(r.result, 'checked_in');
  assert.equal(r.needsAttention, false);
  assert.equal(r.revertLocalCheckIn, false);
  assert.equal(r.adoptServerTime, '2026-11-12T04:00:00.000Z');
});

test('someone else got there first: not an error, and the server (earliest) time wins', () => {
  const r = resolveSyncResult({ result: 'checked_in' }, { result: 'already_checked_in', checkedInAt: '2026-11-12T03:50:00.000Z' });
  assert.equal(r.result, 'checked_in', 'the volunteer really did scan them; we do not call it a failure');
  assert.equal(r.needsAttention, false);
  assert.equal(r.revertLocalCheckIn, false, 'they ARE checked in, just earlier than we thought');
  assert.equal(r.adoptServerTime, '2026-11-12T03:50:00.000Z');
  assert.match(r.note ?? '', /another device/i);
});

test('an unverified offline scan that turns out to be a duplicate becomes "already checked in"', () => {
  const r = resolveSyncResult({ result: 'pending_verification' }, { result: 'already_checked_in', checkedInAt: '2026-11-12T03:50:00.000Z' });
  assert.equal(r.result, 'already_checked_in');
  assert.equal(r.needsAttention, false);
});

test('a refused check-in is undone locally and flagged for a human, never dropped silently', () => {
  for (const reason of ['invalid', 'revoked', 'not_approved'] as const) {
    const r = resolveSyncResult({ result: 'checked_in' }, { result: reason });
    assert.equal(r.result, 'rejected', reason);
    assert.equal(r.needsAttention, true, reason);
    assert.equal(r.revertLocalCheckIn, true, `${reason}: we had optimistically marked them in`);
    assert.ok(r.note && r.note.length > 5, reason);
  }
});

test('a refused scan we never marked locally has nothing to revert but is still flagged', () => {
  const r = resolveSyncResult({ result: 'pending_verification' }, { result: 'invalid' });
  assert.equal(r.revertLocalCheckIn, false);
  assert.equal(r.needsAttention, true);
  assert.equal(r.result, 'rejected');
});

test('retry backoff doubles and is capped at 30 seconds', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 20].map(backoffMs), [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  assert.equal(backoffMs(-3), 1000, 'never negative or NaN');
});
