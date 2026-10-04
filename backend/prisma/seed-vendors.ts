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
  years: number; team: number; languages: string[]; from: number; to: number; unit: PriceUnit; verified: boolean; status: 'ACTIVE' | 'PENDING';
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
];

async function main() {
  const passwordHash = await bcrypt.hash('EventKarwalo@123', 12);
  const cats = new Map((await prisma.serviceCategory.findMany()).map((c) => [c.slug, c.id]));
  for (const d of DEMOS) {
    const owner = await prisma.user.upsert({ where: { email: d.email }, update: { name: d.name }, create: { email: d.email, name: d.name, passwordHash } });
    const data = {
      businessName: d.businessName, tagline: d.tagline, about: d.about, city: d.city, state: d.state, basePinCode: d.pin, yearsExperience: d.years, teamSize: d.team,
      languages: d.languages, priceFrom: d.from, priceTo: d.to, priceUnit: d.unit, verified: d.verified, status: d.status, logoUrl: d.logo ?? null, coverUrl: d.cover ?? null,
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
