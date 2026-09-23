import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIcs } from './ics';

const base = { slug: 'fest', name: 'Fest, 2026; big', startsAt: '2026-11-12T03:30:00.000Z', url: 'https://example.org/e/fest' };

test('times are UTC, and an event without an end is one hour long', () => {
  const ics = buildIcs({ ...base, endsAt: null });
  assert.match(ics, /DTSTART:20261112T033000Z/);
  assert.match(ics, /DTEND:20261112T043000Z/);
});

test('an explicit end time is used as given', () => {
  assert.match(buildIcs({ ...base, endsAt: '2026-11-13T15:30:00.000Z' }), /DTEND:20261113T153000Z/);
});

test('commas, semicolons and newlines in text are escaped', () => {
  const ics = buildIcs({ ...base, description: 'a\nb', location: 'Hall 1, Block A' });
  assert.match(ics, /SUMMARY:Fest\\, 2026\\; big/);
  assert.match(ics, /LOCATION:Hall 1\\, Block A/);
  assert.match(ics, /DESCRIPTION:a\\nb/);
});

test('long lines are folded to 75 octets and use CRLF', () => {
  const ics = buildIcs({ ...base, description: 'x'.repeat(400) });
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});
