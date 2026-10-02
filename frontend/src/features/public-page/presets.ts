import type { SectionKey } from '@/features/public-event/public.api';
import type { ThemeConfig } from '@/theme/theme.schema';
import type { PublicConfig } from './public-page.api';

/** Ready-made looks. Only the controlled design tokens: colours, fonts, corners, light/dark. */
export type ThemePreset = Pick<ThemeConfig, 'primary' | 'secondary' | 'accent' | 'fontHeading' | 'fontBody' | 'radius' | 'mode'>;

export const THEME_PRESETS: { key: string; label: string; theme: ThemePreset }[] = [
  { key: 'ember', label: 'Ember', theme: { primary: '#E4572E', secondary: '#1F2A44', accent: '#F2B84B', fontHeading: 'fraunces', fontBody: 'inter', radius: 'soft', mode: 'light' } },
  { key: 'ocean', label: 'Ocean', theme: { primary: '#0E7490', secondary: '#0B2545', accent: '#5EEAD4', fontHeading: 'sora', fontBody: 'inter', radius: 'soft', mode: 'light' } },
  { key: 'forest', label: 'Forest', theme: { primary: '#2F7D4F', secondary: '#12301F', accent: '#D9C36A', fontHeading: 'fraunces', fontBody: 'dm-sans', radius: 'soft', mode: 'light' } },
  { key: 'royal', label: 'Royal', theme: { primary: '#6D3FD1', secondary: '#241650', accent: '#F5B942', fontHeading: 'plex-serif', fontBody: 'plex-sans', radius: 'soft', mode: 'light' } },
  { key: 'rose', label: 'Rose', theme: { primary: '#D6336C', secondary: '#4A1230', accent: '#FFC9DA', fontHeading: 'fraunces', fontBody: 'dm-sans', radius: 'round', mode: 'light' } },
  { key: 'sunrise', label: 'Sunrise', theme: { primary: '#F08A24', secondary: '#7A1F3D', accent: '#FFD166', fontHeading: 'sora', fontBody: 'dm-sans', radius: 'round', mode: 'light' } },
  { key: 'slate', label: 'Slate', theme: { primary: '#334155', secondary: '#0F172A', accent: '#38BDF8', fontHeading: 'inter', fontBody: 'inter', radius: 'sharp', mode: 'light' } },
  { key: 'sand', label: 'Sand', theme: { primary: '#A0522D', secondary: '#3B2A20', accent: '#E8C07D', fontHeading: 'plex-serif', fontBody: 'plex-sans', radius: 'sharp', mode: 'light' } },
  { key: 'mint', label: 'Mint', theme: { primary: '#0F9D8A', secondary: '#0B3B36', accent: '#B8F2E6', fontHeading: 'sora', fontBody: 'inter', radius: 'round', mode: 'light' } },
  { key: 'berry', label: 'Berry', theme: { primary: '#B5179E', secondary: '#3A0CA3', accent: '#F72585', fontHeading: 'sora', fontBody: 'inter', radius: 'round', mode: 'light' } },
  { key: 'midnight', label: 'Midnight', theme: { primary: '#7C9CFF', secondary: '#0B1020', accent: '#F5C518', fontHeading: 'sora', fontBody: 'inter', radius: 'soft', mode: 'dark' } },
  { key: 'neon', label: 'Neon', theme: { primary: '#22D3A5', secondary: '#0A0F14', accent: '#FF4D8D', fontHeading: 'sora', fontBody: 'dm-sans', radius: 'sharp', mode: 'dark' } },
  { key: 'ember-night', label: 'Ember night', theme: { primary: '#FF7A45', secondary: '#1A1210', accent: '#FFC15E', fontHeading: 'fraunces', fontBody: 'inter', radius: 'soft', mode: 'dark' } },
  { key: 'graphite', label: 'Graphite', theme: { primary: '#94A3B8', secondary: '#111827', accent: '#FBBF24', fontHeading: 'inter', fontBody: 'plex-sans', radius: 'sharp', mode: 'dark' } },
  { key: 'aurora', label: 'Aurora', theme: { primary: '#4ADE80', secondary: '#0B1D2A', accent: '#A78BFA', fontHeading: 'plex-serif', fontBody: 'dm-sans', radius: 'round', mode: 'dark' } },
  { key: 'paper', label: 'Paper', theme: { primary: '#1D4ED8', secondary: '#1E293B', accent: '#F59E0B', fontHeading: 'plex-serif', fontBody: 'plex-sans', radius: 'sharp', mode: 'light' } },
];

const DEFAULT_ORDER: SectionKey[] = ['about', 'announcements', 'schedule', 'subEvents', 'speakers', 'venue', 'registration', 'forms', 'feedback', 'sponsors', 'faqs', 'contact'];
export const SECTION_ORDER = DEFAULT_ORDER;

export interface PageTemplate {
  key: string;
  label: string;
  blurb: string;
  preset: string;
  layout: 'top' | 'sidebar';
  heroStyle: 'banner' | 'centered';
  ctaLabel: string;
  /** Sections to show first, in this order (the rest follow). */
  order: SectionKey[];
  /** Sections this kind of event doesn't usually need. */
  off: SectionKey[];
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  { key: 'conference', label: 'Conference', blurb: 'Programme first: schedule, speakers, then sign-up.', preset: 'ocean', layout: 'sidebar', heroStyle: 'banner', ctaLabel: 'Get your pass', order: ['about', 'schedule', 'speakers', 'subEvents', 'venue', 'registration', 'sponsors', 'faqs', 'announcements', 'forms', 'feedback', 'contact'], off: [] },
  { key: 'hackathon', label: 'Hackathon', blurb: 'Dark and bold. Rules, tracks and a big register button.', preset: 'neon', layout: 'top', heroStyle: 'centered', ctaLabel: 'Join the hackathon', order: ['about', 'subEvents', 'schedule', 'registration', 'forms', 'sponsors', 'faqs', 'announcements', 'venue', 'speakers', 'feedback', 'contact'], off: [] },
  { key: 'fest', label: 'College fest', blurb: 'Colourful, with events front and centre.', preset: 'sunrise', layout: 'top', heroStyle: 'centered', ctaLabel: 'Register now', order: ['about', 'subEvents', 'schedule', 'announcements', 'registration', 'sponsors', 'venue', 'faqs', 'forms', 'feedback', 'speakers', 'contact'], off: [] },
  { key: 'workshop', label: 'Workshop', blurb: 'Calm and focused: what you will learn, then enrol.', preset: 'paper', layout: 'top', heroStyle: 'banner', ctaLabel: 'Reserve a seat', order: ['about', 'schedule', 'speakers', 'registration', 'venue', 'faqs', 'contact', 'announcements', 'subEvents', 'forms', 'feedback', 'sponsors'], off: ['sponsors'] },
  { key: 'community', label: 'Meetup', blurb: 'Simple and friendly, with a side menu.', preset: 'forest', layout: 'sidebar', heroStyle: 'banner', ctaLabel: 'Count me in', order: ['about', 'registration', 'schedule', 'venue', 'announcements', 'faqs', 'contact', 'subEvents', 'speakers', 'forms', 'feedback', 'sponsors'], off: [] },
];

/** Applies a template on top of existing content; never touches FAQs, sponsors, contact or venue text. */
export function applyTemplate(config: PublicConfig, t: PageTemplate): PublicConfig {
  const sections = { ...(config.sections ?? {}) };
  for (const k of DEFAULT_ORDER) sections[k] = !t.off.includes(k);
  return { ...config, layout: t.layout, order: t.order, sections, hero: { ...(config.hero ?? {}), style: t.heroStyle, ctaLabel: t.ctaLabel } };
}
