import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { PublicBlock } from '../public.api';
import { BLOCK_META, type Tone } from './block-meta';

/**
 * Set by the page editor so a click on a block selects it instead of following links or opening forms.
 * Outside the editor this context is null and the page behaves exactly as a visitor sees it.
 */
export interface EditorBridge { selectedId: string | null; onSelect: (id: string) => void }
export const EditorContext = createContext<EditorBridge | null>(null);

/** Light text on dark backgrounds etc.: cards, borders and muted text inside a coloured block follow its colours. */
const INVERT = (bg: string, fg: string, button: string, buttonFg: string): CSSProperties => ({
  background: bg, color: fg,
  ['--foreground' as string]: fg,
  ['--card-foreground' as string]: fg,
  ['--muted-foreground' as string]: `color-mix(in oklab, ${fg} 78%, transparent)`,
  ['--card' as string]: `color-mix(in oklab, ${bg} 86%, black)`,
  ['--muted' as string]: `color-mix(in oklab, ${fg} 14%, transparent)`,
  ['--border' as string]: `color-mix(in oklab, ${fg} 26%, transparent)`,
  ['--primary' as string]: button,
  ['--primary-foreground' as string]: buttonFg,
});

const TONE_STYLE: Record<Tone, CSSProperties> = {
  default: {},
  muted: { background: 'color-mix(in oklab, var(--ek-surface-muted) 60%, var(--ek-background))' },
  primary: INVERT('var(--ek-primary)', 'var(--ek-primary-fg)', 'var(--ek-primary-fg)', 'var(--ek-primary)'),
  dark: INVERT('var(--ek-secondary)', 'var(--ek-secondary-fg)', 'var(--ek-accent)', '#1c1a17'),
  accent: { background: 'color-mix(in oklab, var(--ek-accent) 28%, var(--ek-background))' },
};

const SPACE = { compact: 'py-10 sm:py-12', normal: 'py-16 sm:py-20', roomy: 'py-24 sm:py-32' } as const;
const WIDTH = { narrow: 'max-w-3xl', normal: 'max-w-5xl', wide: 'max-w-7xl' } as const;

export interface FrameHeading { eyebrow?: string | null; title?: string | null; intro?: string | null }

/** Wraps one block: its anchor, background, spacing, width, alignment and heading. */
export function BlockFrame({ block, tone = 'default', heading, children }: { block: PublicBlock; tone?: Tone; heading: FrameHeading; children: ReactNode }) {
  const editor = useContext(EditorContext);
  const { spacing, width, align } = block.style;
  const selected = editor?.selectedId === block.id;
  const hasHeading = Boolean(heading.eyebrow || heading.title || heading.intro);

  return (
    <section
      id={block.anchor}
      data-block-id={block.id}
      style={TONE_STYLE[tone]}
      className={cn('relative scroll-mt-24', editor && 'cursor-pointer', editor && selected && 'z-10 outline-2 -outline-offset-2 outline-primary')}
      onClickCapture={editor ? (e) => { e.preventDefault(); e.stopPropagation(); editor.onSelect(block.id); } : undefined}
    >
      {editor && selected && <span className="absolute top-2 left-2 z-20 rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground shadow">{BLOCK_META[block.type].label}</span>}
      {editor && !selected && <span className="pointer-events-none absolute inset-0 z-10 opacity-0 outline-2 -outline-offset-2 outline-primary/40 transition-opacity hover:opacity-100" aria-hidden />}
      <div className={cn('mx-auto px-5', WIDTH[width], SPACE[spacing], align === 'center' && 'text-center')}>
        {hasHeading && (
          <header className={cn('mb-8', align === 'center' && 'mx-auto max-w-2xl')}>
            {heading.eyebrow && <p className="font-sans text-xs font-semibold tracking-[0.18em] text-primary uppercase">{heading.eyebrow}</p>}
            {heading.title && <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">{heading.title}</h2>}
            {heading.intro && <p className="mt-3 text-lg text-muted-foreground">{heading.intro}</p>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}
