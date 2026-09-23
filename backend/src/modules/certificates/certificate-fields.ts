import { z } from 'zod';

/** The values a placeholder field is filled with at render time. Kept small and explicit — never arbitrary data. */
export const PLACEHOLDER_KEYS = ['name', 'eventName', 'date', 'orgName'] as const;
export type PlaceholderKey = (typeof PLACEHOLDER_KEYS)[number];

const httpsCloudinary = z.string().trim().url().refine((u) => u.startsWith('https://res.cloudinary.com/'), 'Upload the image instead of linking to it');

const base = {
  id: z.string().min(1).max(40),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  fontSize: z.number().int().min(8).max(200),
  fontFamily: z.enum(['fraunces', 'inter', 'sora', 'plex-serif', 'dm-sans']).default('inter'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a 6-digit hex colour'),
  align: z.enum(['left', 'center', 'right']).default('center'),
  bold: z.boolean().default(false),
};

export const certificateFieldSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('placeholder'), placeholder: z.enum(PLACEHOLDER_KEYS) }),
  z.object({ ...base, kind: z.literal('text'), text: z.string().trim().min(1).max(200) }),
]);
export type CertificateField = z.infer<typeof certificateFieldSchema>;

export const certificateFieldsSchema = z.array(certificateFieldSchema).min(1).max(20);

export const templateInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  backgroundUrl: httpsCloudinary,
  orientation: z.enum(['landscape', 'portrait']).default('landscape'),
  fields: certificateFieldsSchema,
});
export type TemplateInput = z.infer<typeof templateInputSchema>;

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** Fills placeholders for one recipient. Pure and shared conceptually with the frontend renderer (kept in sync by hand — see docs). */
export function resolvePlaceholders(values: { name: string; eventName: string; orgName: string; date?: Date }): Record<PlaceholderKey, string> {
  return { name: values.name, eventName: values.eventName, orgName: values.orgName, date: dateFmt.format(values.date ?? new Date()) };
}
