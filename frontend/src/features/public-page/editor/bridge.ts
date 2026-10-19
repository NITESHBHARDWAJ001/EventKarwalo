import type { PublicEvent } from '@/features/public-event/public.api';

/**
 * How the editor and its live canvas (the real page, running in an iframe at the chosen device width) talk to each other.
 * Both sides accept messages only from their own origin and only from the expected window.
 */
export const BRIDGE = 'ek-page-builder' as const;

export type ToFrame =
  | { source: typeof BRIDGE; type: 'draft'; data: PublicEvent }
  | { source: typeof BRIDGE; type: 'select'; id: string | null; scroll: boolean };

export type ToParent =
  | { source: typeof BRIDGE; type: 'ready' }
  | { source: typeof BRIDGE; type: 'select'; id: string };

export const isBridgeMessage = (v: unknown): v is ToFrame | ToParent =>
  typeof v === 'object' && v !== null && (v as { source?: unknown }).source === BRIDGE;
