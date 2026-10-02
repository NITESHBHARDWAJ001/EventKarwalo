import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTAL_CARDS, portalSettingsSchema, readPortalSettings, visibleCards, welcomeNotes } from '../src/modules/portal/portal-settings';

test('by default every card shows for everyone', () => {
  const s = readPortalSettings({});
  for (const t of ['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE'] as const) assert.ok(PORTAL_CARDS.every((c) => visibleCards(s, [t])[c]));
});

test('hiding a card affects only that kind of person', () => {
  const s = readPortalSettings({ hidden: { ATTENDEE: ['pass', 'tasks'] } });
  assert.equal(visibleCards(s, ['ATTENDEE']).pass, false);
  assert.equal(visibleCards(s, ['ATTENDEE']).schedule, true);
  assert.equal(visibleCards(s, ['VOLUNTEER']).pass, true);
});

test('a person with several types sees a card if any of their types shows it', () => {
  const s = readPortalSettings({ hidden: { ATTENDEE: ['shifts'], VOLUNTEER: [] } });
  assert.equal(visibleCards(s, ['ATTENDEE', 'VOLUNTEER']).shifts, true);
  assert.equal(visibleCards(s, ['ATTENDEE']).shifts, false);
});

test('unknown cards are rejected and a corrupt stored value falls back to the defaults', () => {
  assert.equal(portalSettingsSchema.safeParse({ hidden: { ATTENDEE: ['nope'] } }).success, false);
  assert.equal(portalSettingsSchema.safeParse({ welcome: { ATTENDEE: 'x'.repeat(601) } }).success, false);
  assert.deepEqual(readPortalSettings('garbage'), { hidden: {}, welcome: {}, teams: { enabled: false, maxSize: 4 } });
  assert.deepEqual(readPortalSettings({ hidden: 5 }), { hidden: {}, welcome: {}, teams: { enabled: false, maxSize: 4 } });
});

test('welcome notes are gathered for the person\'s types, blanks and duplicates dropped', () => {
  const s = readPortalSettings({ welcome: { ATTENDEE: 'Doors open at 9', VOLUNTEER: '  Report to the help desk  ', JUDGE: 'Doors open at 9' } });
  assert.deepEqual(welcomeNotes(s, ['ATTENDEE', 'VOLUNTEER']), ['Doors open at 9', 'Report to the help desk']);
  assert.deepEqual(welcomeNotes(s, ['PERFORMER']), []);
  assert.deepEqual(welcomeNotes(s, ['ATTENDEE', 'JUDGE']), ['Doors open at 9']);
});
