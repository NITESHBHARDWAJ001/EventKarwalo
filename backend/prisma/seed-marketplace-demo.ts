/**
 * DEMO marketplace activity for local development (never part of the production deploy). Run after `npm run prisma:seed:vendors`,
 * with the backend running:
 *   npm run prisma:seed:marketplace            # adds customers, requests with quotes, chats, bookings, reviews
 *   npm run prisma:seed:marketplace -- --reset # removes the demo customers and their activity first, then adds it again
 *
 * Everything goes through the real API, so prices, commission, notifications and rules are exactly what the app produces.
 * All demo logins use the password EventKarwalo@123.
 */
import bcrypt from 'bcryptjs';
import { PrismaClient, type KycDocKind, type KycEntity, type KycStatus } from '@prisma/client';
import { encryptBytes, encryptText } from '../src/common/utils/crypto';

const prisma = new PrismaClient();
const API = process.env.API_URL ?? 'http://localhost:4000/api/v1';
const PASSWORD = 'EventKarwalo@123';
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const pastDays = (n: number) => new Date(Date.now() - n * DAY);

const CUSTOMERS = [
  { key: 'asha', email: 'asha@customers.dev', name: 'Asha Verma' },
  { key: 'rohit', email: 'rohit@customers.dev', name: 'Rohit Desai' },
  { key: 'neha', email: 'neha@customers.dev', name: 'Neha Iyer' },
  { key: 'priya', email: 'priya@customers.dev', name: 'Priya Menon' },
  { key: 'vikas', email: 'vikas@customers.dev', name: 'Vikas Sharma' },
  { key: 'sana', email: 'sana@customers.dev', name: 'Sana Qureshi' },
  { key: 'arjun', email: 'arjun@customers.dev', name: 'Arjun Nair' },
] as const;
const VENDORS = {
  lens: 'lens@vendors.dev', spice: 'spice@vendors.dev', beats: 'beats@vendors.dev', petals: 'petals@vendors.dev', groove: 'groove@vendors.dev',
  nightowl: 'nightowl@vendors.dev', banyan: 'banyan@vendors.dev', glow: 'glow@vendors.dev',
} as const;
const SLUG = { lens: 'lens-light-studio', spice: 'spice-route-caterers', groove: 'groove-theory-djs', nightowl: 'night-owl-sound', banyan: 'the-banyan-courtyard', glow: 'glow-studio', petals: 'petals-pearls-decor' };

type Key = keyof typeof VENDORS | (typeof CUSTOMERS)[number]['key'];
const tokens = new Map<string, string>();

async function raw(method: string, path: string, token: string | null, body?: unknown) {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}
/** One API call as a given demo person. A refusal stops the seed with the server's reason, so a broken scenario is never half-hidden. */
async function as(who: Key, method: string, path: string, body?: unknown) {
  const r = await raw(method, path, tokens.get(who) ?? null, body);
  if (r.status >= 400) throw new Error(`${who} ${method} ${path} -> ${r.status} ${typeof r.json === 'string' ? r.json : JSON.stringify(r.json?.error ?? r.json)}`);
  return r.json;
}

async function login(email: string): Promise<string> {
  const r = await raw('POST', '/auth/login', null, { email, password: PASSWORD });
  if (r.status !== 200) throw new Error(`Cannot sign in as ${email} (${r.status}). Run "npm run prisma:seed:vendors" first.`);
  return r.json.accessToken;
}

async function reset() {
  const users = await prisma.user.findMany({ where: { email: { endsWith: '@customers.dev' } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  const vendorUsers = await prisma.user.findMany({ where: { email: { endsWith: '@vendors.dev' } }, select: { id: true } });
  await prisma.report.deleteMany({ where: { reporterId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.notification.deleteMany({ where: { userId: { in: vendorUsers.map((u) => u.id) } } });
  await prisma.vendorUnavailableDate.deleteMany({});
  await prisma.vendorPayoutAccount.deleteMany({});
  await prisma.vendorKyc.deleteMany({});
  await prisma.marketplaceStrike.deleteMany({ where: { userId: { in: vendorUsers.map((u) => u.id) } } });
  console.log(`Removed ${ids.length} demo customers and their activity.`);
}

// ------------------------------------------------------------------ verification (KYC)

/** A one-pixel PNG, standing in for a scanned document. */
const SAMPLE_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const DOCS: Record<KycEntity, KycDocKind[]> = {
  INDIVIDUAL: ['PAN_CARD', 'ADDRESS_PROOF'], PROPRIETORSHIP: ['PAN_CARD', 'ADDRESS_PROOF'],
  PARTNERSHIP: ['PAN_CARD', 'BUSINESS_PROOF', 'ADDRESS_PROOF'], COMPANY: ['PAN_CARD', 'BUSINESS_PROOF', 'ADDRESS_PROOF'],
};
const KYC: { email: string; status: KycStatus; entity: KycEntity; legal: string; pan: string; city: string; state: string; pin: string; note?: string }[] = [
  { email: 'lens@vendors.dev', status: 'APPROVED', entity: 'PROPRIETORSHIP', legal: 'Rhea Kulkarni', pan: 'AKLPK1234R', city: 'Pune', state: 'Maharashtra', pin: '411045' },
  { email: 'spice@vendors.dev', status: 'APPROVED', entity: 'PARTNERSHIP', legal: 'Spice Route Caterers LLP', pan: 'AAFFS4321K', city: 'Pune', state: 'Maharashtra', pin: '411014' },
  { email: 'groove@vendors.dev', status: 'APPROVED', entity: 'INDIVIDUAL', legal: 'Aditya Rao', pan: 'BCDPR5678G', city: 'Pune', state: 'Maharashtra', pin: '411045' },
  { email: 'nightowl@vendors.dev', status: 'APPROVED', entity: 'INDIVIDUAL', legal: 'Karan Mehta', pan: 'CDEPM2468H', city: 'Pune', state: 'Maharashtra', pin: '411001' },
  { email: 'banyan@vendors.dev', status: 'APPROVED', entity: 'COMPANY', legal: 'Banyan Hospitality Pvt Ltd', pan: 'AABCB1357D', city: 'Pune', state: 'Maharashtra', pin: '411014' },
  { email: 'glow@vendors.dev', status: 'APPROVED', entity: 'INDIVIDUAL', legal: 'Meera Joshi', pan: 'DEFPJ9753L', city: 'Pune', state: 'Maharashtra', pin: '411001' },
  { email: 'petals@vendors.dev', status: 'APPROVED', entity: 'PROPRIETORSHIP', legal: 'Lakshmi Nair', pan: 'EFGPN8642M', city: 'Bengaluru', state: 'Karnataka', pin: '560001' },
  // the review queue: one waiting for a decision, one sent back with a note
  { email: 'beats@vendors.dev', status: 'CHANGES_REQUESTED', entity: 'INDIVIDUAL', legal: 'Dev Malhotra', pan: 'FGHPM1122N', city: 'Pune', state: 'Maharashtra', pin: '411045', note: 'The address proof is cut off at the edge. Please upload the whole page.' },
  { email: 'pending@vendors.dev', status: 'SUBMITTED', entity: 'INDIVIDUAL', legal: 'Isha Kapoor', pan: 'GHIPK3344P', city: 'Pune', state: 'Maharashtra', pin: '411001' },
];

/** Puts each demo vendor in the verification state their story needs. Goes straight to the database: the people who would normally review it are not here. */
async function seedKyc() {
  const admin = await prisma.user.findUnique({ where: { email: 'superadmin@eventkarwalo.dev' }, select: { id: true } });
  let done = 0;
  for (const k of KYC) {
    const vendor = await prisma.vendorProfile.findFirst({ where: { owner: { email: k.email } }, select: { id: true, owner: { select: { name: true, email: true } } } });
    if (!vendor) continue;
    const decided = k.status === 'APPROVED' || k.status === 'CHANGES_REQUESTED';
    const data = {
      status: k.status, entityType: k.entity, legalName: k.legal, panEnc: encryptText('kyc', k.pan), panHint: `${k.pan.slice(0, 2)}XXXXXX${k.pan.slice(-2)}`,
      addressLine: '12, Main Road', city: k.city, state: k.state, pinCode: k.pin, contactName: vendor.owner.name, contactPhone: '9876543210', contactEmail: vendor.owner.email,
      submittedAt: pastDays(6), reviewedAt: decided ? pastDays(5) : null, reviewedById: decided ? admin?.id ?? null : null, reviewNote: k.note ?? null,
    };
    const row = await prisma.vendorKyc.upsert({ where: { vendorId: vendor.id }, update: data, create: { vendorId: vendor.id, ...data } });
    await prisma.vendorKycDocument.deleteMany({ where: { kycId: row.id } });
    for (const kind of DOCS[k.entity]) {
      await prisma.vendorKycDocument.create({ data: { kycId: row.id, kind, fileName: `${kind.toLowerCase()}.png`, mimeType: 'image/png', sizeBytes: SAMPLE_PNG.length, data: new Uint8Array(encryptBytes('kyc-doc', SAMPLE_PNG)) } });
    }
    done++;
  }
  console.log(`Verification set for ${done} demo vendors (7 approved, 1 waiting for review, 1 sent back).`);
}

// ------------------------------------------------------------------ helpers for the story

const convo = async (who: Key, vendor: keyof typeof SLUG, message: string) => (await as(who, 'POST', '/conversations', { vendorSlug: SLUG[vendor], message })).id as string;
const say = (who: Key, conversationId: string, body: string) => as(who, 'POST', `/conversations/${conversationId}/messages`, { body });
const offer = async (vendor: Key, conversationId: string, title: string, amount: number, days: number, description?: string) =>
  (await as(vendor, 'POST', '/bookings/offers', { conversationId, title, description: description ?? null, amount, eventDate: inDays(days) })).booking.id as string;
const accept = (customer: Key, id: string) => as(customer, 'POST', `/bookings/${id}/respond`, { accept: true });
/** Pays the next payment that is due: the advance first, then the balance. */
const pay = (customer: Key, id: string) => as(customer, 'POST', `/bookings/${id}/pay`);

/** A job that already happened: offered, accepted, paid, the event date moved into the past, completed, then reviewed. */
async function finishedJob(c: Key, v: keyof typeof VENDORS, vendorSlug: keyof typeof SLUG, title: string, amount: number, rating: number, comment: string, reply?: string, paidOut?: string) {
  const cv = await convo(c, vendorSlug, `Hello! We would like to book you for ${title}. Are you available?`);
  await say(v, cv, 'Yes, we are free. Sending you an offer now.');
  const id = await offer(v, cv, title, amount, 6);
  await accept(c, id); await pay(c, id);
  while ((await as(c, 'GET', `/bookings/${id}`)).booking.nextPayment) await pay(c, id);
  await prisma.booking.update({ where: { id }, data: { eventDate: pastDays(4) } });
  await as(c, 'POST', `/bookings/${id}/complete`);
  const { review } = await as(c, 'POST', '/reviews', { bookingId: id, rating, comment });
  if (reply) await as(v, 'POST', `/reviews/${review.id}/reply`, { reply });
  if (paidOut) await prisma.payout.update({ where: { bookingId: id }, data: { status: 'PAID', reference: paidOut, paidAt: pastDays(2) } });
  return id;
}

async function main() {
  if (process.argv.includes('--reset')) await reset();
  if (await prisma.user.findUnique({ where: { email: 'asha@customers.dev' } })) {
    console.log('Demo marketplace activity is already there. Use "-- --reset" to rebuild it.');
    return;
  }
  const alive = await raw('GET', '/public/marketplace', null).catch(() => null);
  if (!alive) throw new Error(`The backend is not reachable at ${API}. Start it with "npm run dev" first.`);

  // the marketplace and payments are what this data is for
  for (const key of ['marketplace_enabled', 'payments_enabled']) {
    const row = await prisma.featureFlag.findFirst({ where: { key, level: 'PLATFORM', ownerId: null } });
    if (row) await prisma.featureFlag.update({ where: { id: row.id }, data: { enabled: true } });
    else await prisma.featureFlag.create({ data: { key, level: 'PLATFORM', ownerId: null, enabled: true } });
  }
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  for (const c of CUSTOMERS) await prisma.user.upsert({ where: { email: c.email }, update: { name: c.name }, create: { email: c.email, name: c.name, passwordHash } });
  for (const c of CUSTOMERS) tokens.set(c.key, await login(c.email));
  for (const [k, email] of Object.entries(VENDORS)) tokens.set(k, await login(email));

  // ---------------------------------------------------------------- vendors: verification, money details and days off
  await seedKyc();
  await as('lens', 'PUT', '/vendors/me/payout-account', { method: 'UPI', holderName: 'Rhea Kulkarni', upiId: 'lensandlight@okicici' });
  await as('groove', 'PUT', '/vendors/me/payout-account', { method: 'BANK', holderName: 'Aditya Rao', accountNumber: '123456789012', ifsc: 'HDFC0001234', bankName: 'HDFC Bank' });
  await as('banyan', 'PUT', '/vendors/me/payout-account', { method: 'UPI', holderName: 'Suresh Patil', upiId: 'banyan.courtyard@oksbi' });
  const day = (n: number) => new Date(Date.now() + 5.5 * 3_600_000 + n * DAY).toISOString().slice(0, 10);
  await as('lens', 'PUT', '/vendors/me/availability', { add: [{ date: day(20), reason: 'Out of town' }, { date: day(21), reason: 'Out of town' }] });
  await as('spice', 'PUT', '/vendors/me/availability', { add: [{ date: day(15), reason: 'Kitchen maintenance' }] });
  await as('groove', 'PUT', '/vendors/me/availability', { add: [{ date: day(33), reason: 'Another gig' }] });

  // ---------------------------------------------------------------- the past: finished jobs, reviews, money already paid out
  await finishedJob('priya', 'lens', 'lens', 'Engagement shoot', 32000, 5, 'Rhea and the team were relaxed and quick. The photos came back in ten days and every one was lovely.', 'Thank you, Priya! It was a joy to shoot.', 'UTR20261001A');
  await finishedJob('vikas', 'lens', 'lens', 'Corporate annual day coverage', 45000, 5, 'Handled a large crowd without getting in anyone\'s way. Delivered on time.');
  await finishedJob('sana', 'lens', 'lens', 'Birthday party photography', 18000, 4, 'Good photos and friendly. A few were a little dark, but overall happy.', 'Thanks Sana! We will watch the lighting next time.');
  await finishedJob('vikas', 'spice', 'spice', 'Office lunch for 120', 54000, 5, 'Food was hot, on time and tasty. The live counter was a hit.');
  await finishedJob('arjun', 'spice', 'spice', 'Housewarming dinner for 80', 36000, 4, 'Very good food. Service staff were a bit slow to start but caught up.');
  await finishedJob('priya', 'groove', 'groove', 'College fest DJ night', 24000, 5, 'The floor was full all night. Great at reading the crowd.', 'Thank you! That crowd was amazing.', 'UTR20261002B');
  await finishedJob('sana', 'groove', 'groove', 'Cousin\'s sangeet', 30000, 4, 'Great music and a lively MC. Started 20 minutes late.');
  await finishedJob('arjun', 'groove', 'groove', 'Farewell party', 15000, 5, 'Exactly what we wanted for our budget.');
  await finishedJob('sana', 'banyan', 'banyan', 'Reception venue hire', 70000, 5, 'Beautiful courtyard and very helpful staff. Parking was easy.');
  await finishedJob('priya', 'glow', 'glow', 'Bridal makeup', 22000, 5, 'Natural look that lasted all day. Highly recommended.');
  await finishedJob('arjun', 'nightowl', 'nightowl', 'Office party sound', 12000, 3, 'Okay for the price. The speakers were fine but the DJ was quiet.');

  // ---------------------------------------------------------------- Asha: the customer with everything going on
  // 1. A request with competing quotes, one of them revised
  const dj = (await as('asha', 'GET', '/vendors/categories')).categories as { id: string; slug: string }[];
  const cat = (slug: string) => dj.find((c) => c.slug === slug)!.id;
  const r1 = (await as('asha', 'POST', '/requirements', { categoryId: cat('dj'), title: 'DJ for sangeet night', details: 'Evening sangeet for about 250 guests at a garden venue in Baner. We need a DJ with an MC, and good sound for an open-air space.', eventDate: inDays(24), pinCode: '411045', city: 'Pune', guestCount: 250, budgetMin: 20000, budgetMax: 45000, biddingEndsAt: inDays(5) })).id as string;
  const grooveQuote = {
    items: [
      { name: 'DJ and MC, five hours', quantity: 1, unit: 'FIXED', unitPrice: 20000 },
      { name: 'Line-array sound for open air', quantity: 1, unit: 'FIXED', unitPrice: 8000 },
      { name: 'Dance-floor lights', quantity: 1, unit: 'FIXED', unitPrice: 4000 },
    ],
    inclusions: ['Setup and sound check', 'Your song list played in order', 'Backup equipment on site'],
    exclusions: ['Venue power supply', 'Travel outside Pune'],
    terms: 'Overtime is 3,000 per extra hour. Date is held once the advance is paid.',
    schedule: [{ label: 'Advance', percent: 20, daysBeforeEvent: null }, { label: 'Second payment', percent: 30, daysBeforeEvent: 14 }, { label: 'Balance', percent: 50, daysBeforeEvent: 5 }],
    validUntil: inDays(4),
  };
  await as('groove', 'PUT', `/requirements/${r1}/bid`, { ...grooveQuote, discount: 0 });
  await as('nightowl', 'PUT', `/requirements/${r1}/bid`, { amount: 24000, note: 'DJ and speakers for four hours. Lights can be added for a little extra.' });
  await as('groove', 'PUT', `/requirements/${r1}/bid`, { ...grooveQuote, discount: 3000, terms: grooveQuote.terms + ' Lowered by 3,000 for your date.' });

  // 2. A request with one quote so far
  const r2 = (await as('asha', 'POST', '/requirements', { categoryId: cat('photography'), title: 'Photographer for college annual fest', details: 'Two-day annual fest with about 1,500 students. We need candid coverage and an edited gallery within two weeks.', eventDate: inDays(40), pinCode: '411001', city: 'Pune', guestCount: 1500, budgetMin: 20000, budgetMax: 60000, biddingEndsAt: inDays(9) })).id as string;
  await as('lens', 'PUT', `/requirements/${r2}/bid`, {
    items: [{ name: 'Photographer, full day', quantity: 4, unit: 'PER_DAY', unitPrice: 8000 }, { name: 'Edited photos with online gallery', quantity: 400, unit: 'EACH', unitPrice: 15 }],
    discount: 0, inclusions: ['Two photographers across both days', 'Gallery within two weeks'], exclusions: ['Printed albums'], validUntil: inDays(7),
  });

  // 3. A request that was awarded, paid, and is coming up
  const r3 = (await as('asha', 'POST', '/requirements', { categoryId: cat('catering'), title: 'Caterer for housewarming, 150 guests', details: 'Vegetarian lunch buffet with two starters and a dessert.', eventDate: inDays(12), pinCode: '411014', city: 'Pune', guestCount: 150, budgetMin: 40000, budgetMax: 80000, biddingEndsAt: inDays(3) })).id as string;
  const spiceBid = (await as('spice', 'PUT', `/requirements/${r3}/bid`, {
    items: [{ name: 'Vegetarian buffet', quantity: 150, unit: 'PER_PLATE', unitPrice: 320 }, { name: 'Service staff and crockery', quantity: 1, unit: 'FIXED', unitPrice: 4000 }],
    inclusions: ['Two starters and a dessert', 'Eight service staff'], exclusions: ['Tables and tents'],
    schedule: [{ label: 'Advance', percent: 25, daysBeforeEvent: null }, { label: 'Second payment', percent: 50, daysBeforeEvent: 7 }, { label: 'Balance', percent: 25, daysBeforeEvent: 2 }],
  })).bid.id as string;
  const won = await as('asha', 'POST', `/requirements/${r3}/accept`, { bidId: spiceBid });
  await say('spice', won.conversationId, 'Thank you for choosing us! Could you tell us if there is a lift or only stairs at the venue?');
  await pay('asha', won.bookingId); // the advance: the booking is confirmed and two payments are still ahead

  // 4. A request in an area with no matching vendor yet
  await as('asha', 'POST', '/requirements', { categoryId: cat('decor'), title: 'Stage decor for annual day', details: 'Simple floral stage backdrop and entrance arch for a school annual day.', eventDate: inDays(30), pinCode: '411001', city: 'Pune', guestCount: 400, budgetMin: 15000, budgetMax: 40000, biddingEndsAt: inDays(10) });

  // 5. A direct offer waiting for her answer, and a direct offer accepted but not yet paid
  const gc = await convo('asha', 'groove', 'Hi! I would like to book your "Sangeet night" package for a date next month. Could you send me an offer?');
  await say('groove', gc, 'Happy to play your sangeet! Could you tell us the venue name so we can plan the sound?');
  await offer('groove', gc, 'Sangeet night package', 28000, 31, 'Five hours with MC, line-array sound and dance-floor lights.');
  const nc = await convo('asha', 'nightowl', 'Hello, are you free for an office party on the 20th?');
  await say('nightowl', nc, 'Yes, we are free. Sending an offer.');
  const unpaid = await offer('nightowl', nc, 'Office party DJ', 11000, 10);
  await accept('asha', unpaid);

  // 6. Her own finished job, with a review
  await finishedJob('asha', 'lens', 'lens', 'Cousin\'s engagement shoot', 28000, 5, 'Rhea captured the little moments perfectly. Easy to work with and delivered early.', 'It was lovely to work with your family, Asha.');

  // 7. Chats: venue question answered (unread by Asha), and one waiting on the vendor
  const bc = await convo('asha', 'banyan', 'Is the courtyard free on the first Saturday of next month for around 200 guests?');
  await say('banyan', bc, 'Yes, that Saturday is open. A full day with the stage and green room is 60,000. Would you like to visit first?');
  const lc = await convo('asha', 'lens', 'Could you also cover a haldi function the evening before the main event?');
  void lc;

  // 8. Shortlist
  for (const s of ['lens', 'banyan', 'glow'] as const) await as('asha', 'PUT', `/vendors/saved/${SLUG[s]}`);

  // ---------------------------------------------------------------- Rohit: a dispute, a report, and open leads for vendors
  const rr = (await as('rohit', 'POST', '/requirements', { categoryId: cat('decor'), title: 'Wedding stage decor', details: 'Floral mandap and stage for 300 guests.', eventDate: inDays(35), pinCode: '560001', city: 'Bengaluru', guestCount: 300, budgetMin: 60000, budgetMax: 120000, biddingEndsAt: inDays(7) })).id as string;
  const pb = (await as('petals', 'PUT', `/requirements/${rr}/bid`, { amount: 90000, note: 'Full floral mandap, stage backdrop and entrance arch.' })).bid.id as string;
  const pw = await as('rohit', 'POST', `/requirements/${rr}/accept`, { bidId: pb });
  await pay('rohit', pw.bookingId);
  await as('rohit', 'POST', `/bookings/${pw.bookingId}/dispute`, { reason: 'The vendor asked to change the date at the last minute and the agreed design was cut down. I would like the platform to review before anything is released.' });
  await as('rohit', 'POST', '/reports', { targetType: 'VENDOR', target: SLUG.nightowl, reason: 'SPAM', details: 'Sent me the same message several times.' });
  await as('rohit', 'POST', '/requirements', { categoryId: cat('photography'), title: 'Photographer for pre-wedding shoot', details: 'Half-day outdoor shoot near Pune, around five hours.', eventDate: inDays(50), pinCode: '411014', city: 'Pune', guestCount: 4, budgetMin: 15000, budgetMax: 35000, biddingEndsAt: inDays(14) });
  await as('rohit', 'POST', '/requirements', { categoryId: cat('dj'), title: 'DJ for housewarming party', details: 'Small party for about 80 guests, three hours.', eventDate: inDays(18), pinCode: '411045', city: 'Pune', guestCount: 80, budgetMin: 8000, budgetMax: 20000, biddingEndsAt: inDays(4) });

  // ---------------------------------------------------------------- Neha: a brand-new customer
  await as('neha', 'PUT', `/vendors/saved/${SLUG.glow}`);

  console.log(`
Demo marketplace activity added. Marketplace and payments are switched on.

  Customers (password ${PASSWORD})
    asha@customers.dev   itemised quotes to compare (one revised), an unpaid booking, a part-paid booking, an offer to answer, a finished job, unread chats
    rohit@customers.dev  a booking in dispute, open requests with no bids yet
    neha@customers.dev   brand new, nothing posted yet
  Vendors
    lens@vendors.dev     busiest: reviews, payouts, a lead with a bid and one without
    groove@vendors.dev   competing bid on Asha's DJ request, a pending offer, reviews
    spice@vendors.dev    an upcoming job with its advance paid and two payments to come, no payout details yet
    beats@vendors.dev    verification sent back with a note (cannot send quotations until fixed)
    pending@vendors.dev  waiting for approval, and a verification waiting for review (sign in as the admin)
  Admin
    superadmin@eventkarwalo.dev  has a dispute, an open report, a vendor to approve and payouts to send
`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
