import type { ThemeConfig, ThemeOverride } from '@/theme/theme.schema';
import type { BlockConfig, PageSnapshot, PublicConfig } from '../../public-page.api';
import type { Draft } from '../model';

/** What every inspector panel needs to read and change the draft. */
export interface InspectorCtx {
  draft: Draft;
  orgId: string;
  orgSlug: string;
  eventId: string;
  eventName: string;
  /** The event's start, for the countdown. */
  eventStartsAt: string | null;
  forms: PageSnapshot['forms'];
  /** The theme the page is using right now (organization default plus this event's changes). */
  theme: ThemeConfig;
  hasSavedTheme: boolean;
  /** Change the page-wide settings (FAQs, sponsors, contact, hero, layout...). `coalesce` merges rapid typing into one undo step. */
  setConfig: (fn: (c: PublicConfig) => PublicConfig, coalesce?: string) => void;
  setBlock: (id: string, patch: Partial<BlockConfig>, coalesce?: string) => void;
  setTheme: (patch: ThemeOverride) => void;
  setCover: (url: string | null) => void;
  resetTheme: () => void;
  replaceConfig: (c: PublicConfig) => void;
}
