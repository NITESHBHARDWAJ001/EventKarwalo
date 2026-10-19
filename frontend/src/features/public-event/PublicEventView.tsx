import { useContext, useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, MapPin, Menu, X } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { resolveMode, themeStyle } from '@/theme/theme-engine';
import { formatDateRange } from '@/utils/format';
import { EventActions } from './EventActions';
import { BlockFrame, EditorContext, type FrameHeading } from './blocks/BlockFrame';
import { defaultHeading, isEventBlock, type Tone } from './blocks/block-meta';
import { CountdownBlock, GalleryBlock, RichTextBlock, StatsBlock, VideoBlock } from './blocks/content-blocks';
import { EVENT_BLOCK_VIEWS } from './blocks/event-blocks';
import type { PublicBlock, PublicEvent } from './public.api';

function useActiveSection(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(',');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
      const best = [...seen.entries()].filter(([, r]) => r > 0).sort((a, b) => b[1] - a[1])[0];
      if (best) setActive(best[0]);
    }, { rootMargin: '-20% 0px -55% 0px', threshold: [0, 0.1, 0.5, 1] });
    for (const id of key.split(',')) { const el = id && document.getElementById(id); if (el) io.observe(el); }
    return () => io.disconnect();
  }, [key]);
  return active;
}

type HeroProps = { data: PublicEvent; canRegister: boolean; hasAbout: boolean; preview: boolean };

/** The top of the page. Four designs; all use the same text, cover image and buttons. */
function Hero({ data, canRegister, hasAbout, preview }: HeroProps) {
  const { event, hero, sections } = data;
  const style = hero.style ?? 'banner';
  const centered = style === 'centered';
  const light = style === 'minimal';
  const dates = formatDateRange(event.startsAt, event.endsAt);
  const headline = hero.headline || event.name;

  const text = (
    <div className={cn(centered && 'text-center')}>
      {(event.category || hero.headline) && <p className={cn('font-sans text-xs font-semibold tracking-[0.2em] uppercase', light ? 'text-primary' : 'text-white/75')}>{hero.headline ? event.name : event.category}</p>}
      <h1 className={cn('mt-3 max-w-3xl text-5xl leading-[1.05] font-semibold sm:text-6xl', centered && 'mx-auto', light && 'sm:text-7xl')}>{headline}</h1>
      {light && <span className="mt-5 block h-1.5 w-20 rounded-full bg-primary" aria-hidden />}
      {(hero.subheadline || event.description) && <p className={cn('mt-5 max-w-2xl text-lg', light ? 'text-muted-foreground' : 'text-white/80', centered && 'mx-auto')}>{hero.subheadline || event.description!.slice(0, 180)}</p>}
      <div className={cn('mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm', light ? 'text-foreground/80' : 'text-white/90', centered && 'justify-center')}>
        {dates && <span className="inline-flex items-center gap-2"><CalendarDays className="size-4" />{dates}</span>}
        {event.location && <span className="inline-flex items-center gap-2"><MapPin className="size-4" />{event.location}</span>}
      </div>
      <div className={cn('mt-9 flex flex-wrap gap-3', centered && 'justify-center')}>
        {sections.registration && (
          <Button size="lg" className="h-12 px-6 text-base" render={<a href="#register" />} nativeButton={false}>
            {canRegister ? hero.ctaLabel || 'Register now' : 'Registration info'} <ArrowRight />
          </Button>
        )}
        {hasAbout && <Button size="lg" variant="outline" className={cn('h-12 px-6 text-base', !light && 'border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white')} render={<a href="#about" />} nativeButton={false}>Learn more</Button>}
        <EventActions slug={event.slug} name={event.name} startsAt={event.startsAt} endsAt={event.endsAt} location={event.location} description={event.description} preview={preview} />
      </div>
    </div>
  );

  if (light) return <div className="border-b"><div className="mx-auto max-w-5xl px-5 py-20 sm:py-28">{text}</div></div>;

  const decoration = (
    <svg className="absolute -top-24 -right-32 -z-10 w-[36rem] opacity-[0.16]" viewBox="0 0 400 400" fill="none" aria-hidden>
      {[60, 100, 140, 180].map((r) => <circle key={r} cx="200" cy="200" r={r} stroke="var(--ek-accent)" strokeWidth="2" strokeDasharray="4 10" />)}
      <circle cx="200" cy="200" r="22" fill="var(--ek-accent)" />
    </svg>
  );

  if (style === 'split') {
    return (
      <div className="relative isolate overflow-hidden text-white" style={{ background: 'linear-gradient(135deg, var(--ek-secondary), color-mix(in oklab, var(--ek-secondary) 40%, var(--ek-primary)))' }}>
        {!event.coverImageUrl && decoration}
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 sm:py-24 md:grid-cols-[1.15fr_1fr]">
          {text}
          {event.coverImageUrl && <img src={event.coverImageUrl} alt="" className="aspect-[4/3] w-full rounded-3xl object-cover shadow-2xl ring-1 ring-white/20" />}
        </div>
      </div>
    );
  }

  return (
    <div className="relative isolate overflow-hidden text-white" style={{ background: 'linear-gradient(135deg, var(--ek-secondary), color-mix(in oklab, var(--ek-secondary) 40%, var(--ek-primary)))' }}>
      {event.coverImageUrl ? (
        <>
          <img src={event.coverImageUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/50 to-black/30" />
        </>
      ) : decoration}
      <div className="mx-auto max-w-5xl px-5 py-20 sm:py-28">{text}</div>
    </div>
  );
}

/** One block on the page: its frame (background, spacing, heading) around the right content for its type. */
function BlockView({ block, data, preview, tone, heading }: { block: PublicBlock; data: PublicEvent; preview: boolean; tone: Tone; heading: FrameHeading }) {
  const framed: PublicBlock = { ...block, style: { ...block.style, tone } };
  let body: React.ReactNode = null;
  if (isEventBlock(block.type)) body = EVENT_BLOCK_VIEWS[block.type]?.({ data, block: framed, preview });
  else if (block.type === 'richText') body = <RichTextBlock block={framed} />;
  else if (block.type === 'gallery') body = <GalleryBlock block={framed} />;
  else if (block.type === 'video') body = <VideoBlock block={framed} heading={heading} />;
  else if (block.type === 'countdown') body = <CountdownBlock block={framed} eventStartsAt={data.event.startsAt} />;
  else if (block.type === 'stats') body = <StatsBlock block={framed} />;
  return <BlockFrame block={framed} tone={tone} heading={heading}>{body}</BlockFrame>;
}

/** The public event microsite. Also used (with `preview`) inside the admin so organizers see exactly what the public sees. */
export function PublicEventView({ data, preview = false }: { data: PublicEvent; preview?: boolean }) {
  const { event, hero, theme } = data;
  const editor = useContext(EditorContext);
  const dark = resolveMode(theme.mode) === 'dark';
  const canRegister = data.registration?.available === true;
  const sidebar = data.layout === 'sidebar';
  const [menuOpen, setMenuOpen] = useState(false);
  const blocks = data.blocks;
  const has = (type: string) => blocks.some((b) => b.type === type);

  /** Headings an organizer wrote win; event sections otherwise keep the ones they have always had. */
  const headingFor = (b: PublicBlock): FrameHeading => {
    const own = { eyebrow: b.eyebrow, title: b.title, intro: b.intro };
    if (b.type === 'countdown' && b.variant === 'banner') return { eyebrow: own.eyebrow, intro: own.intro };
    if (b.type === 'video' && b.variant === 'card') return { eyebrow: own.eyebrow };
    if (isEventBlock(b.type)) {
      const d = defaultHeading(b.type, { eventName: event.name, canRegister });
      return { eyebrow: own.eyebrow ?? d.eyebrow, title: own.title ?? d.title, intro: own.intro };
    }
    return own;
  };
  const navLabel = (b: PublicBlock): string | null => (isEventBlock(b.type) ? b.title ?? defaultHeading(b.type, { eventName: event.name, canRegister }).nav : b.title);
  const nav = useMemo(() => blocks.map((b) => ({ id: b.anchor, label: navLabel(b) })).filter((n): n is { id: string; label: string } => !!n.label && n.id !== 'register' && n.id !== 'status'), [blocks, event.name, canRegister]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = useActiveSection(nav.map((n) => n.id));

  // A public page is titled after the event (tab title, bookmarks, history). Previews inside the admin keep the app title.
  useEffect(() => {
    if (preview) return;
    const prev = document.title;
    document.title = `${event.name} · ${event.organizer.name}`;
    return () => { document.title = prev; };
  }, [preview, event.name, event.organizer.name]);

  const logo = event.organizer.logoUrl ? <img src={event.organizer.logoUrl} alt="" className="size-8 rounded-md object-cover" /> : theme.logoUrl ? <img src={theme.logoUrl} alt="" className="size-8 rounded-md object-cover" /> : <BrandMark className="size-8" />;
  const showRegister = has('registration');
  const registerBtn = showRegister && (
    <Button size="sm" render={<a href="#register" onClick={() => setMenuOpen(false)} />} nativeButton={false}>{canRegister ? hero.ctaLabel || 'Register' : 'Registration'}</Button>
  );
  const sideNav = (
    <nav aria-label="Sections" className="flex flex-col gap-0.5">
      {nav.map((n) => (
        <a key={n.id} href={`#${n.id}`} onClick={() => setMenuOpen(false)} aria-current={active === n.id ? 'true' : undefined}
          className={cn('rounded-lg px-3 py-2 text-sm transition-colors', active === n.id ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>{n.label}</a>
      ))}
    </nav>
  );

  const header = sidebar ? (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur lg:hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <a href="#top" className="flex min-w-0 items-center gap-2.5">{logo}<span className="truncate font-heading font-semibold">{event.name}</span></a>
        <span className="ml-auto">{registerBtn}</span>
        <Button variant="outline" size="icon" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>{menuOpen ? <X /> : <Menu />}</Button>
      </div>
      {menuOpen && <div className="max-h-[70vh] overflow-y-auto border-t bg-background p-3">{sideNav}</div>}
    </header>
  ) : (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-4 px-5 py-3">
        <a href="#top" className="flex min-w-0 items-center gap-2.5">{logo}<span className="truncate font-heading font-semibold">{event.name}</span></a>
        <nav aria-label="Sections" className="ml-auto hidden min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:thin] lg:flex">
          {nav.map((n) => <a key={n.id} href={`#${n.id}`} className={cn('rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors', active === n.id ? 'font-medium text-primary' : 'text-muted-foreground hover:text-foreground')}>{n.label}</a>)}
        </nav>
        {showRegister && <span className="ml-auto shrink-0 lg:ml-2">{registerBtn}</span>}
      </div>
      <nav aria-label="Sections" className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
        {nav.map((n) => <a key={n.id} href={`#${n.id}`} className="shrink-0 rounded-full border px-3 py-1 text-xs text-muted-foreground">{n.label}</a>)}
      </nav>
    </header>
  );

  return (
    <div style={themeStyle(theme)} className={cn('min-h-screen bg-background text-foreground', dark && 'dark', sidebar && 'lg:flex')}>
      {sidebar && (
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r bg-card/50 px-4 py-6 lg:flex">
          <a href="#top" className="flex items-center gap-2.5 px-2">{logo}<span className="font-heading text-lg leading-tight font-semibold">{event.name}</span></a>
          {sideNav}
          <div className="mt-auto space-y-3 px-1">{registerBtn && <div className="[&>a]:w-full">{registerBtn}</div>}<p className="px-2 text-xs text-muted-foreground">{event.organizer.name}</p></div>
        </aside>
      )}
      <div className="min-w-0 flex-1">
        {header}
        <main id="top">
          <div
            className={cn('relative', editor && 'cursor-pointer', editor?.selectedId === 'hero' && 'outline-2 -outline-offset-2 outline-primary')}
            onClickCapture={editor ? (e) => { e.preventDefault(); e.stopPropagation(); editor.onSelect('hero'); } : undefined}
          >
            {editor?.selectedId === 'hero' && <span className="absolute top-2 left-2 z-20 rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground shadow">Top of the page</span>}
            <Hero data={data} canRegister={canRegister} hasAbout={has('about')} preview={preview} />
          </div>
          {blocks.map((b, i) => (
            <BlockView
              key={b.id} block={b} data={data} preview={preview} heading={headingFor(b)}
              // Never styled by the organizer: alternate plain and soft backgrounds, as event pages always have.
              tone={b.style.tone === 'auto' ? (i % 2 === 1 ? 'muted' : 'default') : b.style.tone}
            />
          ))}
        </main>

        <footer className="border-t">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-muted-foreground">
            <span>© {new Date().getFullYear()} {event.organizer.name}</span>
            <span className="inline-flex items-center gap-2"><BrandMark className="size-5" />Powered by Event Karwalo</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
