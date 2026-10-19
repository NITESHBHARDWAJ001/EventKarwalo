/**
 * DEMO vendors for local development (never part of the production deploy). Idempotent.
 * Logins: <email> / EventKarwalo@123. Pictures come from Cloudinary's public demo cloud.
 *   npm run prisma:seed:vendors
 */
import bcrypt from 'bcryptjs';
import { PrismaClient, type PriceUnit } from '@prisma/client';

const prisma = new PrismaClient();
const img = (p: string) => `https://res.cloudinary.com/demo/image/upload/${p}`;

interface Demo {
  email: string; name: string; businessName: string; slug: string; categories: string[]; tagline: string; about: string; city: string; state: string; pin: string;
  years: number; team: number; languages: string[]; from: number; to: number; unit: PriceUnit; verified: boolean; status: 'ACTIVE' | 'PENDING' | 'SUSPENDED'; statusNote?: string;
  logo?: string; cover?: string; photos: string[]; areas: string[];
  packages: { name: string; price: number; unit: PriceUnit; description: string; includes: string[] }[];
}

const DEMOS: Demo[] = [
  {
    email: 'lens@vendors.dev', name: 'Rhea Kulkarni', businessName: 'Lens & Light Studio', slug: 'lens-light-studio', categories: ['photography', 'videography'],
    tagline: 'Candid photography for weddings, fests and corporate events',
    about: 'We are a team of four shooters who have covered more than 300 events across Maharashtra and Karnataka. We keep it candid, quick and easy, and deliver an edited gallery within two weeks.\n\nWe are happy to work with college fests, conferences and private functions of any size.',
    city: 'Pune', state: 'Maharashtra', pin: '411001', years: 9, team: 4, languages: ['English', 'Hindi', 'Marathi'], from: 25000, to: 90000, unit: 'PER_EVENT', verified: true, status: 'ACTIVE',
    cover: img('samples/landscapes/beach-boat'), logo: img('samples/people/smiling-man'),
    photos: ['sample', 'samples/people/bicycle', 'samples/landscapes/girl-urban-view', 'samples/people/kitchen-bar', 'samples/landscapes/nature-mountains', 'cld-sample-3'].map(img), areas: ['411', '412', '410'],
    packages: [
      { name: 'Half-day event', price: 25000, unit: 'PER_EVENT', description: 'Up to 5 hours of coverage.', includes: ['1 photographer', '200 edited photos', 'Online gallery'] },
      { name: 'Full-day wedding', price: 85000, unit: 'PER_EVENT', description: 'Sunrise to reception.', includes: ['2 photographers', '1 videographer', 'Edited album', '600 edited photos'] },
    ],
  },
  {
    email: 'spice@vendors.dev', name: 'Imran Sheikh', businessName: 'Spice Route Caterers', slug: 'spice-route-caterers', categories: ['catering'],
    tagline: 'North Indian, Mughlai and live counters for 50 to 2,000 guests',
    about: 'Family-run kitchen with 20 years of catering experience. Fully staffed service, crockery and live counters included. We handle weddings, college fests and corporate lunches.',
    city: 'Pune', state: 'Maharashtra', pin: '411014', years: 20, team: 40, languages: ['English', 'Hindi', 'Urdu'], from: 350, to: 1200, unit: 'PER_PLATE', verified: true, status: 'ACTIVE',
    cover: img('samples/food/spices'), photos: ['samples/food/dessert', 'samples/food/fish-vegetables', 'samples/food/pot-mussels', 'samples/food/spices'].map(img), areas: ['411', '410'],
    packages: [
      { name: 'Standard buffet', price: 450, unit: 'PER_PLATE', description: 'Veg buffet, 2 starters and 2 mains.', includes: ['Service staff', 'Crockery', '2 starters', '2 mains', 'Dessert'] },
      { name: 'Premium with live counters', price: 900, unit: 'PER_PLATE', description: 'Non-veg options and three live counters.', includes: ['3 live counters', 'Service staff', 'Welcome drinks'] },
    ],
  },
  {
    email: 'beats@vendors.dev', name: 'Karan Mehta', businessName: 'Beat Box Events', slug: 'beat-box-events', categories: ['dj', 'sound-light'],
    tagline: 'DJ, sound and lights that keep the floor full',
    about: 'Professional DJ sets with line-array sound and intelligent lighting for fests, weddings and club nights.',
    city: 'Mumbai', state: 'Maharashtra', pin: '400001', years: 6, team: 6, languages: ['English', 'Hindi'], from: 15000, to: 60000, unit: 'PER_EVENT', verified: false, status: 'ACTIVE',
    cover: img('samples/landscapes/architecture-signs'), photos: ['samples/people/jazz', 'samples/landscapes/architecture-signs'].map(img), areas: ['400', '401'],
    packages: [{ name: 'DJ + sound (4 hours)', price: 15000, unit: 'PER_EVENT', description: 'Up to 300 guests.', includes: ['DJ', 'Sound system', 'Basic lights'] }],
  },
  {
    email: 'petals@vendors.dev', name: 'Meera Joshi', businessName: 'Petals & Pearls Decor', slug: 'petals-pearls-decor', categories: ['decor'],
    tagline: 'Stage, entrance and floral decor',
    about: 'Themed stage and mandap decor, floral arches, lighting and photo corners.',
    city: 'Bengaluru', state: 'Karnataka', pin: '560001', years: 4, team: 8, languages: ['English', 'Kannada'], from: 30000, to: 250000, unit: 'PER_EVENT', verified: true, status: 'ACTIVE',
    photos: [], areas: ['560', '561'], packages: [],
  },
  {
    email: 'pending@vendors.dev', name: 'New Vendor', businessName: 'Fresh Start Anchors', slug: 'fresh-start-anchors', categories: ['anchor'],
    tagline: 'Bilingual anchors for fests and ceremonies', about: 'Newly joined, waiting for approval.', city: 'Delhi', state: 'Delhi', pin: '110001', years: 2, team: 2, languages: ['English', 'Hindi'],
    from: 8000, to: 20000, unit: 'PER_EVENT', verified: false, status: 'PENDING', photos: [], areas: ['110'], packages: [],
  },
  {
    email: 'groove@vendors.dev', name: 'Aditya Rao', businessName: 'Groove Theory DJs', slug: 'groove-theory-djs', categories: ['dj'],
    tagline: 'Bollywood, EDM and retro sets with a live MC', about: 'Four DJs and an MC covering Pune weddings, sangeets and college fests. We bring our own sound and a basic light rig, and we take requests from the floor.',
    city: 'Pune', state: 'Maharashtra', pin: '411045', years: 8, team: 5, languages: ['English', 'Hindi', 'Marathi'], from: 18000, to: 70000, unit: 'PER_EVENT', verified: true, status: 'ACTIVE',
    cover: img('samples/landscapes/architecture-signs'), logo: img('samples/people/smiling-man'), photos: ['samples/people/jazz', 'samples/landscapes/architecture-signs', 'samples/people/bicycle'].map(img), areas: ['411', '412'],
    packages: [
      { name: 'Sangeet night', price: 28000, unit: 'PER_EVENT', description: 'Five hours with an MC and dance-floor lights.', includes: ['DJ + MC', 'Line-array sound', 'Dance-floor lights', '5 hours'] },
      { name: 'College fest set', price: 18000, unit: 'PER_EVENT', description: 'Up to 3 hours for 500 students.', includes: ['DJ', 'Sound system', '3 hours'] },
    ],
  },
  {
    email: 'nightowl@vendors.dev', name: 'Zoya Khan', businessName: 'Night Owl Sound', slug: 'night-owl-sound', categories: ['dj', 'sound-light'],
    tagline: 'Late-night DJ sets and clean sound', about: 'A small crew that is easy to work with. Good for office parties, birthdays and club-style nights. Fair rates, no hidden charges.',
    city: 'Pune', state: 'Maharashtra', pin: '411001', years: 3, team: 3, languages: ['English', 'Hindi'], from: 12000, to: 40000, unit: 'PER_EVENT', verified: false, status: 'ACTIVE',
    photos: ['samples/people/jazz'].map(img), areas: ['411'],
    packages: [{ name: 'Party starter', price: 12000, unit: 'PER_EVENT', description: 'Up to 100 guests, 3 hours.', includes: ['DJ', 'Speakers', '3 hours'] }],
  },
  {
    email: 'banyan@vendors.dev', name: 'Suresh Patil', businessName: 'The Banyan Courtyard', slug: 'the-banyan-courtyard', categories: ['venue'],
    tagline: 'An open-air courtyard for 100 to 400 guests', about: 'A garden venue in Pune with a covered stage, a green room and parking for 80 cars. Catering can be ours or yours.',
    city: 'Pune', state: 'Maharashtra', pin: '411014', years: 12, team: 15, languages: ['English', 'Hindi', 'Marathi'], from: 40000, to: 150000, unit: 'PER_DAY', verified: true, status: 'ACTIVE',
    cover: img('samples/landscapes/nature-mountains'), photos: ['samples/landscapes/nature-mountains', 'samples/landscapes/girl-urban-view'].map(img), areas: ['411', '410', '412'],
    packages: [{ name: 'Full day, courtyard', price: 60000, unit: 'PER_DAY', description: '8am to midnight, up to 400 guests.', includes: ['Stage', 'Green room', 'Parking', 'Power backup'] }],
  },
  {
    email: 'glow@vendors.dev', name: 'Pooja Nair', businessName: 'Glow Studio', slug: 'glow-studio', categories: ['makeup'],
    tagline: 'Bridal and party makeup, at your venue', about: 'Certified makeup artists and hair stylists who travel to you. Trials are available for bridal bookings.',
    city: 'Mumbai', state: 'Maharashtra', pin: '400050', years: 7, team: 6, languages: ['English', 'Hindi'], from: 6000, to: 45000, unit: 'PER_EVENT', verified: true, status: 'ACTIVE',
    photos: ['samples/people/smiling-man'].map(img), areas: ['400', '401'], packages: [],
  },
  {
    email: 'shamiyana@vendors.dev', name: 'Dilip Shinde', businessName: 'Shamiyana Co', slug: 'shamiyana-co', categories: ['tent'],
    tagline: 'Tents, chairs and tables for any size of event', about: 'Waterproof tents, stage platforms, chairs and tables with delivery and setup.',
    city: 'Pune', state: 'Maharashtra', pin: '411028', years: 15, team: 12, languages: ['Hindi', 'Marathi'], from: 8000, to: 120000, unit: 'PER_EVENT', verified: false, status: 'SUSPENDED',
    statusNote: 'Hidden while we check a complaint about late delivery.', photos: [], areas: ['411'], packages: [],
  },
];

async function main() {
  const passwordHash = await bcrypt.hash('EventKarwalo@123', 12);
  const cats = new Map((await prisma.serviceCategory.findMany()).map((c) => [c.slug, c.id]));
  for (const d of DEMOS) {
    const owner = await prisma.user.upsert({ where: { email: d.email }, update: { name: d.name }, create: { email: d.email, name: d.name, passwordHash } });
    const data = {
      businessName: d.businessName, tagline: d.tagline, about: d.about, city: d.city, state: d.state, basePinCode: d.pin, yearsExperience: d.years, teamSize: d.team,
      languages: d.languages, priceFrom: d.from, priceTo: d.to, priceUnit: d.unit, verified: d.verified, status: d.status, statusNote: d.statusNote ?? null, logoUrl: d.logo ?? null, coverUrl: d.cover ?? null,
    };
    const vendor = await prisma.vendorProfile.upsert({ where: { ownerId: owner.id }, update: data, create: { ...data, ownerId: owner.id, slug: d.slug } });
    await prisma.vendorCategory.deleteMany({ where: { vendorId: vendor.id } });
    await prisma.vendorCategory.createMany({ data: d.categories.map((s) => ({ vendorId: vendor.id, categoryId: cats.get(s)! })) });
    await prisma.vendorServiceArea.deleteMany({ where: { vendorId: vendor.id } });
    await prisma.vendorServiceArea.createMany({ data: d.areas.map((pinCode) => ({ vendorId: vendor.id, pinCode })) });
    await prisma.vendorPortfolioItem.deleteMany({ where: { vendorId: vendor.id } });
    await prisma.vendorPortfolioItem.createMany({ data: d.photos.map((imageUrl, i) => ({ vendorId: vendor.id, imageUrl, sortOrder: i, caption: i === 0 ? 'A recent event' : null })) });
    await prisma.vendorPackage.deleteMany({ where: { vendorId: vendor.id } });
    await prisma.vendorPackage.createMany({ data: d.packages.map((p, i) => ({ ...p, vendorId: vendor.id, sortOrder: i })) });
  }
  console.log(`Seeded ${DEMOS.length} demo vendors (password: EventKarwalo@123). Switch the marketplace on in Marketplace admin to see them.`);
}

main().finally(() => prisma.$disconnect());
