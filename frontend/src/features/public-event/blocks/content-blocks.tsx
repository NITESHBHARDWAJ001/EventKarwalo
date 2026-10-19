import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type { PublicBlock } from '../public.api';
import { embedUrl } from './block-meta';
import { RichText } from './rich-text';

type Img = { url: string; alt?: string; caption?: string };

// ------------------------------------------------------------------ text

export function RichTextBlock({ block }: { block: PublicBlock }) {
  const d = (block.data ?? {}) as { body?: string };
  return (
    <div className={cn(block.variant === 'columns' ? 'gap-10 sm:columns-2 [&>div>*]:break-inside-avoid' : block.style.width === 'wide' ? '' : 'max-w-prose', block.style.align === 'center' && block.variant !== 'columns' && 'mx-auto')}>
      <RichText text={d.body ?? ''} />
    </div>
  );
}

// ------------------------------------------------------------------ photos

export function GalleryBlock({ block }: { block: PublicBlock }) {
  const images = ((block.data ?? {}) as { images?: Img[] }).images ?? [];
  if (block.variant === 'carousel') {
    return (
      <ul className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-3" aria-label="Photos">
        {images.map((im, i) => (
          <li key={i} className="w-[80%] shrink-0 snap-center sm:w-[46%] lg:w-[32%]">
            <figure><img src={im.url} alt={im.alt ?? ''} loading="lazy" className="aspect-[4/3] w-full rounded-2xl object-cover" />{im.caption && <figcaption className="mt-2 text-sm text-muted-foreground">{im.caption}</figcaption>}</figure>
          </li>
        ))}
      </ul>
    );
  }
  if (block.variant === 'single') {
    return (
      <div className="space-y-8">
        {images.map((im, i) => (
          <figure key={i}><img src={im.url} alt={im.alt ?? ''} loading="lazy" className="w-full rounded-2xl object-cover" />{im.caption && <figcaption className="mt-2 text-center text-sm text-muted-foreground">{im.caption}</figcaption>}</figure>
        ))}
      </div>
    );
  }
  return (
    <ul className={cn('grid gap-3 sm:gap-4', images.length === 1 ? 'grid-cols-1' : images.length === 2 ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-3')}>
      {images.map((im, i) => (
        <li key={i}><figure><img src={im.url} alt={im.alt ?? ''} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />{im.caption && <figcaption className="mt-1.5 text-sm text-muted-foreground">{im.caption}</figcaption>}</figure></li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ video

export function VideoBlock({ block, heading }: { block: PublicBlock; heading?: { title?: string | null; intro?: string | null } }) {
  const d = (block.data ?? {}) as { embed?: { provider: 'youtube' | 'vimeo'; id: string } | null; caption?: string | null };
  if (!d.embed) return null;
  const frame = (
    <div className="overflow-hidden rounded-2xl border bg-black shadow-sm">
      <iframe
        src={embedUrl(d.embed)} title={block.title || d.caption || 'Video'} loading="lazy" className="aspect-video w-full"
        // The player may run its own scripts but nothing else: no top navigation, forms, popups or downloads.
        sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="strict-origin-when-cross-origin"
        allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen
      />
    </div>
  );
  if (block.variant === 'card') {
    return (
      <div className="grid items-center gap-8 md:grid-cols-[1.4fr_1fr]">
        {frame}
        <div>{heading?.title && <h3 className="text-2xl font-semibold">{heading.title}</h3>}{(d.caption || heading?.intro) && <p className="mt-2 text-muted-foreground">{d.caption || heading?.intro}</p>}</div>
      </div>
    );
  }
  return <figure>{frame}{d.caption && <figcaption className="mt-3 text-center text-sm text-muted-foreground">{d.caption}</figcaption>}</figure>;
}

// ------------------------------------------------------------------ countdown

function useCountdown(target: Date | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [target]);
  if (!target) return null;
  const ms = Math.max(0, target.getTime() - now);
  return { done: ms === 0, days: Math.floor(ms / 86_400_000), hours: Math.floor(ms / 3_600_000) % 24, minutes: Math.floor(ms / 60_000) % 60, seconds: Math.floor(ms / 1000) % 60 };
}

export function CountdownBlock({ block, eventStartsAt }: { block: PublicBlock; eventStartsAt: string | null }) {
  const d = (block.data ?? {}) as { target?: string; doneText?: string };
  const iso = d.target && d.target !== 'event' ? d.target : eventStartsAt;
  const target = iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso) : null;
  const c = useCountdown(target);
  if (!c) return null;
  const done = d.doneText || 'It has started!';
  const units = [['Days', c.days], ['Hours', c.hours], ['Minutes', c.minutes], ['Seconds', c.seconds]] as const;

  if (c.done) return <p className={cn('text-2xl font-semibold', block.style.align === 'center' && 'text-center')} role="status">{done}</p>;

  if (block.variant === 'compact') {
    return <p role="timer" className={cn('text-lg', block.style.align === 'center' && 'text-center')}>Starts in <strong className="tabular-nums">{c.days}d {c.hours}h {c.minutes}m {c.seconds}s</strong></p>;
  }
  const boxes = (
    <ol className={cn('flex gap-3 sm:gap-4', block.style.align === 'center' && block.variant !== 'banner' && 'justify-center')} role="timer" aria-label="Time until the event starts">
      {units.map(([label, v]) => (
        <li key={label} className="min-w-16 rounded-2xl border bg-card px-3 py-4 text-center shadow-sm sm:min-w-24 sm:px-5 sm:py-6">
          <span className="block font-heading text-3xl leading-none font-semibold tabular-nums sm:text-5xl">{String(v).padStart(2, '0')}</span>
          <span className="mt-2 block text-xs tracking-wide text-muted-foreground uppercase">{label}</span>
        </li>
      ))}
    </ol>
  );
  if (block.variant === 'banner') {
    return <div className="flex flex-wrap items-center justify-between gap-6"><p className="text-xl font-semibold sm:text-2xl">{block.title || 'The countdown is on'}</p>{boxes}</div>;
  }
  return boxes;
}

// ------------------------------------------------------------------ key numbers

export function StatsBlock({ block }: { block: PublicBlock }) {
  const items = ((block.data ?? {}) as { items?: { value: string; label: string }[] }).items ?? [];
  if (block.variant === 'band') {
    return (
      <dl className={cn('grid gap-8 sm:grid-cols-2 lg:grid-cols-4', block.style.align !== 'center' && 'text-left')}>
        {items.map((s, i) => <div key={i} className="flex flex-col-reverse"><dt className="text-sm tracking-wide text-muted-foreground uppercase">{s.label}</dt><dd className="font-heading text-5xl font-semibold text-primary sm:text-6xl">{s.value}</dd></div>)}
      </dl>
    );
  }
  if (block.variant === 'plain') {
    return (
      <dl className={cn('flex flex-wrap gap-y-4 divide-x', block.style.align === 'center' && 'justify-center')}>
        {items.map((s, i) => <div key={i} className="flex flex-col-reverse px-6 first:pl-0"><dt className="text-sm text-muted-foreground">{s.label}</dt><dd className="text-2xl font-semibold">{s.value}</dd></div>)}
      </dl>
    );
  }
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((s, i) => <div key={i} className="flex flex-col-reverse rounded-2xl border bg-card p-6 text-center shadow-sm"><dt className="mt-1 text-sm text-muted-foreground">{s.label}</dt><dd className="font-heading text-4xl font-semibold text-primary">{s.value}</dd></div>)}
    </dl>
  );
}
