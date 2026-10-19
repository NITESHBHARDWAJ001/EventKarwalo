import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max);
/** https only — these end up in href/src attributes on a public page. */
const httpsUrl = z.string().trim().max(500).url().refine((u) => u.startsWith('https://'), 'Use a link that starts with https://');
/** Images must come from our own signed Cloudinary uploads. */
const imageUrl = z.string().trim().max(500).url().refine((u) => u.startsWith('https://res.cloudinary.com/'), 'Upload the image instead of linking to it');

export const SECTION_KEYS = ['about', 'announcements', 'schedule', 'subEvents', 'speakers', 'venue', 'registration', 'forms', 'feedback', 'sponsors', 'faqs', 'contact'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

// ---------------------------------------------------------------------------------------------------------------
// Blocks: the page as an ordered list. Event blocks show the event's own data (schedule, speakers...), content blocks
// hold what the organizer writes. Everything is a controlled field: no raw HTML, no CSS, https-only links,
// Cloudinary-only images and an allow-listed video host.
// ---------------------------------------------------------------------------------------------------------------

export const CONTENT_BLOCK_TYPES = ['richText', 'gallery', 'video', 'countdown', 'stats'] as const;
export type ContentBlockType = (typeof CONTENT_BLOCK_TYPES)[number];
export const BLOCK_TYPES = [...SECTION_KEYS, ...CONTENT_BLOCK_TYPES] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];
export const isEventBlock = (t: BlockType): t is SectionKey => (SECTION_KEYS as readonly string[]).includes(t);

/** The designs each block type can use. The first one is the default (and what pages without a choice have always shown). */
export const BLOCK_VARIANTS: Record<BlockType, readonly string[]> = {
  about: ['split', 'plain'],
  announcements: ['cards', 'compact'],
  schedule: ['list', 'timeline', 'compact'],
  subEvents: ['cards', 'list'],
  speakers: ['cards', 'grid', 'list'],
  venue: ['default'],
  registration: ['default'],
  forms: ['cards', 'list'],
  feedback: ['default'],
  sponsors: ['tiers', 'strip', 'grid'],
  faqs: ['accordion', 'columns'],
  contact: ['default', 'cards'],
  richText: ['single', 'columns'],
  gallery: ['grid', 'carousel', 'single'],
  video: ['wide', 'card'],
  countdown: ['large', 'compact', 'banner'],
  stats: ['grid', 'band', 'plain'],
};

export const BLOCK_TONES = ['default', 'muted', 'primary', 'dark', 'accent'] as const;
export const BLOCK_LIMIT = 40;

const blockStyleSchema = z.object({
  tone: z.enum(BLOCK_TONES),
  spacing: z.enum(['compact', 'normal', 'roomy']),
  width: z.enum(['narrow', 'normal', 'wide']),
  align: z.enum(['left', 'center']),
}).partial();
export type BlockStyle = z.infer<typeof blockStyleSchema>;

/**
 * Only YouTube and Vimeo, and only the id is kept: the page builds the embed address itself, so a stored link can never
 * point an iframe anywhere else. Look-alike hosts (youtube.com.evil.example) do not match.
 */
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
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = /^\/(?:video\/)?(\d{6,12})$/.exec(u.pathname);
    return m ? { provider: 'vimeo', id: m[1]! } : null;
  }
  return null;
}

const videoUrl = z.string().trim().max(300).refine((v) => parseVideoUrl(v) !== null, 'Use a YouTube or Vimeo link (https://)');

const DATA_SCHEMAS = {
  richText: z.object({ body: text(6000) }).partial(),
  gallery: z.object({ images: z.array(z.object({ url: imageUrl, alt: text(120).optional(), caption: text(160).optional() })).max(12) }).partial(),
  video: z.object({ url: videoUrl, caption: text(200) }).partial(),
  countdown: z.object({ target: z.union([z.literal('event'), z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Not a date')]), doneText: text(80) }).partial(),
  stats: z.object({ items: z.array(z.object({ value: text(16).min(1), label: text(40).min(1) })).max(8) }).partial(),
} as const satisfies Partial<Record<BlockType, z.ZodType>>;

export const blockSchema = z.object({
  /** Stable name for this block. Event blocks use their type as the id. */
  id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{1,23}$/, 'Block ids are 2 to 24 letters, digits or dashes'),
  type: z.enum(BLOCK_TYPES),
  variant: z.string().max(20).optional(),
  hidden: z.boolean().optional(),
  eyebrow: text(40).optional(),
  title: text(120).optional(),
  intro: text(500).optional(),
  style: blockStyleSchema.optional(),
  data: z.unknown().optional(),
}).transform((b, ctx) => {
  if (b.variant !== undefined && !BLOCK_VARIANTS[b.type].includes(b.variant)) {
    ctx.addIssue({ code: 'custom', path: ['variant'], message: `${b.type} has no design called "${b.variant}"` });
    return z.NEVER;
  }
  if (b.type in DATA_SCHEMAS) {
    const r = DATA_SCHEMAS[b.type as keyof typeof DATA_SCHEMAS].safeParse(b.data ?? {});
    if (!r.success) {
      for (const i of r.error.issues) ctx.addIssue({ code: 'custom', path: ['data', ...i.path], message: i.message });
      return z.NEVER;
    }
    return { ...b, data: r.data as unknown };
  }
  // Event blocks keep their data in the event itself; nothing else may ride along.
  return { ...b, data: undefined as unknown };
});
export type Block = z.output<typeof blockSchema>;

export const blocksSchema = z.array(blockSchema).max(BLOCK_LIMIT).superRefine((blocks, ctx) => {
  const ids = new Set<string>(); const types = new Set<string>();
  blocks.forEach((b, i) => {
    if (ids.has(b.id)) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: 'Each block needs its own id' });
    ids.add(b.id);
    if (isEventBlock(b.type)) {
      if (types.has(b.type)) ctx.addIssue({ code: 'custom', path: [i, 'type'], message: `The ${b.type} section can only be on the page once` });
      types.add(b.type);
      if (b.id !== b.type) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: 'A section block uses its own name as its id' });
    }
  });
});

/** The page's blocks in order. Pages saved before blocks existed get theirs from the old section order and switches. */
export function resolveBlocks(config: PublicConfig): Block[] {
  if (config.blocks) return config.blocks;
  return resolveOrder(config.order).map((k): Block => ({ id: k, type: k, data: undefined, ...(config.sections?.[k] === false ? { hidden: true } : {}) }));
}

/** Where a block lives on the page. Event blocks keep the addresses links have always used. */
const EVENT_ANCHOR: Partial<Record<SectionKey, string>> = { announcements: 'updates', subEvents: 'events', registration: 'register' };
export const blockAnchor = (b: Pick<Block, 'id' | 'type'>) => (isEventBlock(b.type) ? EVENT_ANCHOR[b.type] ?? b.type : `b-${b.id}`);

/** A content block shows only once it has something to show. */
export function contentBlockHasData(b: Block, event: { startsAt: Date | null }): boolean {
  const d = (b.data ?? {}) as Record<string, unknown>;
  switch (b.type) {
    case 'richText': return typeof d.body === 'string' && d.body.trim().length > 0;
    case 'gallery': return Array.isArray(d.images) && d.images.length > 0;
    case 'video': return typeof d.url === 'string' && parseVideoUrl(d.url) !== null;
    case 'countdown': return d.target && d.target !== 'event' ? true : event.startsAt !== null;
    case 'stats': return Array.isArray(d.items) && d.items.length > 0;
    default: return true;
  }
}

/** The shape the public page receives for one block: defaults filled in, video reduced to provider and id. */
export function publicBlockView(b: Block) {
  const d = (b.data ?? {}) as Record<string, unknown>;
  let data: unknown = b.data;
  if (b.type === 'video') data = { embed: parseVideoUrl(String(d.url ?? '')), caption: d.caption ?? null };
  return {
    id: b.id, type: b.type, variant: b.variant ?? BLOCK_VARIANTS[b.type][0]!, anchor: blockAnchor(b),
    eyebrow: b.eyebrow ?? null, title: b.title ?? null, intro: b.intro ?? null,
    /** `auto` = the organizer never chose: the page alternates plain and soft backgrounds, as pages always have. */
    style: { tone: b.style?.tone ?? 'auto', spacing: b.style?.spacing ?? 'normal', width: b.style?.width ?? 'normal', align: b.style?.align ?? 'left' },
    data: data ?? null,
  };
}

export const publicConfigSchema = z
  .object({
    sections: z.object(Object.fromEntries(SECTION_KEYS.map((k) => [k, z.boolean()])) as Record<SectionKey, z.ZodBoolean>).partial(),
    hero: z.object({ headline: text(120), subheadline: text(240), ctaLabel: text(30), style: z.enum(['banner', 'centered', 'split', 'minimal']) }).partial(),
    /** The page as an ordered list of blocks. Absent on pages saved before blocks existed: they derive it from `order` and `sections`. */
    blocks: blocksSchema,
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

/** Whether the organizer has this section on the page and visible (before checking it has anything to show). */
export const isSectionOn = (config: PublicConfig, k: SectionKey) => resolveBlocks(config).some((b) => b.type === k && !b.hidden);

/** A section shows only when it is enabled (default: on) AND has something to show. */
export function effectiveSections(config: PublicConfig, c: ContentPresence): Record<SectionKey, boolean> {
  const blocks = resolveBlocks(config);
  const on = (k: SectionKey) => blocks.some((b) => b.type === k && !b.hidden);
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
