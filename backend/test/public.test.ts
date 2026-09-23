import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveSections, publicConfigSchema, readPublicConfig, type ContentPresence } from '../src/modules/public-events/public-config';
import { makePublicRef, PUBLIC_REF_PATTERN } from '../src/modules/submissions/submissions.service';

const none: ContentPresence = { hasSponsors: false, hasFaqs: false, hasContact: false, hasSpeakers: false, hasSchedule: false, hasSubEvents: false, hasFeedbackForm: false };

test('public config accepts https links and rejects everything else', () => {
  const ok = (c: unknown) => publicConfigSchema.safeParse(c).success;
  assert.equal(ok({ contact: { website: 'https://siet.edu' } }), true);
  for (const bad of ['http://siet.edu', 'javascript:alert(1)', 'data:text/html,<script>1</script>', 'ftp://x.example', '//evil.example', 'siet.edu']) {
    assert.equal(ok({ contact: { website: bad } }), false, bad);
    assert.equal(ok({ venue: { mapUrl: bad } }), false, `map ${bad}`);
  }
});

test('images must be our own Cloudinary uploads', () => {
  assert.equal(publicConfigSchema.safeParse({ sponsors: [{ name: 'A', logoUrl: 'https://res.cloudinary.com/x/image/upload/a.png' }] }).success, true);
  assert.equal(publicConfigSchema.safeParse({ sponsors: [{ name: 'A', logoUrl: 'https://evil.example/a.png' }] }).success, false);
  assert.equal(publicConfigSchema.safeParse({ sponsors: [{ name: 'A', logoUrl: 'https://res.cloudinary.com.evil.example/a.png' }] }).success, false, 'look-alike host');
});

test('a corrupt stored config becomes {} instead of throwing', () => {
  assert.deepEqual(readPublicConfig({ faqs: 'nope', contact: { website: 'javascript:1' } }), {});
  assert.deepEqual(readPublicConfig(null), {});
  assert.deepEqual(readPublicConfig({ hero: { headline: 'Hi' } }), { hero: { headline: 'Hi' } });
});

test('sections need to be enabled AND have content (except always-on ones)', () => {
  const empty = effectiveSections({}, none);
  assert.equal(empty.about && empty.venue && empty.registration && empty.announcements, true, 'always-on sections default to on');
  assert.equal(empty.schedule || empty.speakers || empty.sponsors || empty.faqs || empty.contact || empty.subEvents, false, 'content sections hide when empty');

  const full = effectiveSections({}, { hasSponsors: true, hasFaqs: true, hasContact: true, hasSpeakers: true, hasSchedule: true, hasSubEvents: true, hasFeedbackForm: true });
  assert.ok(Object.values(full).every(Boolean));

  const off = effectiveSections({ sections: { faqs: false, registration: false } }, { ...none, hasFaqs: true });
  assert.equal(off.faqs, false, 'organizer switched it off');
  assert.equal(off.registration, false);
});

test('feedback section needs a published feedback form, same as registration needs a form', () => {
  const withoutForm = effectiveSections({}, { ...none, hasFeedbackForm: false });
  assert.equal(withoutForm.feedback, false);
  const withForm = effectiveSections({}, { ...none, hasFeedbackForm: true });
  assert.equal(withForm.feedback, true);
  const disabled = effectiveSections({ sections: { feedback: false } }, { ...none, hasFeedbackForm: true });
  assert.equal(disabled.feedback, false, 'organizer switched it off even though a form exists');
});

test('public references are well-formed, unguessable-looking and unique', () => {
  const refs = new Set<string>();
  for (let i = 0; i < 5000; i++) {
    const r = makePublicRef();
    assert.match(r, PUBLIC_REF_PATTERN);
    assert.doesNotMatch(r, /[ILOU]/, 'no ambiguous letters');
    refs.add(r);
  }
  assert.equal(refs.size, 5000, 'no collisions in 5,000 draws');
  assert.equal(PUBLIC_REF_PATTERN.test('0000-0000-000'), false);
  assert.equal(PUBLIC_REF_PATTERN.test('not-a-ref'), false);
});
