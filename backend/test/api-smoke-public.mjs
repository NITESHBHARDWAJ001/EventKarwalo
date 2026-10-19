// API smoke test for the PUBLIC event page + registration (unauthenticated endpoints) and their admin config.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-public.mjs
// Registrations it creates are removed again at the end.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
const SLUG = 'siet-tech-fest-2026';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };

async function call(method, path, token, body) {
  const res = await fetch(B + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}
const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'EventKarwalo@123' })).json.accessToken;
const admin = await login('admin@siet.edu');
const manager = await login('manager@siet.edu');
const participant = await login('participant@siet.edu');
const org = (await call('GET', '/auth/me', admin)).json.organizations[0].id;
const ev = (await call('GET', `/organizations/${org}/events`, admin)).json.events.find((e) => e.slug === SLUG);
const base = `/organizations/${org}/events/${ev.id}`;
const prisma = new PrismaClient();
const stamp = Date.now();

// ---------------------------------------------------------------- the public page
let r = await call('GET', `/public/events/${SLUG}`);
const page = r.json;
ok(r.status === 200 && page.event.name === 'SIET Tech Fest 2026', 'public page loads without logging in', r.text.slice(0, 120));
ok(page.theme.primary === '#2F5BEA' && page.theme.radius === 'round', 'event theme override wins over platform default', JSON.stringify(page.theme));
ok(page.sections.registration && page.sections.schedule && page.sections.faqs && page.sections.sponsors && page.sections.contact && page.sections.speakers, 'sections with content are on', JSON.stringify(page.sections));
ok(page.announcements.length === 1 && page.announcements[0].title === 'Registrations are open!', 'only PUBLIC + live announcements appear', JSON.stringify(page.announcements.map((a) => a.title)));
ok(page.schedule.some((s) => s.name === 'Opening Keynote' && s.speakers.includes('Dr. Meera Kapoor')), 'schedule shows speakers by name');
ok(page.speakers.length === 1 && page.speakers[0].name === 'Dr. Meera Kapoor', 'speakers section built from assignments');
ok(page.registration.available === true && page.registration.form.definition.fields.length > 5, 'registration form is offered', JSON.stringify(page.registration).slice(0, 100));

// No private data may leak. Contact email techfest@siet.edu is public on purpose; user/submission data is not.
const blob = r.text;
const forbidden = ['admin@siet.edu', 'manager@siet.edu', 'volunteer@siet.edu', 'judge@siet.edu', 'speaker@siet.edu', 'participant@siet.edu',
  '@example.com', 'passwordHash', 'createdById', '"orgId"', 'refreshToken', 'Volunteer briefing', 'Judging panel', 'Cultural night line-up', 'Print participant badges', 'Bring your laptop'];
const leaked = forbidden.filter((f) => blob.includes(f));
ok(leaked.length === 0, 'no private data (user emails, submissions, tasks, non-public announcements) in the payload', leaked.join(', '));
ok(!('id' in page.event) && !('orgId' in page.event), 'event payload exposes no internal ids');

ok((await call('GET', '/public/events/does-not-exist')).status === 404, 'unknown slug -> 404');

// Draft events are invisible to the public
await call('PATCH', base, admin, { status: 'DRAFT' });
ok((await call('GET', `/public/events/${SLUG}`)).status === 404, 'DRAFT event -> 404 (existence is not revealed)');
ok((await call('POST', `/public/events/${SLUG}/register`, null, { data: { full_name: 'X Y Z' } })).status === 404, 'cannot register for a draft event');
await call('PATCH', base, admin, { status: 'PUBLISHED' });
await call('PUT', `${base}/features`, admin, { flags: { public_page_enabled: false } });
ok((await call('GET', `/public/events/${SLUG}`)).status === 404, 'public_page_enabled=false -> 404');
await call('PUT', `${base}/features`, admin, { flags: { public_page_enabled: true } });

// ---------------------------------------------------------------- registration
const person = (over = {}) => ({
  full_name: 'Smoke Tester', email: `smoke+${stamp}@example.test`, phone: '+91 98765 43210', college: 'SIET', branch: 'cse', year: '3rd',
  participation_type: 'participant', interests: ['hackathon'], consent: true, ...over,
});
r = await call('POST', `/public/events/${SLUG}/register`, null, { data: { full_name: 'Al', email: 'nope' } });
ok(r.status === 422 && r.json.error.details.email && r.json.error.details.phone, 'invalid registration -> 422 with per-field errors', r.text.slice(0, 200));
r = await call('POST', `/public/events/${SLUG}/register`, null, { data: person({ participation_type: 'volunteer' }) });
ok(r.status === 422 && r.json.error.details.availability, 'conditional required field enforced server-side', r.text.slice(0, 200));

r = await call('POST', `/public/events/${SLUG}/register`, null, { data: person() });
const ref = r.json.reference;
ok(r.status === 201 && /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(ref) && r.json.status === 'received', 'valid registration -> reference code', r.text);
r = await call('POST', `/public/events/${SLUG}/register`, null, { data: person({ email: `SMOKE+${stamp}@Example.Test` }) });
ok(r.status === 409 && r.json.error.code === 'ALREADY_REGISTERED' && !r.text.includes(ref), 'duplicate email (case-insensitive) -> 409 without revealing the reference', r.text);

r = await call('GET', `/public/registrations/${ref}`);
ok(r.status === 200 && r.json.status === 'received' && r.json.event.slug === SLUG, 'status lookup by reference', r.text);
ok(JSON.stringify(Object.keys(r.json).sort()) === JSON.stringify(['event', 'reference', 'status', 'submittedAt']) && !r.text.includes('Smoke') && !r.text.includes('example.test'), 'status lookup exposes no personal data', r.text);
ok((await call('GET', `/public/registrations/${ref.toLowerCase()}`)).status === 200, 'reference is case-insensitive');
ok((await call('GET', '/public/registrations/not-a-ref')).status === 404, 'malformed reference -> 404');
ok((await call('GET', '/public/registrations/0000-0000-0000')).status === 404, 'unknown reference -> 404');

// A staff member approves it -> the registrant sees the new status
const subs = (await call('GET', `${base}/forms/${page.registration.form && (await call('GET', `${base}/forms`, admin)).json.forms.find((f) => f.purpose === 'REGISTRATION').id}/submissions?q=smoke%2B${stamp}`, admin)).json;
const sub = subs.items[0];
ok(subs.total === 1 && sub.metadata.source === 'public', 'registration lands in the admin Responses list, marked as public', JSON.stringify(subs).slice(0, 150));
const formId = sub.formId;
r = await call('PATCH', `${base}/forms/${formId}/submissions/${sub.id}/status`, manager, { status: 'APPROVED' });
ok((await call('GET', `/public/registrations/${ref}`)).json.status === 'approved', 'approval shows up on the public status page');

// Honeypot: bots fill the hidden "website" field
const before = (await call('GET', `${base}/forms/${formId}/submissions`, admin)).json.total;
r = await call('POST', `/public/events/${SLUG}/register`, null, { data: person({ email: `smoke+bot${stamp}@example.test` }), website: 'http://spam.example' });
ok(r.status === 201, 'honeypot: bot gets a normal-looking response');
ok((await call('GET', `${base}/forms/${formId}/submissions`, admin)).json.total === before, 'honeypot: nothing was actually stored');
ok((await call('GET', `/public/registrations/${r.json.reference}`)).status === 404, 'honeypot: the fake reference does not exist');

// ---------------------------------------------------------------- registration rules (admin-configured)
const cfg = (await call('GET', `${base}/public-page`, admin)).json;
ok(cfg.config.faqs.length === 5 && cfg.forms.some((f) => f.purpose === 'REGISTRATION'), 'admin can read the public-page config + form list');
const put = (config) => call('PUT', `${base}/public-page`, admin, config);

r = await put({ ...cfg.config, registration: { ...cfg.config.registration, open: false } });
ok(r.status === 200 && (await call('GET', `/public/events/${SLUG}`)).json.registration.reason === 'closed', 'registration can be closed');
ok((await call('POST', `/public/events/${SLUG}/register`, null, { data: person({ email: `smoke+closed${stamp}@example.test` }) })).status === 409, 'closed registration rejects submissions server-side');
r = await put({ ...cfg.config, registration: { ...cfg.config.registration, open: true, limit: 1 } });
ok((await call('GET', `/public/events/${SLUG}`)).json.registration.reason === 'full', 'capacity limit closes registration when full');
r = await put({ ...cfg.config, registration: { ...cfg.config.registration, open: true, closesAt: '2020-01-01T00:00:00Z' } });
ok((await call('GET', `/public/events/${SLUG}`)).json.registration.reason === 'closed', 'closing date in the past closes registration');
r = await put({ ...cfg.config, sections: { registration: false, faqs: false } });
const off = (await call('GET', `/public/events/${SLUG}`)).json;
ok(off.registration === null && off.sections.registration === false && off.sections.faqs === false, 'sections can be turned off (registration disappears entirely)');
await put(cfg.config); // restore
ok((await call('GET', `/public/events/${SLUG}`)).json.registration.available === true, 'config restored');

// ---------------------------------------------------------------- admin config validation (injection-proofing)
const bad = async (patch, label) => ok((await put({ ...cfg.config, ...patch })).status === 400, label);
await bad({ contact: { website: 'http://insecure.example' } }, 'http:// links rejected');
await bad({ contact: { website: 'javascript:alert(1)' } }, 'javascript: links rejected');
await bad({ contact: { social: { instagram: 'data:text/html,<script>' } } }, 'data: links rejected');
await bad({ sponsors: [{ name: 'Evil', logoUrl: 'https://evil.example/logo.png' }] }, 'sponsor logos must be our own Cloudinary uploads');
await bad({ venue: { mapUrl: 'ftp://x' } }, 'map link must be https');
await bad({ faqs: Array.from({ length: 21 }, () => ({ question: 'q', answer: 'a' })) }, 'FAQ count is capped');
ok((await call('PUT', `${base}/public-page/theme`, admin, { primary: 'red' })).status === 400, 'theme colours must be 6-digit hex');
ok((await call('PUT', `${base}/public-page/theme`, admin, { logoUrl: 'javascript:alert(1)' })).status === 400, 'theme logo must be https');
ok((await call('PATCH', base, admin, { coverImageUrl: 'https://evil.example/x.png' })).status === 400, 'cover image must be a Cloudinary upload');

// A stored config that is corrupt must not take the page down
await prisma.event.update({ where: { id: ev.id }, data: { publicConfig: { contact: { website: 'javascript:alert(1)' }, faqs: 'nope' } } });
ok((await call('GET', `/public/events/${SLUG}`)).status === 200, 'corrupt stored config degrades gracefully instead of 500');
await put(cfg.config);

// ---------------------------------------------------------------- staff-only routes + preview
ok((await call('GET', `${base}/public-page`, participant)).status === 403, 'participant cannot open the public-page editor');
ok((await call('PUT', `${base}/public-page`, null, cfg.config)).status === 401, 'anonymous cannot edit the public page');
ok((await call('GET', `${base}/public-page`, manager)).status === 200, 'event manager can edit their event page');
await call('PATCH', base, admin, { status: 'DRAFT' });
r = await call('GET', `${base}/public-page/preview`, admin);
ok(r.status === 200 && r.json.preview === true && r.json.event.name === 'SIET Tech Fest 2026', 'draft event can be previewed by staff');
await call('PATCH', base, admin, { status: 'PUBLISHED' });
ok((await call('GET', `/organizations/${org}/events/not-mine/public-page`, admin)).status === 404, 'foreign event id -> 404');

// theme override + reset
r = await call('PUT', `${base}/public-page/theme`, admin, { primary: '#0F766E', fontHeading: 'inter' });
ok(r.status === 200 && (await call('GET', `/public/events/${SLUG}`)).json.theme.primary === '#0F766E', 'theme change is reflected on the public page');
r = await call('DELETE', `${base}/public-page/theme`, admin);
// ...to whatever the organization (or, failing that, the platform) gives it: the org may have its own theme set
const inherited = (await call('GET', `/organizations/${org}/theme`, admin)).json.theme.primary;
ok((await call('GET', `/public/events/${SLUG}`)).json.theme.primary === inherited, 'resetting the theme falls back to the organization / platform theme', inherited);
await call('PUT', `${base}/public-page/theme`, admin, { primary: '#2F5BEA', secondary: '#0B1B3B', accent: '#F5B301', fontHeading: 'sora', radius: 'round' });

// ---------------------------------------------------------------- cleanup
// One of these (`ref`) was approved, which (Phase 7) auto-issues a QR pass. QrPass.subjectId is a loose
// polymorphic reference (not a real FK), so deleting the submission does NOT cascade to it — remove it first
// or it's left behind as an orphan pointing at a deleted submission.
const testSubs = await prisma.$queryRaw`SELECT id FROM "FormSubmission" WHERE data ->> 'email' LIKE ${'smoke+%' + stamp + '%@example.test'} OR data ->> 'email' = ${`smoke+${stamp}@example.test`}`;
// ------------------------------------------------------------------ layout / order / hero style
const baseCfg = (await call('GET', `${base}/public-page`, admin)).json.config;
const { layout: _l, order: _o, ...plain } = baseCfg;
plain.hero = { ...(plain.hero ?? {}) }; delete plain.hero.style;
await put(plain);
let pub = (await call('GET', `/public/events/${SLUG}`)).json;
ok(pub.layout === 'top' && pub.order.length === 12 && pub.order[0] === 'about', 'a page with no layout/order keeps the top bar and the default order');
r = await put({ ...plain, layout: 'sidebar', order: ['faqs', 'contact', 'about'], hero: { ...plain.hero, style: 'centered' } });
ok(r.status === 200, 'organizer can save layout, order and headline style');
pub = (await call('GET', `/public/events/${SLUG}`)).json;
ok(pub.layout === 'sidebar' && pub.hero.style === 'centered', 'public page reports the chosen layout and headline style');
ok(pub.order.slice(0, 3).join() === 'faqs,contact,about' && new Set(pub.order).size === 12, 'listed sections come first, the rest follow, none lost or repeated');
ok((await put({ ...plain, layout: 'grid' })).status === 400, 'unknown layout is rejected');
ok((await put({ ...plain, order: ['about', 'about'] })).status === 400, 'duplicate section in order is rejected');
ok((await put({ ...plain, order: ['nope'] })).status === 400, 'unknown section in order is rejected');
await put(plain); // back to the original look

// ------------------------------------------------------------------ public directory
let dir = await call('GET', '/public/events?when=all', null);
ok(dir.status === 200 && dir.json.events.some((e) => e.slug === SLUG), 'the public directory lists the published event', dir.text.slice(0, 120));
ok(dir.json.events.every((e) => Object.keys(e).sort().join() === 'category,coverImageUrl,endsAt,location,name,organizer,slug,startsAt,status'), 'directory entries expose whitelisted fields only', JSON.stringify(Object.keys(dir.json.events[0] ?? {})));
ok(!JSON.stringify(dir.json).includes('publicConfig') && !JSON.stringify(dir.json).includes('orgId'), 'no internal ids or config leak through the directory');
ok((await call('GET', '/public/events?q=zzz-no-such-event&when=all', null)).json.events.length === 0, 'directory search filters (and is not overridden by the date filter)');
ok((await call('GET', '/public/events?q=tech&when=all', null)).json.events.some((e) => e.slug === SLUG), 'directory search matches name/category/location');
ok((await call('GET', '/public/events?when=bogus', null)).status === 400, 'an unknown time filter is rejected');

if (testSubs.length) await prisma.qrPass.deleteMany({ where: { subjectType: 'SUBMISSION', subjectId: { in: testSubs.map((s) => s.id) } } });
const removed = await prisma.$executeRaw`DELETE FROM "FormSubmission" WHERE data ->> 'email' LIKE ${'smoke+%' + stamp + '%@example.test'} OR data ->> 'email' = ${`smoke+${stamp}@example.test`}`;
ok(removed >= 1, `cleanup removed ${removed} test registration(s) and any QR passes they had`);
await prisma.$disconnect();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
