import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ExternalLink, Globe, Mail, MapPin, Phone, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { formatDateRange, formatDateTime, toLocalInput } from '@/utils/format';
import { FeedbackSection } from '../FeedbackSection';
import { RegistrationSection } from '../RegistrationSection';
import type { PublicBlock, PublicEvent } from '../public.api';

const timeFmt = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayKey = (iso: string) => toLocalInput(iso).slice(0, 10);
const dayLabel = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
export const initials = (name: string) => name.replace(/^(Dr|Prof|Mr|Ms|Mrs)\.?\s+/i, '').split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('');

// lucide no longer ships brand icons; short text marks keep this dependency-free and still get an accessible name.
const SOCIAL = { instagram: { mark: 'IG', name: 'Instagram' }, x: { mark: 'X', name: 'X' }, linkedin: { mark: 'in', name: 'LinkedIn' }, youtube: { mark: 'YT', name: 'YouTube' }, facebook: { mark: 'f', name: 'Facebook' } } as const;
const PRIORITY_BAR = { NORMAL: 'bg-border', IMPORTANT: 'bg-warning', URGENT: 'bg-destructive' } as const;

type Ctx = { data: PublicEvent; block: PublicBlock; preview: boolean };

// ------------------------------------------------------------------ about

function About({ data, block }: Ctx) {
  const { event } = data;
  const dates = formatDateRange(event.startsAt, event.endsAt);
  const facts = (
    <dl className={cn('space-y-4 rounded-2xl border bg-card p-6 text-sm shadow-sm', block.variant === 'plain' && 'mx-auto grid max-w-3xl gap-4 space-y-0 text-left sm:grid-cols-3')}>
      {dates && <div><dt className="text-xs font-medium text-muted-foreground">When</dt><dd className="mt-0.5 font-medium">{dates}</dd></div>}
      {event.location && <div><dt className="text-xs font-medium text-muted-foreground">Where</dt><dd className="mt-0.5 font-medium">{event.location}</dd></div>}
      <div><dt className="text-xs font-medium text-muted-foreground">Organized by</dt><dd className="mt-0.5 font-medium">{event.organizer.name}</dd></div>
    </dl>
  );
  const text = <p className={cn('text-lg leading-relaxed whitespace-pre-line text-muted-foreground', block.variant === 'plain' && 'mx-auto mb-8 max-w-3xl')}>{event.description || 'More details coming soon.'}</p>;
  return block.variant === 'plain' ? <div>{text}{facts}</div> : <div className="grid gap-10 md:grid-cols-[1.5fr_1fr]">{text}{facts}</div>;
}

// ------------------------------------------------------------------ updates

function Announcements({ data, block }: Ctx) {
  if (block.variant === 'compact') {
    return (
      <ul className="divide-y rounded-2xl border bg-card shadow-sm">
        {data.announcements.map((a) => (
          <li key={a.id} className="flex items-start gap-3 px-5 py-3.5">
            <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', PRIORITY_BAR[a.priority])} aria-hidden />
            <div className="min-w-0 flex-1"><p className="font-medium">{a.title}</p><p className="text-sm text-muted-foreground">{a.content}</p></div>
            <time className="shrink-0 text-xs text-muted-foreground">{formatDateTime(a.publishedAt)}</time>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="space-y-3">
      {data.announcements.map((a) => (
        <li key={a.id} className="flex overflow-hidden rounded-xl border bg-card shadow-sm">
          <span className={cn('w-1.5 shrink-0', PRIORITY_BAR[a.priority])} aria-hidden />
          <div className="p-5">
            <h3 className="font-sans text-base font-semibold">{a.priority !== 'NORMAL' && <span className={cn('mr-2 text-xs tracking-wide uppercase', a.priority === 'URGENT' ? 'text-destructive' : 'text-warning')}>{a.priority.toLowerCase()}</span>}{a.title}</h3>
            <p className="mt-1.5 text-sm whitespace-pre-line text-muted-foreground">{a.content}</p>
            <p className="mt-2 text-xs text-muted-foreground">{formatDateTime(a.publishedAt)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ schedule

function Schedule({ data, block }: Ctx) {
  const items = data.schedule;
  const days = useMemo(() => [...new Set(items.map((i) => dayKey(i.startsAt)))].sort(), [items]);
  const [day, setDay] = useState(days[0]!);
  const current = days.includes(day) ? day : days[0]!;
  const shown = items.filter((i) => dayKey(i.startsAt) === current).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const meta = (s: (typeof items)[number]) => (
    <>
      {s.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{s.location}</span>}
      {s.speakers.length > 0 && <span>{s.location ? ' · ' : ''}{s.speakers.join(', ')}</span>}
    </>
  );

  return (
    <>
      {days.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Days">
          {days.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={current === d} onClick={() => setDay(d)}
              className={cn('rounded-full border px-4 py-1.5 text-sm transition-colors', current === d ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
              {new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
            </button>
          ))}
        </div>
      )}
      <p className="mb-4 text-sm text-muted-foreground">{dayLabel(current)}</p>

      {block.variant === 'timeline' && (
        <ol className="relative ml-2 space-y-6 border-l-2 border-primary/30 pl-8">
          {shown.map((s) => (
            <li key={s.id} className="relative">
              <span className="absolute top-1.5 -left-[2.55rem] size-4 rounded-full border-4 border-background bg-primary" aria-hidden />
              <p className="text-sm font-semibold text-primary tabular-nums">{timeFmt(s.startsAt)} – {timeFmt(s.endsAt)}</p>
              <p className="mt-0.5 text-lg font-semibold">{s.name}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{meta(s)}</p>
            </li>
          ))}
        </ol>
      )}

      {block.variant === 'compact' && (
        <ol className="divide-y rounded-2xl border bg-card shadow-sm">
          {shown.map((s) => (
            <li key={s.id} className="grid grid-cols-[5.5rem_1fr] items-baseline gap-4 px-5 py-3 sm:grid-cols-[6.5rem_1fr_auto]">
              <span className="text-sm font-semibold tabular-nums">{timeFmt(s.startsAt)}</span>
              <span className="min-w-0 font-medium">{s.name}</span>
              <span className="col-span-2 text-sm text-muted-foreground sm:col-span-1">{meta(s)}</span>
            </li>
          ))}
        </ol>
      )}

      {block.variant === 'list' && (
        <ol className="space-y-3">
          {shown.map((s) => (
            <li key={s.id} className="flex gap-4 rounded-xl border bg-card p-4 shadow-sm sm:gap-6">
              <div className="w-20 shrink-0 text-sm tabular-nums sm:w-24"><span className="block font-semibold">{timeFmt(s.startsAt)}</span><span className="text-muted-foreground">{timeFmt(s.endsAt)}</span></div>
              <div className="min-w-0"><p className="font-semibold">{s.name}</p><p className="mt-0.5 text-sm text-muted-foreground">{meta(s)}</p></div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

// ------------------------------------------------------------------ what's on

function SubEvents({ data, block }: Ctx) {
  if (block.variant === 'list') {
    return (
      <ul className="divide-y rounded-2xl border bg-card shadow-sm">
        {data.structure.map((s) => (
          <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 py-4">
            <div className="min-w-0"><p className="font-semibold">{s.name}</p>{s.description && <p className="mt-0.5 text-sm text-muted-foreground">{s.description}</p>}</div>
            <p className="text-xs text-muted-foreground">{[s.startsAt && formatDateTime(s.startsAt), s.location].filter(Boolean).join(' · ')}</p>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {data.structure.map((s) => (
        <article key={s.id} className="rounded-2xl border bg-card p-6 shadow-sm">
          <h3 className="font-sans text-lg font-semibold">{s.name}</h3>
          {s.description && <p className="mt-1.5 text-sm text-muted-foreground">{s.description}</p>}
          {(s.location || s.startsAt) && <p className="mt-2 text-xs text-muted-foreground">{[s.startsAt && formatDateTime(s.startsAt), s.location].filter(Boolean).join(' · ')}</p>}
          {s.children.length > 0 && <ul className="mt-4 flex flex-wrap gap-1.5">{s.children.map((c) => <li key={c.id} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">{c.name}</li>)}</ul>}
        </article>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ speakers

function Avatar({ name, className }: { name: string; className?: string }) {
  return <span className={cn('grid shrink-0 place-items-center rounded-full font-heading font-semibold', className)} style={{ background: 'var(--ek-secondary)', color: 'var(--ek-secondary-fg)' }}>{initials(name)}</span>;
}

function Speakers({ data, block }: Ctx) {
  if (block.variant === 'grid') {
    return (
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {data.speakers.map((p) => (
          <li key={p.name} className="text-center"><Avatar name={p.name} className="mx-auto size-24 text-3xl" /><p className="mt-3 font-semibold">{p.name}</p><p className="mt-0.5 text-sm text-muted-foreground">{p.sessions.map((s) => s.name).join(' · ')}</p></li>
        ))}
      </ul>
    );
  }
  if (block.variant === 'list') {
    return (
      <ul className="divide-y rounded-2xl border bg-card shadow-sm">
        {data.speakers.map((p) => (
          <li key={p.name} className="flex items-center gap-4 px-5 py-3"><Avatar name={p.name} className="size-10 text-sm" /><div className="min-w-0"><p className="font-semibold">{p.name}</p><p className="truncate text-sm text-muted-foreground">{p.sessions.map((s) => s.name).join(' · ')}</p></div></li>
        ))}
      </ul>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {data.speakers.map((p) => (
        <div key={p.name} className="flex items-start gap-4 rounded-2xl border bg-card p-5 shadow-sm">
          <Avatar name={p.name} className="size-12 text-lg" />
          <div><p className="font-semibold">{p.name}</p><p className="mt-0.5 text-sm text-muted-foreground">{p.sessions.map((s) => s.name).join(' · ')}</p></div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ venue

function Venue({ data }: Ctx) {
  const { event, venue } = data;
  return (
    <div className="grid gap-8 md:grid-cols-[1fr_auto] md:items-start">
      <div>
        {event.location && <p className="flex items-start gap-2 text-lg font-medium"><MapPin className="mt-1 size-5 shrink-0 text-primary" />{event.location}</p>}
        {venue.directions && <p className="mt-3 max-w-2xl whitespace-pre-line text-muted-foreground">{venue.directions}</p>}
        {!event.location && !venue.directions && <p className="text-muted-foreground">Venue details coming soon.</p>}
      </div>
      {venue.mapUrl && <Button variant="outline" render={<a href={venue.mapUrl} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>Open in maps <ExternalLink /></Button>}
    </div>
  );
}

// ------------------------------------------------------------------ registration

function StatusLookup({ slug, preview }: { slug: string; preview: boolean }) {
  const navigate = useNavigate();
  const [ref, setRef] = useState('');
  return (
    <form id="status" className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border bg-card px-5 py-4 shadow-sm" onSubmit={(e) => { e.preventDefault(); if (ref.trim() && !preview) navigate(`/e/${slug}/registration/${ref.trim().toUpperCase()}`); }}>
      <div className="flex-1 basis-56"><p className="text-sm font-medium">Already registered?</p><p className="text-xs text-muted-foreground">Enter your reference code to check your status.</p></div>
      <Input aria-label="Reference code" className="w-44 font-mono uppercase" placeholder="XXXX-XXXX-XXXX" value={ref} maxLength={14} onChange={(e) => setRef(e.target.value)} />
      <Button type="submit" variant="outline" disabled={!ref.trim()}><Search /> Check</Button>
    </form>
  );
}

function Registration({ data, preview }: Ctx) {
  return <><RegistrationSection data={data} preview={preview} /><StatusLookup slug={data.event.slug} preview={preview} /></>;
}

// ------------------------------------------------------------------ forms

function Forms({ data, block, preview }: Ctx) {
  if (block.variant === 'list') {
    return (
      <ul className="divide-y rounded-2xl border bg-card shadow-sm">
        {data.forms.map((f) => (
          <li key={f.code}><a href={preview ? undefined : `/f/${f.code}`} className="group flex items-center justify-between gap-4 px-6 py-4 hover:bg-muted/50"><span><span className="block font-semibold group-hover:text-primary">{f.name}</span>{f.description && <span className="text-sm text-muted-foreground">{f.description}</span>}</span><ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" /></a></li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {data.forms.map((f) => (
        <li key={f.code}>
          <a href={preview ? undefined : `/f/${f.code}`} className="group flex h-full flex-col rounded-2xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md">
            <span className="flex items-center gap-2 font-heading text-xl font-semibold group-hover:text-primary">{f.name}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></span>
            {f.description && <span className="mt-2 text-sm text-muted-foreground">{f.description}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ sponsors

function SponsorLogo({ s, tile = false }: { s: PublicEvent['sponsors'][number]; tile?: boolean }) {
  const body = s.logoUrl ? <img src={s.logoUrl} alt={s.name} className="h-10 w-auto max-w-40 object-contain" /> : <span className="font-heading text-lg font-semibold">{s.name}</span>;
  const cls = cn('flex min-h-16 items-center justify-center rounded-xl border bg-card px-6 shadow-sm', tile && 'h-full');
  return s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className={cn(cls, 'transition-colors hover:border-primary/50')}>{body}</a> : <div className={cls}>{body}</div>;
}

function Sponsors({ data, block }: Ctx) {
  const tiers = useMemo(() => {
    const order: string[] = [];
    for (const s of data.sponsors) { const t = s.tier || 'Sponsors'; if (!order.includes(t)) order.push(t); }
    return order.map((t) => ({ tier: t, items: data.sponsors.filter((s) => (s.tier || 'Sponsors') === t) }));
  }, [data.sponsors]);
  if (block.variant === 'strip') {
    return <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6">{data.sponsors.map((s) => <li key={s.name} className="opacity-90 transition-opacity hover:opacity-100">{s.logoUrl ? (s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer"><img src={s.logoUrl} alt={s.name} className="h-12 w-auto max-w-44 object-contain" /></a> : <img src={s.logoUrl} alt={s.name} className="h-12 w-auto max-w-44 object-contain" />) : <span className="font-heading text-xl font-semibold">{s.name}</span>}</li>)}</ul>;
  }
  if (block.variant === 'grid') {
    return <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{data.sponsors.map((s) => <li key={s.name}><SponsorLogo s={s} tile /></li>)}</ul>;
  }
  return (
    <div className="space-y-8">
      {tiers.map(({ tier, items }) => (
        <div key={tier}>
          <h3 className="font-sans text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">{tier}</h3>
          <ul className="mt-3 flex flex-wrap gap-3">{items.map((s) => <li key={s.name}><SponsorLogo s={s} /></li>)}</ul>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ FAQs

function Faqs({ data, block }: Ctx) {
  if (block.variant === 'columns') {
    return (
      <dl className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        {data.faqs.map((f) => <div key={f.question}><dt className="font-semibold">{f.question}</dt><dd className="mt-1.5 text-muted-foreground">{f.answer}</dd></div>)}
      </dl>
    );
  }
  return (
    <div className="divide-y rounded-2xl border bg-card shadow-sm">
      {data.faqs.map((f) => (
        <details key={f.question} className="group px-6 py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
            {f.question}<span className="text-xl text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>+</span>
          </summary>
          <p className="mt-2 text-muted-foreground">{f.answer}</p>
        </details>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ contact

function Contact({ data, block }: Ctx) {
  const { contact } = data;
  const social = Object.entries(contact.social ?? {}).filter(([, url]) => url) as [keyof typeof SOCIAL, string][];
  const methods = [
    contact.email && { key: 'email', icon: <Mail className="size-5" />, label: 'Email', text: contact.email, href: `mailto:${contact.email}` },
    contact.phone && { key: 'phone', icon: <Phone className="size-5" />, label: 'Phone', text: contact.phone, href: `tel:${contact.phone.replace(/[^\d+]/g, '')}` },
    contact.website && { key: 'web', icon: <Globe className="size-5" />, label: 'Website', text: contact.website.replace(/^https:\/\//, ''), href: contact.website, external: true },
  ].filter(Boolean) as { key: string; icon: React.ReactNode; label: string; text: string; href: string; external?: boolean }[];
  const socials = social.length > 0 && (
    <ul className={cn('flex gap-2', block.variant === 'default' ? 'mt-6' : 'mt-6 sm:col-span-full')}>
      {social.map(([k, url]) => { const { mark, name } = SOCIAL[k]; return <li key={k}><a href={url} target="_blank" rel="noopener noreferrer" aria-label={name} title={name} className="grid size-10 place-items-center rounded-full border bg-card text-xs font-semibold transition-colors hover:border-primary hover:text-primary">{mark}</a></li>; })}
    </ul>
  );
  if (block.variant === 'cards') {
    return (
      <>
        <ul className="grid gap-4 sm:grid-cols-3">
          {methods.map((m) => <li key={m.key}><a href={m.href} {...(m.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-5 shadow-sm transition-colors hover:border-primary/50"><span className="text-primary">{m.icon}</span><span className="text-xs text-muted-foreground">{m.label}</span><span className="font-medium break-words">{m.text}</span></a></li>)}
        </ul>
        {socials}
      </>
    );
  }
  return (
    <>
      <div className="flex flex-wrap gap-x-10 gap-y-4">
        {methods.map((m) => <a key={m.key} href={m.href} {...(m.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 hover:text-primary">{m.icon}{m.text}</a>)}
      </div>
      {socials}
    </>
  );
}

// ------------------------------------------------------------------ feedback

function Feedback({ data, preview }: Ctx) { return <FeedbackSection data={data} preview={preview} />; }

export const EVENT_BLOCK_VIEWS: Record<string, (c: Ctx) => React.ReactNode> = {
  about: (c) => <About {...c} />, announcements: (c) => <Announcements {...c} />, schedule: (c) => <Schedule {...c} />, subEvents: (c) => <SubEvents {...c} />,
  speakers: (c) => <Speakers {...c} />, venue: (c) => <Venue {...c} />, registration: (c) => <Registration {...c} />, forms: (c) => <Forms {...c} />,
  feedback: (c) => <Feedback {...c} />, sponsors: (c) => <Sponsors {...c} />, faqs: (c) => <Faqs {...c} />, contact: (c) => <Contact {...c} />,
};
