import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max);
/** https only — these end up in href/src attributes on a public page. */
const httpsUrl = z.string().trim().max(500).url().refine((u) => u.startsWith('https://'), 'Use a link that starts with https://');
/** Images must come from our own signed Cloudinary uploads. */
const imageUrl = z.string().trim().max(500).url().refine((u) => u.startsWith('https://res.cloudinary.com/'), 'Upload the image instead of linking to it');

export const SECTION_KEYS = ['about', 'announcements', 'schedule', 'subEvents', 'speakers', 'venue', 'registration', 'forms', 'feedback', 'sponsors', 'faqs', 'contact'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const publicConfigSchema = z
  .object({
    sections: z.object(Object.fromEntries(SECTION_KEYS.map((k) => [k, z.boolean()])) as Record<SectionKey, z.ZodBoolean>).partial(),
    hero: z.object({ headline: text(120), subheadline: text(240), ctaLabel: text(30), style: z.enum(['banner', 'centered']) }).partial(),
    /** Where the section links live: a top bar (default) or a side panel. */
    layout: z.enum(['top', 'sidebar']),
    /** Section order. Anything not listed keeps its default place after the listed ones. */
    order: z.array(z.enum(SECTION_KEYS)).max(SECTION_KEYS.length).refine((a) => new Set(a).size === a.length, 'Each section can be listed once'),
    venue: z.object({ mapUrl: httpsUrl, directions: text(1000) }).partial(),
    contact: z
      .object({
        email: z.string().trim().email().max(200),
        phone: text(30),
        website: httpsUrl,
        social: z.object({ instagram: httpsUrl, x: httpsUrl, linkedin: httpsUrl, youtube: httpsUrl, facebook: httpsUrl }).partial(),
      })
      .partial(),
    faqs: z.array(z.object({ question: text(200).min(1), answer: text(1500).min(1) })).max(20),
    sponsors: z.array(z.object({ name: text(80).min(1), tier: text(30).optional(), logoUrl: imageUrl.optional(), url: httpsUrl.optional() })).max(30),
    registration: z
      .object({
        /** Which published form people fill in. Defaults to the first published REGISTRATION form. */
        formId: z.string().max(40).nullable(),
        open: z.boolean(),
        closesAt: z.coerce.date().nullable(),
        limit: z.number().int().min(1).max(1_000_000).nullable(),
        note: text(300),
      })
      .partial(),
    feedback: z
      .object({
        /** Which published form to show. Defaults to the first published FEEDBACK form. */
        formId: z.string().max(40).nullable(),
        note: text(300),
      })
      .partial(),
  })
  .partial();

export type PublicConfig = z.infer<typeof publicConfigSchema>;

export { imageUrl as cloudinaryImageUrl };

/** The listed order first, then any section the list forgot, in the default order. */
export function resolveOrder(order: SectionKey[] | undefined): SectionKey[] {
  const listed = order ?? [];
  return [...listed, ...SECTION_KEYS.filter((k) => !listed.includes(k))];
}

/** Stored JSON is untrusted-ish: a malformed value must never 500 the public page. */
export function readPublicConfig(raw: unknown): PublicConfig {
  const r = publicConfigSchema.safeParse(raw);
  return r.success ? r.data : {};
}

export interface ContentPresence {
  hasSponsors: boolean; hasFaqs: boolean; hasContact: boolean; hasSpeakers: boolean; hasSchedule: boolean;
  hasSubEvents: boolean; hasFeedbackForm: boolean; hasForms: boolean;
}

/** A section shows only when it is enabled (default: on) AND has something to show. */
export function effectiveSections(config: PublicConfig, c: ContentPresence): Record<SectionKey, boolean> {
  const on = (k: SectionKey) => config.sections?.[k] !== false;
  return {
    about: on('about'),
    announcements: on('announcements'),
    schedule: on('schedule') && c.hasSchedule,
    subEvents: on('subEvents') && c.hasSubEvents,
    speakers: on('speakers') && c.hasSpeakers,
    venue: on('venue'),
    registration: on('registration'),
    forms: on('forms') && c.hasForms,
    feedback: on('feedback') && c.hasFeedbackForm,
    sponsors: on('sponsors') && c.hasSponsors,
    faqs: on('faqs') && c.hasFaqs,
    contact: on('contact') && c.hasContact,
  };
}
