import type { SectionKey } from '@/features/public-event/public.api';
import type { ThemeConfig } from '@/theme/theme.schema';
import type { BlockConfig, PublicConfig } from './public-page.api';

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

export const SECTION_ORDER: SectionKey[] = ['about', 'announcements', 'schedule', 'subEvents', 'speakers', 'venue', 'registration', 'forms', 'feedback', 'sponsors', 'faqs', 'contact'];

type Spec = Omit<BlockConfig, 'id' | 'type'> & { type: BlockConfig['type'] };
const ev = (type: SectionKey, rest: Omit<Spec, 'type'> = {}): BlockConfig => ({ id: type, type, ...rest });

export interface PageTemplate {
  key: string;
  label: string;
  blurb: string;
  preset: string;
  layout: 'top' | 'sidebar';
  heroStyle: 'banner' | 'centered' | 'split' | 'minimal';
  ctaLabel: string;
  /** The page, top to bottom. Sections not listed here are kept but hidden, so nothing is lost. */
  blocks: BlockConfig[];
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    key: 'conference', label: 'Conference', blurb: 'Countdown, programme and speakers first, then sign-up.', preset: 'ocean', layout: 'sidebar', heroStyle: 'split', ctaLabel: 'Get your pass',
    blocks: [
      { id: 'countdown-start', type: 'countdown', variant: 'banner', style: { tone: 'dark' }, title: 'The countdown is on', data: { target: 'event' } },
      ev('about', { variant: 'split' }),
      { id: 'numbers-main', type: 'stats', variant: 'band', style: { tone: 'muted' }, title: 'By the numbers' },
      ev('schedule', { variant: 'timeline' }),
      ev('speakers', { variant: 'grid', style: { tone: 'muted' } }),
      ev('subEvents', { variant: 'cards' }),
      ev('venue'),
      ev('registration', { style: { tone: 'primary' } }),
      ev('sponsors', { variant: 'strip' }),
      ev('faqs', { variant: 'columns' }),
      ev('announcements', { variant: 'compact' }),
      ev('contact', { variant: 'cards' }),
    ],
  },
  {
    key: 'hackathon', label: 'Hackathon', blurb: 'Dark and bold. Tracks, rules and a big register button.', preset: 'neon', layout: 'top', heroStyle: 'centered', ctaLabel: 'Join the hackathon',
    blocks: [
      ev('about', { variant: 'plain', style: { align: 'center' } }),
      { id: 'countdown-start', type: 'countdown', variant: 'large', style: { align: 'center', tone: 'dark' }, title: 'Hacking starts in', data: { target: 'event' } },
      ev('subEvents', { variant: 'cards' }),
      ev('schedule', { variant: 'compact' }),
      ev('registration', { style: { tone: 'primary' } }),
      ev('forms', { variant: 'cards' }),
      ev('sponsors', { variant: 'grid' }),
      ev('faqs', { variant: 'accordion' }),
      ev('announcements', { variant: 'compact' }),
      ev('contact'),
    ],
  },
  {
    key: 'fest', label: 'College fest', blurb: 'Colourful, with events and a gallery front and centre.', preset: 'sunrise', layout: 'top', heroStyle: 'centered', ctaLabel: 'Register now',
    blocks: [
      ev('about', { variant: 'plain', style: { align: 'center' } }),
      { id: 'countdown-start', type: 'countdown', variant: 'large', style: { align: 'center', tone: 'accent' }, title: 'Not long now', data: { target: 'event' } },
      ev('subEvents', { variant: 'cards' }),
      { id: 'gallery-last', type: 'gallery', variant: 'carousel', title: 'Last year, in photos' },
      ev('schedule', { variant: 'list' }),
      ev('announcements', { variant: 'cards' }),
      ev('registration', { style: { tone: 'primary' } }),
      ev('sponsors', { variant: 'tiers' }),
      ev('venue'),
      ev('faqs', { variant: 'accordion' }),
      ev('contact', { variant: 'cards' }),
    ],
  },
  {
    key: 'workshop', label: 'Workshop', blurb: 'Calm and focused: what you will learn, then enrol.', preset: 'paper', layout: 'top', heroStyle: 'minimal', ctaLabel: 'Reserve a seat',
    blocks: [
      ev('about', { variant: 'split' }),
      ev('schedule', { variant: 'timeline' }),
      ev('speakers', { variant: 'list' }),
      ev('registration', { style: { tone: 'accent' } }),
      ev('venue'),
      ev('faqs', { variant: 'accordion', style: { width: 'narrow' } }),
      ev('contact'),
    ],
  },
  {
    key: 'community', label: 'Meetup', blurb: 'Simple and friendly, with a side menu.', preset: 'forest', layout: 'sidebar', heroStyle: 'banner', ctaLabel: 'Count me in',
    blocks: [
      ev('about', { variant: 'split' }),
      ev('registration', { style: { tone: 'accent' } }),
      ev('schedule', { variant: 'list' }),
      ev('venue'),
      ev('announcements', { variant: 'compact' }),
      ev('faqs', { variant: 'columns' }),
      ev('contact', { variant: 'cards' }),
    ],
  },
];

const CONTENT = ['richText', 'gallery', 'video', 'countdown', 'stats'];

/**
 * Lays the page out the way the template says. FAQs, sponsors, contact and venue text are untouched, sections the
 * template does not use are kept but hidden, and content blocks the organizer filled in stay at the end of the page.
 */
export function applyTemplate(config: PublicConfig, t: PageTemplate): PublicConfig {
  const current = config.blocks ?? [];
  const used = new Set(t.blocks.map((b) => b.id));
  const hidden = SECTION_ORDER.filter((k) => !t.blocks.some((b) => b.type === k)).map((k): BlockConfig => ({ id: k, type: k, hidden: true }));
  const mine = current.filter((b) => CONTENT.includes(b.type) && !used.has(b.id) && b.data !== undefined && JSON.stringify(b.data) !== '{}');
  return { ...config, layout: t.layout, hero: { ...(config.hero ?? {}), style: t.heroStyle, ctaLabel: t.ctaLabel }, blocks: [...structuredClone(t.blocks), ...mine, ...hidden] };
}
