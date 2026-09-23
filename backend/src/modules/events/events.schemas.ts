import { z } from 'zod';
import { EVENT_MODULE_FLAGS } from '../feature-flags/feature-flags.constants';
import { cloudinaryImageUrl } from '../public-events/public-config';

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const optionalDate = z.coerce.date().nullish();

export const subEventKindSchema = z.enum(['SUB_EVENT', 'SESSION', 'ACTIVITY', 'ROUND']);

// Defaults only on the create schema — `.partial()` would otherwise reset `kind` on every PATCH (Zod 4 applies defaults).
const subEventFields = {
  name: z.string().trim().min(2).max(120),
  kind: subEventKindSchema,
  description: optionalText(2000),
  location: optionalText(200),
  startsAt: optionalDate,
  endsAt: optionalDate,
  parentId: z.string().nullish(),
};
export const subEventInputSchema = z.object({ ...subEventFields, kind: subEventKindSchema.default('SUB_EVENT') });
export type SubEventInput = z.infer<typeof subEventInputSchema>;

export const createEventSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    category: optionalText(60),
    description: optionalText(5000),
    location: optionalText(200),
    startsAt: optionalDate,
    endsAt: optionalDate,
    expectedParticipants: z.coerce.number().int().min(1).max(1_000_000).nullish(),
    subEvents: z.array(subEventInputSchema.omit({ parentId: true })).max(40).default([]),
  })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt >= v.startsAt, { message: 'End must be after start', path: ['endsAt'] });
export type CreateEventInput = z.infer<typeof createEventSchema>;

export const updateEventSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    category: optionalText(60),
    description: optionalText(5000),
    location: optionalText(200),
    startsAt: optionalDate,
    endsAt: optionalDate,
    expectedParticipants: z.coerce.number().int().min(1).max(1_000_000).nullish(),
    status: z.enum(['DRAFT', 'PUBLISHED', 'LIVE', 'COMPLETED', 'ARCHIVED']),
    coverImageUrl: cloudinaryImageUrl.nullable(),
  })
  .partial()
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt >= v.startsAt, { message: 'End must be after start', path: ['endsAt'] });
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const updateSubEventSchema = z.object(subEventFields).partial();

export const featuresSchema = z.object({
  flags: z.partialRecord(z.enum(EVENT_MODULE_FLAGS), z.boolean()),
});
