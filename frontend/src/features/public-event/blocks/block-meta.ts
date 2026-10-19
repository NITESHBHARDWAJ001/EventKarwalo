import type { SectionKey } from '../public.api';

/**
 * Client copy of the block model (the backend, public-config.ts, is authoritative and validates every save).
 * Names and descriptions are written for organizers, not developers.
 */
export type ContentBlockType = 'richText' | 'gallery' | 'video' | 'countdown' | 'stats';
export type BlockType = SectionKey | ContentBlockType;
export type Tone = 'default' | 'muted' | 'primary' | 'dark' | 'accent';
export type Spacing = 'compact' | 'normal' | 'roomy';
export type Width = 'narrow' | 'normal' | 'wide';
export type Align = 'left' | 'center';
export interface BlockStyle { tone?: Tone; spacing?: Spacing; width?: Width; align?: Align }

export const CONTENT_BLOCK_TYPES: ContentBlockType[] = ['richText', 'gallery', 'video', 'countdown', 'stats'];
export const BLOCK_LIMIT = 40;
export const isEventBlock = (t: BlockType): t is SectionKey => !(CONTENT_BLOCK_TYPES as string[]).includes(t);

export interface VariantMeta { id: string; label: string; hint: string }
export interface BlockMeta {
  label: string;
  /** What it is, for the "add a block" list. */
  description: string;
  kind: 'event' | 'content';
  /** Where the content of an event section comes from. */
  source?: string;
  variants: VariantMeta[];
}

export const BLOCK_META: Record<BlockType, BlockMeta> = {
  about: { label: 'About', description: 'The event description with when and where.', kind: 'event', source: 'The description in your event settings.', variants: [{ id: 'split', label: 'Text and facts', hint: 'Description beside a facts card' }, { id: 'plain', label: 'Plain', hint: 'Centred text, facts underneath' }] },
  announcements: { label: 'Updates', description: 'Announcements you mark as public.', kind: 'event', source: 'Announcements marked public.', variants: [{ id: 'cards', label: 'Cards', hint: 'One card per update' }, { id: 'compact', label: 'Compact list', hint: 'A tight, scannable list' }] },
  schedule: { label: 'Schedule', description: 'Timed sessions, grouped by day.', kind: 'event', source: 'Sub-events with a start and end time.', variants: [{ id: 'list', label: 'Cards', hint: 'A card for each session' }, { id: 'timeline', label: 'Timeline', hint: 'A vertical line with times' }, { id: 'compact', label: 'Compact', hint: 'Dense rows, time first' }] },
  subEvents: { label: "What's on", description: 'Your sub-events and their rounds.', kind: 'event', source: 'Sub-events in the Structure tab.', variants: [{ id: 'cards', label: 'Cards', hint: 'Two columns of cards' }, { id: 'list', label: 'List', hint: 'One row per event' }] },
  speakers: { label: 'Speakers', description: 'People assigned as speakers.', kind: 'event', source: 'People assigned as speakers to sessions.', variants: [{ id: 'cards', label: 'Cards', hint: 'Avatar beside name and sessions' }, { id: 'grid', label: 'Grid', hint: 'Centred avatars in a grid' }, { id: 'list', label: 'List', hint: 'Simple rows' }] },
  venue: { label: 'Venue', description: 'Location, directions and a map link.', kind: 'event', source: 'Location in event settings, plus directions and map link below.', variants: [{ id: 'default', label: 'Standard', hint: 'Address, directions and a map button' }] },
  registration: { label: 'Registration', description: 'The sign-up form.', kind: 'event', source: 'Your published registration form.', variants: [{ id: 'default', label: 'Standard', hint: 'The form with a status lookup' }] },
  forms: { label: 'Forms', description: 'Shareable forms that are open now.', kind: 'event', source: 'Forms with a public link switched on.', variants: [{ id: 'cards', label: 'Cards', hint: 'A card per form' }, { id: 'list', label: 'List', hint: 'One row per form' }] },
  feedback: { label: 'Feedback', description: 'Collect ratings after the event.', kind: 'event', source: 'Your published feedback form.', variants: [{ id: 'default', label: 'Standard', hint: 'The feedback form' }] },
  sponsors: { label: 'Sponsors', description: 'Sponsor logos, optionally by tier.', kind: 'event', source: 'Sponsors you add below.', variants: [{ id: 'tiers', label: 'By tier', hint: 'A heading per tier' }, { id: 'strip', label: 'Logo strip', hint: 'One calm row of logos' }, { id: 'grid', label: 'Grid', hint: 'Equal tiles' }] },
  faqs: { label: 'FAQs', description: 'Common questions and answers.', kind: 'event', source: 'Questions you add below.', variants: [{ id: 'accordion', label: 'Accordion', hint: 'Tap a question to open it' }, { id: 'columns', label: 'Two columns', hint: 'Everything visible at once' }] },
  contact: { label: 'Contact', description: 'Email, phone, website and social links.', kind: 'event', source: 'Contact details you add below.', variants: [{ id: 'default', label: 'Inline', hint: 'Links in a row' }, { id: 'cards', label: 'Cards', hint: 'A tile per way to reach you' }] },
  richText: { label: 'Text', description: 'Your own words: headings, paragraphs, lists and links.', kind: 'content', variants: [{ id: 'single', label: 'One column', hint: 'Comfortable reading width' }, { id: 'columns', label: 'Two columns', hint: 'Text flows into two columns' }] },
  gallery: { label: 'Photos', description: 'A photo or a gallery of photos.', kind: 'content', variants: [{ id: 'grid', label: 'Grid', hint: 'Photos in a tidy grid' }, { id: 'carousel', label: 'Carousel', hint: 'Swipe sideways' }, { id: 'single', label: 'Large', hint: 'Big photos, one per row' }] },
  video: { label: 'Video', description: 'A YouTube or Vimeo video.', kind: 'content', variants: [{ id: 'wide', label: 'Wide', hint: 'Full width video' }, { id: 'card', label: 'With text', hint: 'Video beside the heading and text' }] },
  countdown: { label: 'Countdown', description: 'Days, hours and minutes until the event starts.', kind: 'content', variants: [{ id: 'large', label: 'Large', hint: 'Four big boxes' }, { id: 'compact', label: 'Compact', hint: 'One line' }, { id: 'banner', label: 'Banner', hint: 'A strip with text and the numbers' }] },
  stats: { label: 'Key numbers', description: 'Big numbers: attendees, speakers, days.', kind: 'content', variants: [{ id: 'grid', label: 'Cards', hint: 'A card per number' }, { id: 'band', label: 'Band', hint: 'Large numbers in a row' }, { id: 'plain', label: 'Inline', hint: 'Understated, with dividers' }] },
};

export const TONES: { id: Tone; label: string }[] = [
  { id: 'default', label: 'Plain' }, { id: 'muted', label: 'Soft grey' }, { id: 'primary', label: 'Brand colour' }, { id: 'dark', label: 'Dark' }, { id: 'accent', label: 'Accent tint' },
];
export const SPACINGS: { id: Spacing; label: string }[] = [{ id: 'compact', label: 'Tight' }, { id: 'normal', label: 'Normal' }, { id: 'roomy', label: 'Airy' }];
export const WIDTHS: { id: Width; label: string }[] = [{ id: 'narrow', label: 'Narrow' }, { id: 'normal', label: 'Normal' }, { id: 'wide', label: 'Wide' }];
export const ALIGNS: { id: Align; label: string }[] = [{ id: 'left', label: 'Left' }, { id: 'center', label: 'Centre' }];

/** Headings an event section has had since before blocks existed. Used when the organizer has not written their own. */
export function defaultHeading(type: SectionKey, ctx: { eventName: string; canRegister: boolean }): { eyebrow: string; title: string; nav: string } {
  switch (type) {
    case 'about': return { eyebrow: 'About', title: `What is ${ctx.eventName}?`, nav: 'About' };
    case 'announcements': return { eyebrow: 'Latest', title: 'Updates', nav: 'Updates' };
    case 'schedule': return { eyebrow: 'Programme', title: 'Schedule', nav: 'Schedule' };
    case 'subEvents': return { eyebrow: 'Events', title: "What's on", nav: "What's on" };
    case 'speakers': return { eyebrow: 'Speakers', title: 'Meet the speakers', nav: 'Speakers' };
    case 'venue': return { eyebrow: 'Venue', title: 'How to get here', nav: 'Venue' };
    case 'registration': return { eyebrow: 'Join us', title: ctx.canRegister ? 'Register' : 'Registration', nav: 'Register' };
    case 'forms': return { eyebrow: 'Get involved', title: 'Forms', nav: 'Forms' };
    case 'feedback': return { eyebrow: 'Tell us', title: 'Feedback', nav: 'Feedback' };
    case 'sponsors': return { eyebrow: 'Thank you', title: 'Our sponsors', nav: 'Sponsors' };
    case 'faqs': return { eyebrow: 'Questions', title: 'Frequently asked', nav: 'FAQs' };
    case 'contact': return { eyebrow: 'Get in touch', title: 'Contact', nav: 'Contact' };
  }
}

/** A short unique id for a new content block (2 to 24 lowercase letters, digits or dashes). */
export const newBlockId = (type: ContentBlockType) => `${type.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`;

/** Embed address for the two allowed providers. The backend sends only provider and id, so nothing else can reach an iframe. */
export const embedUrl = (e: { provider: 'youtube' | 'vimeo'; id: string }) =>
  e.provider === 'youtube' ? `https://www.youtube-nocookie.com/embed/${e.id}` : `https://player.vimeo.com/video/${e.id}`;

/** Client copy of the backend's video link check, for instant feedback while typing. */
export function parseVideoUrl(raw: string): { provider: 'youtube' | 'vimeo'; id: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const yt = /^[A-Za-z0-9_-]{11}$/;
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    if (u.pathname === '/watch') { const v = u.searchParams.get('v') ?? ''; return yt.test(v) ? { provider: 'youtube', id: v } : null; }
    const m = /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})$/.exec(u.pathname);
    return m ? { provider: 'youtube', id: m[1]! } : null;
  }
  if (host === 'youtu.be') { const m = /^\/([A-Za-z0-9_-]{11})$/.exec(u.pathname); return m ? { provider: 'youtube', id: m[1]! } : null; }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') { const m = /^\/(?:video\/)?(\d{6,12})$/.exec(u.pathname); return m ? { provider: 'vimeo', id: m[1]! } : null; }
  return null;
}
