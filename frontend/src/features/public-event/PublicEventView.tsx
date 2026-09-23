import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarDays, ExternalLink, Globe, Mail, MapPin, Phone, Search } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { resolveMode, themeStyle } from '@/theme/theme-engine';
import { formatDateRange, formatDateTime, toLocalInput } from '@/utils/format';
import { RegistrationSection } from './RegistrationSection';
import { FeedbackSection } from './FeedbackSection';
import { EventActions } from './EventActions';
import type { PublicEvent, SectionKey } from './public.api';

const timeFmt = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayKey = (iso: string) => toLocalInput(iso).slice(0, 10);
const dayLabel = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const initials = (name: string) => name.replace(/^(Dr|Prof|Mr|Ms|Mrs)\.?\s+/i, '').split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('');

const NAV: { key: SectionKey; id: string; label: string }[] = [
  { key: 'about', id: 'about', label: 'About' },
  { key: 'announcements', id: 'updates', label: 'Updates' },
  { key: 'schedule', id: 'schedule', label: 'Schedule' },
  { key: 'subEvents', id: 'events', label: "What's on" },
  { key: 'speakers', id: 'speakers', label: 'Speakers' },
  { key: 'venue', id: 'venue', label: 'Venue' },
  { key: 'feedback', id: 'feedback', label: 'Feedback' },
  { key: 'sponsors', id: 'sponsors', label: 'Sponsors' },
  { key: 'faqs', id: 'faqs', label: 'FAQs' },
  { key: 'contact', id: 'contact', label: 'Contact' },
];

function Section({ id, eyebrow, title, children, tone }: { id: string; eyebrow: string; title: string; children: React.ReactNode; tone?: 'muted' }) {
  return (
    <section id={id} className={cn('scroll-mt-24', tone === 'muted' && 'bg-muted/50')}>
      <div className="mx-auto max-w-5xl px-5 py-16 sm:py-20">
        <p className="font-sans text-xs font-semibold tracking-[0.18em] text-primary uppercase">{eyebrow}</p>
        <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">{title}</h2>
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

function ScheduleSection({ items }: { items: PublicEvent['schedule'] }) {
  const days = useMemo(() => [...new Set(items.map((i) => dayKey(i.startsAt)))].sort(), [items]);
  const [day, setDay] = useState(days[0]!);
  const shown = items.filter((i) => dayKey(i.startsAt) === day).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return (
    <>
      {days.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Days">
          {days.map((d) => (
            <button key={d} role="tab" aria-selected={day === d} onClick={() => setDay(d)}
              className={cn('rounded-full border px-4 py-1.5 text-sm transition-colors', day === d ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
              {new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
            </button>
          ))}
        </div>
      )}
      <p className="mb-4 text-sm text-muted-foreground">{dayLabel(day)}</p>
      <ol className="space-y-3">
        {shown.map((s) => (
          <li key={s.id} className="flex gap-4 rounded-xl border bg-card p-4 shadow-sm sm:gap-6">
            <div className="w-20 shrink-0 text-sm tabular-nums sm:w-24"><span className="block font-semibold">{timeFmt(s.startsAt)}</span><span className="text-muted-foreground">{timeFmt(s.endsAt)}</span></div>
            <div className="min-w-0">
              <p className="font-semibold">{s.name}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {s.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{s.location}</span>}
                {s.speakers.length > 0 && <span>{s.location ? ' · ' : ''}{s.speakers.join(', ')}</span>}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

// lucide no longer ships brand icons; short text marks keep this dependency-free and still get an accessible name.
const SOCIAL = { instagram: { mark: 'IG', name: 'Instagram' }, x: { mark: 'X', name: 'X' }, linkedin: { mark: 'in', name: 'LinkedIn' }, youtube: { mark: 'YT', name: 'YouTube' }, facebook: { mark: 'f', name: 'Facebook' } } as const;
const PRIORITY_BAR = { NORMAL: 'bg-border', IMPORTANT: 'bg-warning', URGENT: 'bg-destructive' } as const;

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

/** The public event microsite. Also used (with `preview`) inside the admin so organizers see exactly what the public sees. */
export function PublicEventView({ data, preview = false }: { data: PublicEvent; preview?: boolean }) {
  const { event, sections, hero, venue, contact, theme } = data;
  const dark = resolveMode(theme.mode) === 'dark';
  const canRegister = data.registration?.available === true;
  const tiers = useMemo(() => {
    const order: string[] = [];
    for (const s of data.sponsors) { const t = s.tier || 'Sponsors'; if (!order.includes(t)) order.push(t); }
    return order.map((t) => ({ tier: t, items: data.sponsors.filter((s) => (s.tier || 'Sponsors') === t) }));
  }, [data.sponsors]);
  const dates = formatDateRange(event.startsAt, event.endsAt);
  const headline = hero.headline || event.name;
  const links = NAV.filter((n) => sections[n.key]);

  // A public page is titled after the event (tab title, bookmarks, history). Previews inside the admin keep the app title.
  useEffect(() => {
    if (preview) return;
    const prev = document.title;
    document.title = `${event.name} · ${event.organizer.name}`;
    return () => { document.title = prev; };
  }, [preview, event.name, event.organizer.name]);

  return (
    <div style={themeStyle(theme)} className={cn('min-h-screen bg-background text-foreground', dark && 'dark')}>
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-5 py-3">
          <a href="#top" className="flex min-w-0 items-center gap-2.5">
            {event.organizer.logoUrl ? <img src={event.organizer.logoUrl} alt="" className="size-8 rounded-md object-cover" /> : theme.logoUrl ? <img src={theme.logoUrl} alt="" className="size-8 rounded-md object-cover" /> : <BrandMark className="size-8" />}
            <span className="truncate font-heading font-semibold">{event.name}</span>
          </a>
          <nav aria-label="Sections" className="ml-auto hidden items-center gap-1 lg:flex">
            {links.map((n) => <a key={n.id} href={`#${n.id}`} className="rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground">{n.label}</a>)}
          </nav>
          {sections.registration && <Button className="ml-auto lg:ml-2" size="sm" render={<a href="#register" />} nativeButton={false}>{canRegister ? hero.ctaLabel || 'Register' : 'Registration'}</Button>}
        </div>
        <nav aria-label="Sections" className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
          {links.map((n) => <a key={n.id} href={`#${n.id}`} className="shrink-0 rounded-full border px-3 py-1 text-xs text-muted-foreground">{n.label}</a>)}
        </nav>
      </header>

      <main id="top">
        {/* Hero */}
        <div className="relative isolate overflow-hidden text-white" style={{ background: 'linear-gradient(135deg, var(--ek-secondary), color-mix(in oklab, var(--ek-secondary) 40%, var(--ek-primary)))' }}>
          {event.coverImageUrl && (
            <>
              <img src={event.coverImageUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
              <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/50 to-black/30" />
            </>
          )}
          {!event.coverImageUrl && (
            <svg className="absolute -top-24 -right-32 -z-10 w-[36rem] opacity-[0.16]" viewBox="0 0 400 400" fill="none" aria-hidden>
              {[60, 100, 140, 180].map((r) => <circle key={r} cx="200" cy="200" r={r} stroke="var(--ek-accent)" strokeWidth="2" strokeDasharray="4 10" />)}
              <circle cx="200" cy="200" r="22" fill="var(--ek-accent)" />
            </svg>
          )}
          <div className="mx-auto max-w-5xl px-5 py-20 sm:py-28">
            {(event.category || hero.headline) && <p className="font-sans text-xs font-semibold tracking-[0.2em] text-white/75 uppercase">{hero.headline ? event.name : event.category}</p>}
            <h1 className="mt-3 max-w-3xl text-5xl leading-[1.05] font-semibold sm:text-6xl">{headline}</h1>
            {(hero.subheadline || event.description) && <p className="mt-5 max-w-2xl text-lg text-white/80">{hero.subheadline || event.description!.slice(0, 180)}</p>}
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/90">
              {dates && <span className="inline-flex items-center gap-2"><CalendarDays className="size-4" />{dates}</span>}
              {event.location && <span className="inline-flex items-center gap-2"><MapPin className="size-4" />{event.location}</span>}
            </div>
            <div className="mt-9 flex flex-wrap gap-3">
              {sections.registration && (
                <Button size="lg" className="h-12 px-6 text-base" render={<a href="#register" />} nativeButton={false}>
                  {canRegister ? hero.ctaLabel || 'Register now' : 'Registration info'} <ArrowRight />
                </Button>
              )}
              {sections.about && <Button size="lg" variant="outline" className="h-12 border-white/40 bg-white/10 px-6 text-base text-white hover:bg-white/20 hover:text-white" render={<a href="#about" />} nativeButton={false}>Learn more</Button>}
              <EventActions slug={event.slug} name={event.name} startsAt={event.startsAt} endsAt={event.endsAt} location={event.location} description={event.description} preview={preview} />
            </div>
          </div>
        </div>

        {sections.about && (
          <Section id="about" eyebrow="About" title={`What is ${event.name}?`}>
            <div className="grid gap-10 md:grid-cols-[1.5fr_1fr]">
              <p className="text-lg leading-relaxed whitespace-pre-line text-muted-foreground">{event.description || 'More details coming soon.'}</p>
              <dl className="space-y-4 rounded-2xl border bg-card p-6 text-sm shadow-sm">
                {dates && <div><dt className="text-xs font-medium text-muted-foreground">When</dt><dd className="mt-0.5 font-medium">{dates}</dd></div>}
                {event.location && <div><dt className="text-xs font-medium text-muted-foreground">Where</dt><dd className="mt-0.5 font-medium">{event.location}</dd></div>}
                <div><dt className="text-xs font-medium text-muted-foreground">Organized by</dt><dd className="mt-0.5 font-medium">{event.organizer.name}</dd></div>
              </dl>
            </div>
          </Section>
        )}

        {sections.announcements && data.announcements.length > 0 && (
          <Section id="updates" eyebrow="Latest" title="Updates" tone="muted">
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
          </Section>
        )}

        {sections.schedule && <Section id="schedule" eyebrow="Programme" title="Schedule"><ScheduleSection items={data.schedule} /></Section>}

        {sections.subEvents && (
          <Section id="events" eyebrow="Events" title="What's on" tone={sections.schedule ? 'muted' : undefined}>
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
          </Section>
        )}

        {sections.speakers && (
          <Section id="speakers" eyebrow="Speakers" title="Meet the speakers">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.speakers.map((p) => (
                <div key={p.name} className="flex items-start gap-4 rounded-2xl border bg-card p-5 shadow-sm">
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary font-heading text-lg font-semibold" style={{ background: 'var(--ek-secondary)', color: 'var(--ek-secondary-fg)' }}>{initials(p.name)}</span>
                  <div><p className="font-semibold">{p.name}</p><p className="mt-0.5 text-sm text-muted-foreground">{p.sessions.map((s) => s.name).join(' · ')}</p></div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {sections.venue && (
          <Section id="venue" eyebrow="Venue" title="How to get here" tone="muted">
            <div className="grid gap-8 md:grid-cols-[1fr_auto] md:items-start">
              <div>
                {event.location && <p className="flex items-start gap-2 text-lg font-medium"><MapPin className="mt-1 size-5 shrink-0 text-primary" />{event.location}</p>}
                {venue.directions && <p className="mt-3 max-w-2xl whitespace-pre-line text-muted-foreground">{venue.directions}</p>}
                {!event.location && !venue.directions && <p className="text-muted-foreground">Venue details coming soon.</p>}
              </div>
              {venue.mapUrl && <Button variant="outline" render={<a href={venue.mapUrl} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>Open in maps <ExternalLink /></Button>}
            </div>
          </Section>
        )}

        {sections.registration && data.registration && (
          <Section id="register" eyebrow="Join us" title={canRegister ? 'Register' : 'Registration'}>
            <RegistrationSection data={data} preview={preview} />
            <StatusLookup slug={event.slug} preview={preview} />
          </Section>
        )}

        {sections.feedback && data.feedback && (
          <Section id="feedback" eyebrow="Tell us" title="Feedback" tone={sections.registration ? undefined : 'muted'}>
            <FeedbackSection data={data} preview={preview} />
          </Section>
        )}

        {sections.sponsors && (
          <Section id="sponsors" eyebrow="Thank you" title="Our sponsors" tone="muted">
            <div className="space-y-8">
              {tiers.map(({ tier, items }) => (
                <div key={tier}>
                  <h3 className="font-sans text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">{tier}</h3>
                  <ul className="mt-3 flex flex-wrap gap-3">
                    {items.map((s) => {
                      const body = s.logoUrl ? <img src={s.logoUrl} alt={s.name} className="h-10 w-auto max-w-40 object-contain" /> : <span className="font-heading text-lg font-semibold">{s.name}</span>;
                      return <li key={s.name}>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-h-16 items-center rounded-xl border bg-card px-6 shadow-sm transition-colors hover:border-primary/50">{body}</a> : <div className="flex min-h-16 items-center rounded-xl border bg-card px-6 shadow-sm">{body}</div>}</li>;
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </Section>
        )}

        {sections.faqs && (
          <Section id="faqs" eyebrow="Questions" title="Frequently asked">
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
          </Section>
        )}

        {sections.contact && (
          <Section id="contact" eyebrow="Get in touch" title="Contact" tone="muted">
            <div className="flex flex-wrap gap-x-10 gap-y-4">
              {contact.email && <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 hover:text-primary"><Mail className="size-4" />{contact.email}</a>}
              {contact.phone && <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-2 hover:text-primary"><Phone className="size-4" />{contact.phone}</a>}
              {contact.website && <a href={contact.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-primary"><Globe className="size-4" />{contact.website.replace(/^https:\/\//, '')}</a>}
            </div>
            {contact.social && Object.values(contact.social).some(Boolean) && (
              <ul className="mt-6 flex gap-2">
                {(Object.entries(contact.social) as [keyof typeof SOCIAL, string | undefined][]).filter(([, url]) => url).map(([k, url]) => {
                  const { mark, name } = SOCIAL[k];
                  return <li key={k}><a href={url} target="_blank" rel="noopener noreferrer" aria-label={name} title={name} className="grid size-10 place-items-center rounded-full border bg-card text-xs font-semibold transition-colors hover:border-primary hover:text-primary">{mark}</a></li>;
                })}
              </ul>
            )}
          </Section>
        )}
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} {event.organizer.name}</span>
          <span className="inline-flex items-center gap-2"><BrandMark className="size-5" />Powered by Event Karwalo</span>
        </div>
      </footer>
    </div>
  );
}
