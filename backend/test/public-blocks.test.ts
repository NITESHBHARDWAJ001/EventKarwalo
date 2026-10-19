import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCK_LIMIT, BLOCK_VARIANTS, BLOCK_TYPES, blockAnchor, contentBlockHasData, effectiveSections, parseVideoUrl, publicBlockView, publicConfigSchema,
  readPublicConfig, resolveBlocks, SECTION_KEYS, type ContentPresence,
} from '../src/modules/public-events/public-config';

const ok = (c: unknown) => publicConfigSchema.safeParse(c).success;
const none: ContentPresence = { hasSponsors: false, hasFaqs: false, hasContact: false, hasSpeakers: false, hasSchedule: false, hasSubEvents: false, hasFeedbackForm: false, hasForms: false };
const full: ContentPresence = { hasSponsors: true, hasFaqs: true, hasContact: true, hasSpeakers: true, hasSchedule: true, hasSubEvents: true, hasFeedbackForm: true, hasForms: true };
const CLOUD = 'https://res.cloudinary.com/demo/image/upload/a.jpg';

test('every block type has a default design and every design name is short and plain', () => {
  for (const t of BLOCK_TYPES) {
    assert.ok(BLOCK_VARIANTS[t].length >= 1, `${t} needs at least one design`);
    for (const v of BLOCK_VARIANTS[t]) assert.match(v, /^[a-zA-Z]{3,20}$/, `${t}/${v}`);
  }
});

test('blocks accept valid designs and reject unknown types and designs', () => {
  assert.equal(ok({ blocks: [{ id: 'schedule', type: 'schedule', variant: 'timeline' }, { id: 'intro', type: 'richText', data: { body: 'Hello' } }] }), true);
  assert.equal(ok({ blocks: [{ id: 'x1', type: 'carousel' }] }), false, 'unknown type');
  assert.equal(ok({ blocks: [{ id: 'schedule', type: 'schedule', variant: 'fireworks' }] }), false, 'unknown design');
  assert.equal(ok({ blocks: [{ id: 'Bad Id!', type: 'richText' }] }), false, 'bad id');
  assert.equal(ok({ blocks: [{ id: 'a', type: 'richText' }] }), false, 'ids are at least 2 characters');
});

test('every event section can be saved back exactly as the server derived it', () => {
  // Regression: `subEvents` has a capital letter and was rejected by the id rule.
  const derived = resolveBlocks({});
  assert.equal(derived.length, SECTION_KEYS.length);
  assert.equal(ok({ blocks: derived }), true);
});

test('block ids are unique, and each event section appears at most once under its own name', () => {
  assert.equal(ok({ blocks: [{ id: 'one', type: 'richText' }, { id: 'one', type: 'stats' }] }), false, 'duplicate id');
  assert.equal(ok({ blocks: [{ id: 'about', type: 'about' }, { id: 'about-2', type: 'about' }] }), false, 'about twice');
  assert.equal(ok({ blocks: [{ id: 'speakers-x', type: 'speakers' }] }), false, 'an event block uses its own type as id');
  assert.equal(ok({ blocks: [{ id: 'text-a', type: 'richText' }, { id: 'text-b', type: 'richText' }] }), true, 'content blocks can repeat');
});

test('a page can have at most 40 blocks', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `text-${i}`, type: 'richText' }));
  assert.equal(ok({ blocks: many(BLOCK_LIMIT) }), true);
  assert.equal(ok({ blocks: many(BLOCK_LIMIT + 1) }), false);
});

test('only YouTube and Vimeo links are accepted, and only their ids are kept', () => {
  assert.deepEqual(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), { provider: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ'), { provider: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(parseVideoUrl('https://youtube.com/shorts/dQw4w9WgXcQ'), { provider: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(parseVideoUrl('https://vimeo.com/123456789'), { provider: 'vimeo', id: '123456789' });
  assert.deepEqual(parseVideoUrl('https://player.vimeo.com/video/123456789'), { provider: 'vimeo', id: '123456789' });
  for (const bad of [
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'https://evil.example/youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&x=1" onload="alert(1)', 'javascript:alert(1)', 'https://user:pw@www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://vimeo.com/abc', 'https://www.youtube.com/playlist?list=PL12345678901', 'https://example.com/video.mp4', '',
  ]) {
    const r = parseVideoUrl(bad);
    // the one with a trailing attribute still only yields the clean 11-character id, never the injected text
    if (bad.includes('onload')) assert.ok(r === null || r.id === 'dQw4w9WgXcQ', bad);
    else assert.equal(r, null, bad);
  }
  assert.equal(ok({ blocks: [{ id: 'clip', type: 'video', data: { url: 'https://evil.example/x' } }] }), false, 'schema rejects other hosts');
  assert.equal(ok({ blocks: [{ id: 'clip', type: 'video', data: { url: 'https://youtu.be/dQw4w9WgXcQ' } }] }), true);
});

test('galleries take only our Cloudinary images, and at most 12', () => {
  const img = (url: string) => ({ url });
  assert.equal(ok({ blocks: [{ id: 'pics', type: 'gallery', data: { images: [img(CLOUD)] } }] }), true);
  assert.equal(ok({ blocks: [{ id: 'pics', type: 'gallery', data: { images: [img('https://evil.example/a.jpg')] } }] }), false);
  assert.equal(ok({ blocks: [{ id: 'pics', type: 'gallery', data: { images: [img('https://res.cloudinary.com.evil.example/a.jpg')] } }] }), false, 'look-alike host');
  assert.equal(ok({ blocks: [{ id: 'pics', type: 'gallery', data: { images: Array.from({ length: 13 }, () => img(CLOUD)) } }] }), false);
});

test('rich text, stats and countdown data are length-limited and typed', () => {
  assert.equal(ok({ blocks: [{ id: 'txt', type: 'richText', data: { body: 'x'.repeat(6001) } }] }), false);
  assert.equal(ok({ blocks: [{ id: 'nums', type: 'stats', data: { items: [{ value: '500+', label: 'Attendees' }] } }] }), true);
  assert.equal(ok({ blocks: [{ id: 'nums', type: 'stats', data: { items: [{ value: '', label: 'Attendees' }] } }] }), false, 'empty value');
  assert.equal(ok({ blocks: [{ id: 'nums', type: 'stats', data: { items: Array.from({ length: 9 }, () => ({ value: '1', label: 'x' })) } }] }), false, 'at most 8');
  assert.equal(ok({ blocks: [{ id: 'when', type: 'countdown', data: { target: 'event' } }] }), true);
  assert.equal(ok({ blocks: [{ id: 'when', type: 'countdown', data: { target: '2026-12-01T09:00:00.000Z' } }] }), true);
  assert.equal(ok({ blocks: [{ id: 'when', type: 'countdown', data: { target: 'next week' } }] }), false);
});

test('unknown data cannot ride along on event blocks or any block', () => {
  const r = publicConfigSchema.parse({ blocks: [{ id: 'faqs', type: 'faqs', data: { script: '<script>1</script>' } }] });
  assert.equal(r.blocks![0]!.data, undefined, 'event blocks keep their data in the event');
  const t = publicConfigSchema.parse({ blocks: [{ id: 'txt', type: 'richText', data: { body: 'Hi', evil: '<img onerror=1>' } }] });
  assert.deepEqual(t.blocks![0]!.data, { body: 'Hi' }, 'unknown keys are stripped');
});

test('style choices come from fixed lists, never free text', () => {
  assert.equal(ok({ blocks: [{ id: 'txt', type: 'richText', style: { tone: 'primary', spacing: 'roomy', width: 'wide', align: 'center' } }] }), true);
  assert.equal(ok({ blocks: [{ id: 'txt', type: 'richText', style: { tone: 'red; background:url(//evil)' } }] }), false);
  assert.equal(ok({ blocks: [{ id: 'txt', type: 'richText', style: { width: '100vw' } }] }), false);
});

test('pages saved before blocks existed get blocks from their section order and switches', () => {
  const legacy = resolveBlocks({ order: ['faqs', 'about'], sections: { faqs: false } });
  assert.deepEqual(legacy.slice(0, 2).map((b) => [b.id, b.type, b.hidden ?? false]), [['faqs', 'faqs', true], ['about', 'about', false]]);
  assert.equal(legacy.length, SECTION_KEYS.length, 'everything else follows in the default order');
  assert.equal(resolveBlocks({}).map((b) => b.type).join(), SECTION_KEYS.join());
});

test('an organizer who saved blocks is not second-guessed by the old switches', () => {
  const cfg = publicConfigSchema.parse({ blocks: [{ id: 'about', type: 'about' }, { id: 'faqs', type: 'faqs', hidden: true }], sections: { about: false } });
  const eff = effectiveSections(cfg, full);
  assert.equal(eff.about, true, 'the block wins over the legacy switch');
  assert.equal(eff.faqs, false, 'hidden block');
  assert.equal(eff.sponsors, false, 'a section with no block is not on the page');
});

test('effective sections still behave as before for pages without blocks', () => {
  const empty = effectiveSections({}, none);
  assert.equal(empty.about && empty.venue && empty.registration && empty.announcements, true);
  assert.equal(empty.schedule || empty.speakers || empty.sponsors || empty.faqs || empty.contact || empty.subEvents, false);
  assert.ok(Object.values(effectiveSections({}, full)).every(Boolean));
  assert.equal(effectiveSections({ sections: { faqs: false } }, full).faqs, false);
});

test('content blocks show only once they have something to show', () => {
  const b = (type: string, data: unknown) => publicConfigSchema.parse({ blocks: [{ id: 'blk-1', type, data }] }).blocks![0]!;
  const ev = { startsAt: null as Date | null };
  assert.equal(contentBlockHasData(b('richText', { body: '  ' }), ev), false);
  assert.equal(contentBlockHasData(b('richText', { body: 'Hi' }), ev), true);
  assert.equal(contentBlockHasData(b('gallery', { images: [] }), ev), false);
  assert.equal(contentBlockHasData(b('gallery', { images: [{ url: CLOUD }] }), ev), true);
  assert.equal(contentBlockHasData(b('stats', {}), ev), false);
  assert.equal(contentBlockHasData(b('video', {}), ev), false);
  assert.equal(contentBlockHasData(b('countdown', { target: 'event' }), ev), false, 'no start date, nothing to count down to');
  assert.equal(contentBlockHasData(b('countdown', { target: 'event' }), { startsAt: new Date() }), true);
  assert.equal(contentBlockHasData(b('countdown', { target: '2030-01-01T00:00:00Z' }), ev), true, 'a custom date does not need the event date');
});

test('the public view of a block fills defaults and reduces a video to provider and id', () => {
  const v = publicBlockView(publicConfigSchema.parse({ blocks: [{ id: 'clip', type: 'video', data: { url: 'https://youtu.be/dQw4w9WgXcQ', caption: 'Last year' } }] }).blocks![0]!);
  assert.equal(v.variant, 'wide');
  assert.deepEqual(v.style, { tone: 'auto', spacing: 'normal', width: 'normal', align: 'left' });
  assert.deepEqual(v.data, { embed: { provider: 'youtube', id: 'dQw4w9WgXcQ' }, caption: 'Last year' });
  assert.ok(!JSON.stringify(v).includes('youtu.be'), 'the stored link itself is not sent on');
});

test('anchors: event blocks keep the addresses links already use', () => {
  assert.equal(blockAnchor({ id: 'registration', type: 'registration' }), 'register');
  assert.equal(blockAnchor({ id: 'announcements', type: 'announcements' }), 'updates');
  assert.equal(blockAnchor({ id: 'subEvents', type: 'subEvents' }), 'events');
  assert.equal(blockAnchor({ id: 'about', type: 'about' }), 'about');
  assert.equal(blockAnchor({ id: 'intro', type: 'richText' }), 'b-intro');
});

test('a corrupt stored config with blocks still becomes {} instead of throwing', () => {
  assert.deepEqual(readPublicConfig({ blocks: [{ id: 'x', type: 'nope' }] }), {});
  assert.deepEqual(readPublicConfig({ blocks: 'not a list' }), {});
});

test('hero designs', () => {
  for (const style of ['banner', 'centered', 'split', 'minimal']) assert.equal(ok({ hero: { style } }), true, style);
  assert.equal(ok({ hero: { style: 'explosion' } }), false);
});
