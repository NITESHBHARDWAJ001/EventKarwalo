// API smoke test for the block-based public page: saving blocks, what the public sees, validation, hidden blocks, the unsaved-draft
// preview, registration gating, old pages and corrupt data. Needs the backend on :4000 and the demo seed:
//   node test/api-smoke-blocks.mjs
// The demo event's page config and theme override are restored at the end.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
const SLUG = 'siet-tech-fest-2026';
const CLOUD = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };
async function call(method, path, token, body) {
  const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'EventKarwalo@123' })).json.accessToken;
const admin = await login('admin@siet.edu');
const participant = await login('participant@siet.edu');
const org = (await call('GET', '/auth/me', admin)).json.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === SLUG);
const base = `/organizations/${org}/events/${ev.id}`;
const prisma = new PrismaClient();
const original = await prisma.event.findUnique({ where: { id: ev.id }, select: { publicConfig: true, coverImageUrl: true, status: true } });
const originalTheme = await prisma.themeConfig.findFirst({ where: { level: 'EVENT', ownerId: ev.id } });
const pub = async () => (await call('GET', `/public/events/${SLUG}`)).json;
const save = (config) => call('PUT', `${base}/public-page`, admin, config);
const ids = (p) => p.blocks.map((b) => b.id).join();

try {
  // ---------------------------------------------------------------- an old page: blocks come from the old settings
  await prisma.event.update({ where: { id: ev.id }, data: { publicConfig: { order: ['schedule', 'about'], sections: { faqs: false } } } });
  let p = await pub();
  ok(Array.isArray(p.blocks) && p.blocks.length > 3, 'a page saved before blocks existed still gets blocks', JSON.stringify(p.blocks)?.slice(0, 100));
  ok(p.blocks[0].id === 'schedule' && p.blocks[1].id === 'about', 'in the order it always had');
  ok(!p.blocks.some((b) => b.id === 'faqs'), 'and sections switched off stay off');
  ok(p.blocks.every((b) => b.variant && b.anchor && b.style.tone === 'auto'), 'every block carries a design, an anchor and default styling');
  ok(p.blocks.find((b) => b.id === 'registration').anchor === 'register' && p.blocks.find((b) => b.id === 'about').anchor === 'about', 'event sections keep their old link addresses');
  ok(p.sections.schedule === true && p.order[0] === 'schedule', 'the older fields (sections, order) are still sent for older clients');

  // Regression: the editor opens an old page with the blocks the server derived, and must be able to save them back unchanged
  // (the `subEvents` section has a capital letter in its name, which an earlier id rule rejected).
  const snap = (await call('GET', `${base}/public-page`, admin)).json;
  let r = await save({ blocks: snap.blocks });
  ok(r.status === 200 && r.json.config.blocks.length === snap.blocks.length, 'the blocks derived for an old page can be saved back as they are', r.text.slice(0, 160));
  ok((await pub()).blocks.some((b) => b.id === 'subEvents'), 'including the section whose name has a capital letter');
  r = await call('POST', `${base}/public-page/preview`, admin, { config: { blocks: snap.blocks } });
  ok(r.status === 200, 'and previewed');

  // ---------------------------------------------------------------- a page built from blocks
  const blocks = [
    { id: 'welcome', type: 'richText', variant: 'columns', eyebrow: 'Hello', title: 'Welcome to the fest', intro: 'Three days of making things.', style: { tone: 'primary', spacing: 'roomy', width: 'narrow', align: 'center' }, data: { body: '## What to expect\n\nWorkshops, talks and a **hackathon**.\n\n- Bring a laptop\n- Bring a friend' } },
    { id: 'countdown', type: 'countdown', variant: 'banner', data: { target: 'event', doneText: 'We are live!' } },
    { id: 'about', type: 'about', variant: 'plain', title: 'About the fest' },
    { id: 'schedule', type: 'schedule', variant: 'timeline' },
    { id: 'speakers', type: 'speakers', variant: 'grid', style: { tone: 'muted' } },
    { id: 'faqs', type: 'faqs', hidden: true },
    { id: 'clip', type: 'video', variant: 'card', title: 'Last year', data: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', caption: 'Highlights' } },
    { id: 'numbers', type: 'stats', variant: 'band', data: { items: [{ value: '1,200+', label: 'Attendees' }, { value: '40', label: 'Speakers' }] } },
    { id: 'gallery', type: 'gallery', variant: 'carousel', data: { images: [{ url: CLOUD, alt: 'Crowd', caption: 'Opening night' }] } },
    { id: 'empty-text', type: 'richText', data: { body: '   ' } },
    { id: 'hidden-pics', type: 'gallery', hidden: true, data: { images: [{ url: 'https://res.cloudinary.com/demo/image/upload/SECRETPIC.jpg' }] } },
    { id: 'registration', type: 'registration' },
  ];
  r = await save({ blocks, hero: { style: 'split', headline: 'Tech Fest' } });
  ok(r.status === 200 && r.json.config.blocks.length === blocks.length, 'the organizer saves a page made of blocks', r.text.slice(0, 200));
  ok(r.json.blocks.length === blocks.length, 'the editor snapshot lists the blocks, including hidden ones');
  p = await pub();
  ok(ids(p).startsWith('welcome,countdown,about,schedule,speakers,clip,numbers,gallery'), 'visitors get them in the organizer\'s order', ids(p));
  ok(!ids(p).includes('faqs') && !ids(p).includes('hidden-pics'), 'hidden blocks are not sent');
  ok(!ids(p).includes('empty-text'), 'a text block with nothing in it is not shown');
  ok(!JSON.stringify(p).includes('SECRETPIC'), "a hidden block's content is not in the public payload at all");
  ok(!ids(p).includes('sponsors') && p.sections.sponsors === false && p.sections.faqs === false, 'a section with no block is off');
  const w = p.blocks.find((b) => b.id === 'welcome');
  ok(w.variant === 'columns' && w.title === 'Welcome to the fest' && w.eyebrow === 'Hello' && w.intro && w.style.tone === 'primary' && w.style.align === 'center' && w.data.body.includes('**hackathon**'), 'headings, design, styling and text arrive', JSON.stringify(w).slice(0, 220));
  ok(w.anchor === 'b-welcome', 'content blocks get their own anchor');
  const clip = p.blocks.find((b) => b.id === 'clip');
  ok(clip.data.embed.provider === 'youtube' && clip.data.embed.id === 'dQw4w9WgXcQ' && clip.data.caption === 'Highlights', 'the video arrives as provider and id');
  ok(!JSON.stringify(p).includes('youtube.com/watch'), 'the original link is not sent');
  ok(p.blocks.find((b) => b.id === 'numbers').data.items.length === 2 && p.blocks.find((b) => b.id === 'gallery').data.images[0].caption === 'Opening night', 'stats and gallery data arrive');
  ok(p.blocks.find((b) => b.id === 'countdown').data.target === 'event' && p.event.startsAt, 'the countdown counts to the event start');
  ok(p.hero.style === 'split', 'the hero design is saved');
  ok(p.blocks.find((b) => b.id === 'speakers').variant === 'grid' && p.blocks.find((b) => b.id === 'about').variant === 'plain', 'designs for event sections are kept');
  ok(p.blocks.find((b) => b.id === 'registration').variant === 'default', 'a block without a design gets the default');
  ok(!JSON.stringify(p).match(/admin@siet\.edu|passwordHash|"orgId"/), 'no private data leaks into the page');

  // ---------------------------------------------------------------- validation
  const bad = async (label, b, extra = {}) => { const x = await save({ blocks: b, ...extra }); ok(x.status === 400, `rejected: ${label}`, `${x.status} ${x.text.slice(0, 120)}`); };
  await bad('a video from another site', [{ id: 'clip', type: 'video', data: { url: 'https://evil.example/watch?v=dQw4w9WgXcQ' } }]);
  await bad('a look-alike YouTube host', [{ id: 'clip', type: 'video', data: { url: 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ' } }]);
  await bad('an image from another site', [{ id: 'pics', type: 'gallery', data: { images: [{ url: 'https://evil.example/a.jpg' }] } }]);
  await bad('an unknown block type', [{ id: 'widget', type: 'iframe' }]);
  await bad('an unknown design', [{ id: 'schedule', type: 'schedule', variant: 'spiral' }]);
  await bad('the same section twice', [{ id: 'about', type: 'about' }, { id: 'about-two', type: 'about' }]);
  await bad('free-text styling', [{ id: 'txt', type: 'richText', style: { tone: 'red;position:fixed' } }]);
  await bad('41 blocks', Array.from({ length: 41 }, (_, i) => ({ id: `text-${i}`, type: 'richText' })));
  await bad('an over-long text', [{ id: 'txt', type: 'richText', data: { body: 'x'.repeat(6001) } }]);
  await bad('a made-up hero design', [], { hero: { style: 'explosion' } });
  r = await save({ blocks: [{ id: 'clip', type: 'video', data: { url: 'https://evil.example/x' } }] });
  ok(r.json.error?.details && JSON.stringify(r.json.error.details).includes('YouTube'), 'the error says what is wrong in plain words', r.text.slice(0, 200));
  ok((await call('PUT', `${base}/public-page`, participant, { blocks })).status === 403, 'a participant cannot change the page');
  ok((await call('PUT', `${base}/public-page`, null, { blocks })).status === 401, 'nor can a signed-out visitor');
  ok(ids(await pub()).startsWith('welcome,countdown'), 'a rejected save changes nothing');

  // ---------------------------------------------------------------- the unsaved-draft preview
  const savedBefore = ids(await pub());
  const draft = { config: { blocks: [{ id: 'about', type: 'about' }, { id: 'draft-note', type: 'richText', title: 'Only in the draft', data: { body: 'Not saved yet' } }] }, theme: { primary: '#123456' }, coverImageUrl: CLOUD };
  r = await call('POST', `${base}/public-page/preview`, admin, draft);
  ok(r.status === 200 && r.json.blocks.map((b) => b.id).join() === 'about,draft-note', 'the preview shows the draft as the page would look', r.text.slice(0, 160));
  ok(r.json.theme.primary === '#123456' && r.json.event.coverImageUrl === CLOUD, 'including unsaved colours and cover image');
  ok(r.json.preview === true && r.json.presence && typeof r.json.presence.schedule === 'boolean', 'a staff preview also says which sections have content');
  ok(ids(await pub()) === savedBefore, 'and nothing was saved');
  ok((await pub()).theme.primary !== '#123456', 'not even the colours');
  ok(!('presence' in (await pub())), 'the public page does not get the staff-only extras');
  ok((await call('POST', `${base}/public-page/preview`, admin, { config: { blocks: [{ id: 'clip', type: 'video', data: { url: 'https://evil.example/x' } }] } })).status === 400, 'a draft that would not save is refused');
  ok((await call('POST', `${base}/public-page/preview`, admin, { coverImageUrl: 'https://evil.example/c.jpg' })).status === 400, 'including an outside cover image');
  ok((await call('POST', `${base}/public-page/preview`, participant, draft)).status === 403, 'only staff can preview drafts');
  ok((await call('POST', `${base}/public-page/preview`, null, draft)).status === 401, 'and they must be signed in');
  ok((await call('POST', `${base}/public-page/preview`, admin, {})).json.blocks.length > 0, 'an empty draft previews the saved page');

  // ---------------------------------------------------------------- the registration form follows the blocks
  await save({ blocks: blocks.filter((b) => b.id !== 'registration') });
  r = await call('POST', `/public/events/${SLUG}/register`, null, { data: { full_name: 'Block Tester' } });
  ok(r.status === 409, 'removing the registration block closes sign-up', `${r.status} ${r.text.slice(0, 100)}`);
  await save({ blocks });
  r = await call('POST', `/public/events/${SLUG}/register`, null, { data: {} });
  ok(r.status !== 409 && r.status !== 404, 'with the block back, the form is open again (this empty submission fails validation, as it should)', `${r.status}`);

  // ---------------------------------------------------------------- bad data already in the database
  await prisma.event.update({ where: { id: ev.id }, data: { publicConfig: { blocks: [{ id: 'x', type: 'nope' }], hero: { headline: 'Kept?' } } } });
  r = await call('GET', `/public/events/${SLUG}`);
  ok(r.status === 200 && r.json.blocks.length > 3, 'a corrupt saved page does not break the public page: it falls back to the default blocks', `${r.status}`);
  await prisma.event.update({ where: { id: ev.id }, data: { publicConfig: { blocks: 'not-a-list' } } });
  ok((await call('GET', `/public/events/${SLUG}`)).status === 200 && (await call('GET', `${base}/public-page`, admin)).status === 200, 'and the editor can still open it');

  // ---------------------------------------------------------------- draft events are still private
  await prisma.event.update({ where: { id: ev.id }, data: { publicConfig: { blocks }, status: 'DRAFT' } });
  ok((await call('GET', `/public/events/${SLUG}`)).status === 404, 'a draft event has no public page');
  ok((await call('POST', `${base}/public-page/preview`, admin, {})).status === 200, 'but staff can still preview it');
} finally {
  await prisma.event.update({ where: { id: ev.id }, data: { publicConfig: original.publicConfig, coverImageUrl: original.coverImageUrl, status: original.status } });
  if (originalTheme) await prisma.themeConfig.update({ where: { id: originalTheme.id }, data: { tokens: originalTheme.tokens } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
