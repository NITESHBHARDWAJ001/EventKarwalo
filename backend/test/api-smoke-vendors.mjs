// API smoke test for the vendor marketplace: onboarding, profile, portfolio, packages, areas, moderation and the public pages.
// Needs the backend on :4000 and the demo seed loaded:  node test/api-smoke-vendors.mjs
// It creates its own vendor users and removes them (and everything under them) at the end, and puts the marketplace flag back.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') });

const B = 'http://localhost:4000/api/v1';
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
const login = async (email, password = 'EventKarwalo@123') => (await call('POST', '/auth/login', null, { email, password })).json.accessToken;
const prisma = new PrismaClient();
const stamp = Date.now();
const emails = [`vendor-a-${stamp}@test.dev`, `vendor-b-${stamp}@test.dev`];
const sa = await login('superadmin@eventkarwalo.dev');
const flagBefore = (await call('GET', '/platform/marketplace', sa)).json.enabled;

try {
  // ------------------------------------------------------------ the flag keeps everything hidden
  await call('PUT', '/platform/marketplace', sa, { enabled: false });
  ok((await call('GET', '/public/vendors')).status === 404, 'marketplace off: public vendor list is 404');
  ok((await call('GET', '/public/marketplace')).json.enabled === false, 'marketplace off: status says so');

  const tokens = [];
  for (const email of emails) {
    const r = await call('POST', '/auth/register', null, { email, password: 'Vendor@12345', name: 'Vendor Test' });
    tokens.push(r.json.accessToken);
  }
  const [ta, tb] = tokens;
  ok((await call('GET', '/vendors/me', ta)).status === 404, 'marketplace off: vendor APIs are 404 too');

  const norm = await call('PUT', '/platform/marketplace', ta, { enabled: true });
  ok(norm.status === 403, 'a normal user cannot switch the marketplace on', String(norm.status));
  ok((await call('PUT', '/platform/marketplace', sa, { enabled: true })).json.enabled === true, 'super admin switches it on');

  // ------------------------------------------------------------ onboarding
  const cats = (await call('GET', '/vendors/categories', ta)).json.categories;
  const photo = cats.find((c) => c.slug === 'photography'), dj = cats.find((c) => c.slug === 'dj');
  ok(cats.length >= 10 && photo && dj, 'starting categories exist', String(cats.length));
  ok((await call('GET', '/auth/me', ta)).json.vendor === null, '/auth/me: vendor is null before onboarding');

  let r = await call('POST', '/vendors', ta, { businessName: 'Reach me 9876543210', categoryIds: [photo.id] });
  ok(r.status === 400, 'business name with a phone number is rejected', r.text.slice(0, 120));
  r = await call('POST', '/vendors', ta, { businessName: 'Lens & Light Studio', categoryIds: ['nope'] });
  ok(r.status === 400, 'unknown category is rejected');
  r = await call('POST', '/vendors', ta, { businessName: 'Lens & Light Studio', categoryIds: [photo.id], city: 'Bengaluru', basePinCode: '560001' });
  ok(r.status === 201 && r.json.vendor.status === 'PENDING' && r.json.vendor.slug === 'lens-light-studio' || r.json.vendor?.slug?.startsWith('lens-light-studio'), 'vendor profile created as PENDING', r.text.slice(0, 160));
  const vendorA = r.json.vendor;
  ok(vendorA.areas.length === 1 && vendorA.areas[0] === '560001', 'home pin code becomes a default service area');
  ok((await call('POST', '/vendors', ta, { businessName: 'Second', categoryIds: [photo.id] })).status === 409, 'one profile per account');
  const me = (await call('GET', '/auth/me', ta)).json;
  ok(me.vendor?.id === vendorA.id && me.vendor.status === 'PENDING', '/auth/me carries the vendor');

  // ------------------------------------------------------------ profile editing + contact guard
  r = await call('PATCH', '/vendors/me', ta, { about: 'Call me on 98765 43210 for a discount' });
  ok(r.status === 400, 'about text with a phone number is rejected');
  r = await call('PATCH', '/vendors/me', ta, { tagline: 'Find us at www.mystudio.in' });
  ok(r.status === 400, 'tagline with a link is rejected');
  r = await call('PATCH', '/vendors/me', ta, { priceFrom: 50000, priceTo: 20000 });
  ok(r.status === 400, 'price range cannot be upside down');
  r = await call('PATCH', '/vendors/me', ta, { logoUrl: 'https://evil.example/x.png' });
  ok(r.status === 400, 'images must be uploaded (Cloudinary), not linked');
  r = await call('PATCH', '/vendors/me', ta, {
    tagline: 'Candid wedding and event photography', about: 'Ten years shooting weddings, college fests and corporate events across Karnataka.',
    yearsExperience: 10, teamSize: 4, languages: ['English', 'Hindi', 'Kannada'], priceFrom: 25000, priceTo: 90000, priceUnit: 'PER_EVENT',
    categoryIds: [photo.id, dj.id],
  });
  ok(r.status === 200 && r.json.vendor.categories.length === 2 && r.json.vendor.priceFrom === 25000, 'profile saved', r.text.slice(0, 160));
  ok((await call('PATCH', '/vendors/me', ta, { priceFrom: 99000 })).status === 400, 'raising the start above the saved top is rejected');

  // portfolio / packages / areas
  const img = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
  r = await call('POST', '/vendors/me/portfolio', ta, { imageUrl: img, caption: 'Sangeet night' });
  ok(r.status === 201, 'portfolio photo added');
  const itemId = r.json.item.id;
  ok((await call('POST', '/vendors/me/portfolio', ta, { imageUrl: img, caption: 'email me a@b.com' })).status === 400, 'caption with an email is rejected');
  r = await call('POST', '/vendors/me/packages', ta, { name: 'Full day wedding', price: 60000, unit: 'PER_EVENT', includes: ['2 photographers', 'Edited album', '500 edited photos'], description: 'Sunrise to reception.' });
  ok(r.status === 201, 'package created');
  const pkgId = r.json.package.id;
  ok((await call('POST', '/vendors/me/packages', ta, { name: 'Free', price: 0 })).status === 400, 'a package needs a price');
  r = await call('PUT', '/vendors/me/areas', ta, { areas: ['560001', '561', '560001'] });
  ok(r.status === 200 && r.json.areas.length === 2, 'areas replaced and de-duplicated', r.text);
  ok((await call('PUT', '/vendors/me/areas', ta, { areas: ['12345'] })).status === 400, 'a 5-digit area is rejected');

  // another vendor cannot touch these
  const other = (await call('POST', '/vendors', tb, { businessName: 'Beat Box Events', categoryIds: [dj.id], city: 'Mysuru', basePinCode: '570001' })).json.vendor;
  ok((await call('DELETE', `/vendors/me/portfolio/${itemId}`, tb)).status === 404, "cannot delete another vendor's photo");
  ok((await call('PATCH', `/vendors/me/packages/${pkgId}`, tb, { price: 1 })).status === 404, "cannot edit another vendor's package");

  // ------------------------------------------------------------ not public until approved
  ok((await call('GET', `/public/vendors/${vendorA.slug}`)).status === 404, 'PENDING vendor is not public');
  ok(!(await call('GET', '/public/vendors')).text.includes(vendorA.slug), 'PENDING vendor is not listed');
  ok((await call('GET', '/platform/marketplace/vendors', ta)).status === 403, 'normal users cannot open the moderation list');
  const queue = (await call('GET', '/platform/marketplace/vendors?status=PENDING', sa)).json.vendors;
  ok(queue.some((v) => v.id === vendorA.id) && queue.some((v) => v.id === other.id), 'admin sees both in the PENDING queue');
  ok((await call('PATCH', `/platform/marketplace/vendors/${vendorA.id}`, sa, { status: 'BLOCKED' })).status === 400, 'blocking needs a reason');
  ok((await call('PATCH', `/platform/marketplace/vendors/${vendorA.id}`, sa, { status: 'ACTIVE', verified: true })).status === 200, 'admin approves and verifies vendor A');
  ok((await call('PATCH', `/platform/marketplace/vendors/${other.id}`, sa, { status: 'ACTIVE' })).status === 200, 'admin approves vendor B');

  // ------------------------------------------------------------ the public pages
  r = await call('GET', `/public/vendors/${vendorA.slug}`);
  const pv = r.json.vendor;
  ok(r.status === 200 && pv.businessName === 'Lens & Light Studio' && pv.verified === true, 'public profile loads');
  ok(pv.portfolio.length === 1 && pv.packages.length === 1 && pv.packages[0].includes.length === 3, 'portfolio and packages are included');
  const blob = r.text;
  const leaked = [emails[0], emails[1], 'passwordHash', 'ownerId', 'statusNote', 'status"'].filter((f) => blob.includes(f));
  ok(leaked.length === 0, 'no owner email, owner id or status data in the public payload', leaked.join(', '));
  ok((await call('GET', `/public/vendors/${vendorA.slug}?pin=560001`)).json.vendor.serves === true, 'serves: exact pin code');
  ok((await call('GET', `/public/vendors/${vendorA.slug}?pin=561234`)).json.vendor.serves === true, 'serves: 3-digit area covers 561234');
  ok((await call('GET', `/public/vendors/${vendorA.slug}?pin=110001`)).json.vendor.serves === false, 'serves: false outside the area');
  ok((await call('GET', `/public/vendors/${vendorA.slug}`)).json.vendor.serves === null, 'serves: null when no pin was given');

  r = await call('GET', '/public/vendors');
  ok(r.json.vendors.some((v) => v.slug === vendorA.slug) && r.json.vendors.some((v) => v.slug === other.slug), 'both approved vendors are listed');
  const slugs = async (qs) => (await call('GET', `/public/vendors${qs}`)).json.vendors.map((v) => v.slug);
  ok((await slugs('?category=dj')).includes(other.slug) && (await slugs('?category=dj')).includes(vendorA.slug), 'category filter: A offers DJ too');
  ok(!(await slugs('?category=photography')).includes(other.slug), 'category filter excludes vendors without it');
  ok((await slugs('?pin=570001')).includes(other.slug) && !(await slugs('?pin=570001')).includes(vendorA.slug), 'pin filter: only vendors serving that pin');
  ok((await slugs('?pin=561999')).includes(vendorA.slug), 'pin filter: 3-digit area matches');
  ok((await slugs('?q=beat')).includes(other.slug) && !(await slugs('?q=beat')).includes(vendorA.slug), 'text search by name');
  ok((await slugs('?verified=true')).includes(vendorA.slug) && !(await slugs('?verified=true')).includes(other.slug), 'verified filter');
  ok((await call('GET', '/public/vendors?pin=abc')).status === 400, 'a bad pin is a 400');
  ok((await call('GET', '/public/vendor-categories')).json.categories.find((c) => c.slug === 'dj').vendorCount >= 2, 'category vendor counts');

  // ------------------------------------------------------------ moderation
  ok((await call('PATCH', `/platform/marketplace/vendors/${vendorA.id}`, sa, { status: 'SUSPENDED', note: 'Profile photos missing' })).status === 200, 'admin suspends with a reason');
  ok((await call('GET', `/public/vendors/${vendorA.slug}`)).status === 404, 'SUSPENDED vendor disappears from the public');
  ok((await call('GET', '/vendors/me', ta)).json.vendor.statusNote === 'Profile photos missing', 'the vendor can read the reason');
  await call('PATCH', `/platform/marketplace/vendors/${vendorA.id}`, sa, { status: 'BLOCKED', note: 'Took a payment off-platform' });
  ok((await call('PATCH', '/vendors/me', ta, { tagline: 'back again' })).status === 403, 'a blocked vendor cannot edit');
  await call('PATCH', `/platform/marketplace/vendors/${vendorA.id}`, sa, { status: 'ACTIVE' });
  ok((await call('GET', '/vendors/me', ta)).json.vendor.statusNote === null, 'reactivating clears the note');

  // ------------------------------------------------------------ categories
  r = await call('POST', '/platform/marketplace/categories', sa, { name: `Test Category ${stamp}` });
  ok(r.status === 201, 'admin adds a category');
  const catId = r.json.category.id;
  await call('PATCH', `/platform/marketplace/categories/${catId}`, sa, { isActive: false });
  ok(!(await call('GET', '/vendors/categories', ta)).json.categories.some((c) => c.id === catId), 'a hidden category is not offered');
  ok((await call('POST', '/vendors/me/portfolio', ta, { imageUrl: img })).status === 201 && (await call('DELETE', `/vendors/me/portfolio/${itemId}`, ta)).status === 204, 'photo can be removed');
  await prisma.serviceCategory.delete({ where: { id: catId } });
} finally {
  await call('PUT', '/platform/marketplace', sa, { enabled: flagBefore });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
