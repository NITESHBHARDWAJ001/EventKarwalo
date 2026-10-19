import { newBlockId, type BlockType, type ContentBlockType } from '@/features/public-event/blocks/block-meta';
import type { SectionKey } from '@/features/public-event/public.api';
import type { ThemeOverride } from '@/theme/theme.schema';
import type { BlockConfig, PublicConfig } from '../public-page.api';

/** Everything the editor changes before it is saved. */
export interface Draft { config: PublicConfig; theme: ThemeOverride; cover: string | null }

/** What is selected in the editor: a block, the top of the page, or the page-wide settings. */
export type Selection = { kind: 'block'; id: string } | { kind: 'hero' } | { kind: 'page' };

/** Drops empty strings and objects so only what the organizer filled in is stored. */
export function clean<T>(v: T): T | undefined {
  if (typeof v === 'string') return (v.trim() === '' ? undefined : v.trim()) as T | undefined;
  if (Array.isArray(v)) return v as T;
  if (v && typeof v === 'object') {
    const entries = Object.entries(v).map(([k, x]) => [k, clean(x)] as const).filter(([, x]) => x !== undefined);
    return (entries.length ? Object.fromEntries(entries) : undefined) as T | undefined;
  }
  return v ?? undefined;
}

/** A block with its empty fields removed, ready to store. */
function cleanBlock(b: BlockConfig): BlockConfig {
  const { data, style, ...rest } = b;
  const out: BlockConfig = { ...(clean(rest) as BlockConfig), id: b.id, type: b.type };
  const s = clean(style); if (s) out.style = s;
  if (data !== undefined) {
    // Rows the organizer left half-filled are skipped, like they are for FAQs and sponsors.
    const d = structuredClone(data) as Record<string, unknown>;
    if (b.type === 'stats' && Array.isArray(d.items)) d.items = (d.items as { value?: string; label?: string }[]).filter((i) => i.value?.trim() && i.label?.trim()).map((i) => ({ value: i.value!.trim(), label: i.label!.trim() }));
    if (b.type === 'gallery' && Array.isArray(d.images)) d.images = (d.images as { url?: string; alt?: string; caption?: string }[]).filter((i) => i.url).map((i) => clean(i)!);
    const cd = clean(d); if (cd) out.data = cd;
  }
  return out;
}

/** The payload for both the live preview and Save, so what you see is exactly what is stored. */
export function buildPayload(draft: Draft): PublicConfig {
  const c = draft.config;
  const faqs = (c.faqs ?? []).filter((f) => f.question.trim() && f.answer.trim()).map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }));
  const sponsors = (c.sponsors ?? []).filter((s) => s.name.trim()).map((s) => clean(s)!);
  return clean({
    blocks: (c.blocks ?? []).map(cleanBlock),
    layout: c.layout, hero: c.hero, venue: c.venue, contact: c.contact,
    faqs, sponsors,
    registration: {
      formId: c.registration?.formId || null, open: c.registration?.open ?? true,
      closesAt: c.registration?.closesAt ?? null, limit: c.registration?.limit ?? null, note: c.registration?.note?.trim() || undefined,
    },
    feedback: c.feedback,
  }) as PublicConfig;
}

// ------------------------------------------------------------------ block operations (pure: they return a new list)

export const blocksOf = (d: Draft): BlockConfig[] => d.config.blocks ?? [];

/** A new block with sensible starting values. Content blocks start empty so nothing half-written ever shows. */
export function makeBlock(type: BlockType): BlockConfig {
  const content: ContentBlockType[] = ['richText', 'gallery', 'video', 'countdown', 'stats'];
  return content.includes(type as ContentBlockType) ? { id: newBlockId(type as ContentBlockType), type, ...(type === 'countdown' ? { data: { target: 'event' } } : {}) } : { id: type, type };
}

export function insertBlock(blocks: BlockConfig[], block: BlockConfig, afterId?: string | null): BlockConfig[] {
  const i = afterId ? blocks.findIndex((b) => b.id === afterId) : -1;
  const next = [...blocks];
  next.splice(i >= 0 ? i + 1 : next.length, 0, block);
  return next;
}

export function duplicateBlock(blocks: BlockConfig[], id: string): { blocks: BlockConfig[]; newId: string | null } {
  const src = blocks.find((b) => b.id === id);
  // A section that shows the event's own data can only be on the page once.
  if (!src || !['richText', 'gallery', 'video', 'countdown', 'stats'].includes(src.type)) return { blocks, newId: null };
  const copy: BlockConfig = { ...structuredClone(src), id: newBlockId(src.type as ContentBlockType) };
  return { blocks: insertBlock(blocks, copy, id), newId: copy.id };
}

export const patchBlock = (blocks: BlockConfig[], id: string, patch: Partial<BlockConfig>) => blocks.map((b) => (b.id === id ? { ...b, ...patch } : b));
export const removeBlock = (blocks: BlockConfig[], id: string) => blocks.filter((b) => b.id !== id);

/** Event sections not on the page yet (they can be added back at any time). */
export function missingSections(blocks: BlockConfig[], all: SectionKey[]): SectionKey[] {
  return all.filter((k) => !blocks.some((b) => b.type === k));
}
