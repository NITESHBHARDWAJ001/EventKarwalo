import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ThemeConfig, ThemeOverride } from '@/theme/theme.schema';
import type { PublicEvent, SectionKey } from '@/features/public-event/public.api';
import type { BlockStyle, BlockType } from '@/features/public-event/blocks/block-meta';

/** One block as stored. Event blocks use their own type as id; content blocks carry their own data. */
export interface BlockConfig {
  id: string;
  type: BlockType;
  variant?: string;
  hidden?: boolean;
  eyebrow?: string;
  title?: string;
  intro?: string;
  style?: BlockStyle;
  data?: unknown;
}

export interface PublicConfig {
  /** The page as an ordered list of blocks. Pages saved before blocks existed get theirs from the server. */
  blocks?: BlockConfig[];
  sections?: Partial<Record<SectionKey, boolean>>;
  layout?: 'top' | 'sidebar';
  order?: SectionKey[];
  hero?: { headline?: string; subheadline?: string; ctaLabel?: string; style?: 'banner' | 'centered' | 'split' | 'minimal' };
  venue?: { mapUrl?: string; directions?: string };
  contact?: { email?: string; phone?: string; website?: string; social?: Partial<Record<'instagram' | 'x' | 'linkedin' | 'youtube' | 'facebook', string>> };
  faqs?: { question: string; answer: string }[];
  sponsors?: { name: string; tier?: string; logoUrl?: string; url?: string }[];
  registration?: { formId?: string | null; open?: boolean; closesAt?: string | null; limit?: number | null; note?: string };
  feedback?: { formId?: string | null; note?: string };
}

export interface PageSnapshot {
  slug: string;
  status: 'DRAFT' | 'PUBLISHED' | 'LIVE' | 'COMPLETED' | 'ARCHIVED';
  coverImageUrl: string | null;
  config: PublicConfig;
  /** The blocks in order, including hidden ones. */
  blocks: BlockConfig[];
  themeOverride: ThemeOverride;
  theme: ThemeConfig;
  forms: { id: string; name: string; purpose: string; status: string }[];
}

const base = (o: string, e: string) => `/organizations/${o}/events/${e}`;
export const pageKey = (o: string, e: string) => ['public-page', o, e] as const;

export const usePageSnapshot = (o: string, e: string) =>
  useQuery({ queryKey: pageKey(o, e), queryFn: () => api<PageSnapshot>(`${base(o, e)}/public-page`) });

export const usePreview = (o: string, e: string) =>
  useQuery({ queryKey: ['public-preview', o, e], queryFn: () => api<PublicEvent>(`${base(o, e)}/public-page/preview`), staleTime: 0 });

/** Renders unsaved changes exactly as the public page would show them. Nothing is stored. */
export const previewDraft = (o: string, e: string, draft: { config: PublicConfig; theme: ThemeOverride; coverImageUrl: string | null }) =>
  api<PublicEvent>(`${base(o, e)}/public-page/preview`, { method: 'POST', body: draft });

/** Saves content, branding and cover image; each part only if it changed. */
export function useSavePage(o: string, e: string, slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { config?: PublicConfig; theme?: ThemeOverride | 'reset'; coverImageUrl?: string | null }) => {
      if (input.config) await api(`${base(o, e)}/public-page`, { method: 'PUT', body: input.config });
      if (input.theme === 'reset') await api(`${base(o, e)}/public-page/theme`, { method: 'DELETE' });
      else if (input.theme) await api(`${base(o, e)}/public-page/theme`, { method: 'PUT', body: input.theme });
      if (input.coverImageUrl !== undefined) await api(`${base(o, e)}`, { method: 'PATCH', body: { coverImageUrl: input.coverImageUrl } });
    },
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: pageKey(o, e) }),
      qc.invalidateQueries({ queryKey: ['public-event', slug] }),
      qc.invalidateQueries({ queryKey: ['public-preview', o, e] }),
      qc.invalidateQueries({ queryKey: ['event', o, e] }),
    ]),
  });
}
