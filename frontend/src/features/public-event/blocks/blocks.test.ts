import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RichText } from './rich-text';
import { BLOCK_META, embedUrl, isEventBlock, parseVideoUrl, type BlockType } from './block-meta';
import { applyTemplate, PAGE_TEMPLATES } from '../../public-page/presets';
import { buildPayload, duplicateBlock, insertBlock, makeBlock, missingSections, removeBlock } from '../../public-page/editor/model';

const html = (text: string) => renderToStaticMarkup(createElement(RichText, { text }));

test('rich text never lets organizer text become markup', () => {
  const out = html('<script>alert(1)</script> <img src=x onerror=alert(1)> <b>hi</b>');
  assert.ok(!out.includes('<script'), out);
  assert.ok(!out.includes('<img'), out);
  assert.ok(out.includes('&lt;script&gt;'), 'shown as text instead');
});

test('rich text only makes links from https addresses', () => {
  assert.ok(html('[ok](https://example.com/a?b=1)').includes('href="https://example.com/a?b=1"'));
  assert.ok(html('[ok](https://example.com)').includes('rel="noopener noreferrer nofollow"'));
  for (const bad of ['[x](javascript:alert(1))', '[x](http://example.com)', '[x](data:text/html,hi)', '[x](//evil.example)', '[x]( https://example.com)']) {
    assert.ok(!html(bad).includes('<a '), `${bad} must not become a link`);
  }
});

test('rich text formats headings, lists, quotes and emphasis', () => {
  const out = html('## Title\n\nHello **bold** and *soft*.\n\n- one\n- two\n\n1. first\n2. second\n\n> quoted');
  assert.ok(out.includes('<h3'), 'heading');
  assert.ok(out.includes('<strong>bold</strong>') && out.includes('<em>soft</em>'));
  assert.equal((out.match(/<li>/g) ?? []).length, 4);
  assert.ok(out.includes('<ul') && out.includes('<ol') && out.includes('<blockquote'));
});

test('rich text keeps single line breaks and ignores empty input', () => {
  assert.ok(html('line one\nline two').includes('<br/>'));
  assert.equal(html(''), '<div class="text-base"></div>');
});

test('the client video check agrees with the server rule', () => {
  assert.deepEqual(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), { provider: 'youtube', id: 'dQw4w9WgXcQ' });
  assert.deepEqual(parseVideoUrl('https://vimeo.com/123456789'), { provider: 'vimeo', id: '123456789' });
  for (const bad of ['http://youtu.be/dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'https://example.com/a.mp4', 'javascript:alert(1)', 'https://vimeo.com/abc', '']) assert.equal(parseVideoUrl(bad), null, bad);
});

test('embed addresses are built only from provider and id', () => {
  assert.equal(embedUrl({ provider: 'youtube', id: 'dQw4w9WgXcQ' }), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(embedUrl({ provider: 'vimeo', id: '123456789' }), 'https://player.vimeo.com/video/123456789');
});

test('every block type has a name, a description and at least one design', () => {
  for (const [type, meta] of Object.entries(BLOCK_META)) {
    assert.ok(meta.label && meta.description && meta.variants.length >= 1, type);
    assert.equal(meta.kind, isEventBlock(type as BlockType) ? 'event' : 'content', type);
    assert.equal(new Set(meta.variants.map((v) => v.id)).size, meta.variants.length, `${type} designs are unique`);
  }
});

test('adding, copying and removing blocks', () => {
  const start = [makeBlock('about'), makeBlock('schedule')];
  const text = makeBlock('richText');
  assert.match(text.id, /^[a-z0-9][a-z0-9-]{1,23}$/, 'new content blocks get a valid id');
  assert.equal(makeBlock('about').id, 'about', 'event blocks use their own name as the id');
  assert.deepEqual((makeBlock('countdown').data as { target: string }).target, 'event', 'a countdown starts on the event date');

  const withText = insertBlock(start, text, 'about');
  assert.deepEqual(withText.map((b) => b.type), ['about', 'richText', 'schedule'], 'inserted after the selected block');
  assert.deepEqual(insertBlock(start, text, null).map((b) => b.type), ['about', 'schedule', 'richText'], 'or at the end');

  const copy = duplicateBlock(withText, text.id);
  assert.ok(copy.newId && copy.newId !== text.id && copy.blocks.length === 4);
  assert.equal(duplicateBlock(withText, 'about').newId, null, 'a section from the event can only be on the page once');
  assert.deepEqual(removeBlock(withText, text.id).map((b) => b.type), ['about', 'schedule']);
  assert.ok(missingSections(start, ['about', 'schedule', 'faqs']).join() === 'faqs');
});

test('what is saved leaves out empty fields and half-filled rows', () => {
  const payload = buildPayload({
    config: {
      blocks: [
        { id: 'numbers', type: 'stats', title: '  ', data: { items: [{ value: '500+', label: 'Attendees' }, { value: '', label: 'Nothing' }] } },
        { id: 'pics', type: 'gallery', data: { images: [{ url: 'https://res.cloudinary.com/x/a.jpg', alt: '' }, { url: '' }] } },
      ],
      faqs: [{ question: 'Q?', answer: 'A' }, { question: 'Half', answer: '' }],
      sponsors: [{ name: 'Acme' }, { name: '  ' }],
    },
    theme: {}, cover: null,
  });
  assert.deepEqual(payload.blocks![0]!.data, { items: [{ value: '500+', label: 'Attendees' }] });
  assert.equal(payload.blocks![0]!.title, undefined, 'a blank title is dropped');
  assert.deepEqual(payload.blocks![1]!.data, { images: [{ url: 'https://res.cloudinary.com/x/a.jpg' }] });
  assert.equal(payload.faqs!.length, 1);
  assert.equal(payload.sponsors!.length, 1);
});

test('templates keep every section (unused ones hidden) and the organizer\'s own content', () => {
  for (const t of PAGE_TEMPLATES) {
    const existing = { blocks: [{ id: 'my-text', type: 'richText' as const, data: { body: 'Mine' } }, { id: 'empty-text', type: 'richText' as const, data: {} }] };
    const out = applyTemplate(existing, t);
    const types = out.blocks!.map((b) => b.type);
    for (const k of ['about', 'schedule', 'speakers', 'registration', 'faqs', 'contact']) assert.ok(types.includes(k as BlockType), `${t.key} keeps ${k}`);
    assert.ok(out.blocks!.some((b) => b.id === 'my-text'), `${t.key} keeps the organizer's text`);
    assert.ok(!out.blocks!.some((b) => b.id === 'empty-text'), `${t.key} drops empty content blocks`);
    assert.equal(new Set(out.blocks!.map((b) => b.id)).size, out.blocks!.length, `${t.key} has unique ids`);
    assert.equal(out.blocks!.filter((b) => isEventBlock(b.type)).length, new Set(out.blocks!.filter((b) => isEventBlock(b.type)).map((b) => b.type)).size, `${t.key} has each section once`);
  }
});
