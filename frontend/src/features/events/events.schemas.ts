import { z } from 'zod';

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined || Number.isNaN(v) ? undefined : v),
  z.coerce.number().int().min(1, 'Must be at least 1').max(1_000_000).optional(),
);

export const eventDetailsSchema = z
  .object({
    name: z.string().trim().min(3, 'Give your event a name (3+ characters)').max(120),
    startsAt: z.string().optional(),
    endsAt: z.string().optional(),
    location: z.string().trim().max(200).optional(),
    expectedParticipants: optionalNumber,
    description: z.string().trim().max(5000).optional(),
  })
  .refine((v) => !v.startsAt || !v.endsAt || new Date(v.endsAt) >= new Date(v.startsAt), {
    message: 'End must be after the start',
    path: ['endsAt'],
  });

export type EventDetailsValues = z.input<typeof eventDetailsSchema>;
export type EventDetailsParsed = z.output<typeof eventDetailsSchema>;
