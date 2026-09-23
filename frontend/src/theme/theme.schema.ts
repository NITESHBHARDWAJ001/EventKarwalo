import { z } from 'zod';

const httpsUrl = z.string().url().refine((u) => u.startsWith('https://'), 'Must be an https link');
const hex = z.string().regex(/^#([0-9a-fA-F]{6})$/, 'Must be a 6-digit hex colour');

/** Controlled design tokens only. Arbitrary CSS is never stored. */
export const themeConfigSchema = z.object({
  primary: hex,
  secondary: hex,
  accent: hex,
  fontHeading: z.enum(['fraunces', 'inter', 'sora', 'plex-serif']),
  fontBody: z.enum(['inter', 'plex-sans', 'dm-sans']),
  radius: z.enum(['sharp', 'soft', 'round']),
  density: z.enum(['compact', 'comfortable', 'spacious']),
  mode: z.enum(['light', 'dark', 'system']),
  logoUrl: httpsUrl.nullable(),
  faviconUrl: httpsUrl.nullable(),
  coverImageUrl: httpsUrl.nullable(),
});

export type ThemeConfig = z.infer<typeof themeConfigSchema>;

/** Overrides at org/event level are partial; the backend resolves platform → org → event. */
export const themeOverrideSchema = themeConfigSchema.partial();
export type ThemeOverride = z.infer<typeof themeOverrideSchema>;

export const DEFAULT_THEME: ThemeConfig = {
  primary: '#E4572E',
  secondary: '#1F2A44',
  accent: '#F2B84B',
  fontHeading: 'fraunces',
  fontBody: 'inter',
  radius: 'soft',
  density: 'comfortable',
  mode: 'light',
  logoUrl: null,
  faviconUrl: null,
  coverImageUrl: null,
};
