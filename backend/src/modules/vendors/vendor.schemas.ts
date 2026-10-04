import { z } from 'zod';
import { CONTACT_MESSAGE, findContactDetails } from './contact-guard';

export const PRICE_UNITS = ['PER_EVENT', 'PER_HOUR', 'PER_DAY', 'PER_PERSON', 'PER_PLATE'] as const;

/** Free text shown on a public profile: no contact details. */
const text = (max: number) => z.string().trim().max(max).refine((v) => !findContactDetails(v), CONTACT_MESSAGE);
const cloudinaryImage = z.string().trim().max(500).url().refine((u) => u.startsWith('https://res.cloudinary.com/'), 'Upload the image instead of linking to it');
const money = z.number().int().min(0).max(100_000_000);
export const pinCode = z.string().regex(/^\d{6}$/, 'Pin codes have 6 digits');
/** 6 digits = one pin code, 3 digits = every pin code starting with those digits. */
export const serviceArea = z.string().regex(/^(\d{3}|\d{6})$/, 'Use a 6-digit pin code, or the first 3 digits to cover a whole area');

const profileFields = {
  businessName: z.string().trim().min(2).max(80).refine((v) => !findContactDetails(v), CONTACT_MESSAGE),
  categoryIds: z.array(z.string().max(40)).min(1, 'Pick at least one service').max(5, 'Pick up to 5 services'),
  tagline: text(120).nullable(),
  about: text(3000).nullable(),
  logoUrl: cloudinaryImage.nullable(),
  coverUrl: cloudinaryImage.nullable(),
  city: text(60).nullable(),
  state: text(60).nullable(),
  basePinCode: pinCode.nullable(),
  yearsExperience: z.number().int().min(0).max(80).nullable(),
  teamSize: z.number().int().min(1).max(10_000).nullable(),
  languages: z.array(z.string().trim().min(2).max(30)).max(10),
  priceFrom: money.nullable(),
  priceTo: money.nullable(),
  priceUnit: z.enum(PRICE_UNITS),
};

export const createVendorSchema = z.object({
  businessName: profileFields.businessName,
  categoryIds: profileFields.categoryIds,
  city: profileFields.city.optional(),
  basePinCode: profileFields.basePinCode.optional(),
});

export const updateVendorSchema = z.object(profileFields).partial().refine(
  (v) => v.priceFrom == null || v.priceTo == null || v.priceTo >= v.priceFrom,
  { message: 'The top of the range must not be below the start', path: ['priceTo'] },
);

export const portfolioSchema = z.object({ imageUrl: cloudinaryImage, caption: text(160).nullable().optional() });
export const portfolioPatchSchema = z.object({ caption: text(160).nullable() });

export const packageSchema = z.object({
  name: z.string().trim().min(2).max(80).refine((v) => !findContactDetails(v), CONTACT_MESSAGE),
  description: text(600).nullable().optional(),
  price: money.refine((n) => n > 0, 'Enter a price'),
  unit: z.enum(PRICE_UNITS).default('PER_EVENT'),
  includes: z.array(text(80).refine((s) => s.length > 0, 'Empty item')).max(12).default([]),
  isActive: z.boolean().default(true),
});
export const packagePatchSchema = packageSchema.partial();

export const areasSchema = z.object({ areas: z.array(serviceArea).max(80) });

export const vendorStatusSchema = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'BLOCKED']).optional(),
  verified: z.boolean().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  icon: z.string().trim().max(30).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});
