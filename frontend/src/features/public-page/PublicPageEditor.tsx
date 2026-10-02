import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ExternalLink, Eye, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ImageField } from '@/components/ImageField';
import { ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useEvent } from '@/features/events/events.api';
import { staffUploader } from '@/features/forms/upload';
import type { SectionKey } from '@/features/public-event/public.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { themeStyle } from '@/theme/theme-engine';
import type { ThemeConfig, ThemeOverride } from '@/theme/theme.schema';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import { usePageSnapshot, useSavePage, type PublicConfig } from './public-page.api';
import { applyTemplate, PAGE_TEMPLATES, SECTION_ORDER, THEME_PRESETS } from './presets';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

const SECTIONS: { key: SectionKey; label: string; hint: string }[] = [
  { key: 'about', label: 'About', hint: 'The event description.' },
  { key: 'announcements', label: 'Updates', hint: 'Announcements you mark as public.' },
  { key: 'schedule', label: 'Schedule', hint: 'Timed sessions, by day.' },
  { key: 'subEvents', label: "What's on", hint: 'Your sub-events and their rounds.' },
  { key: 'speakers', label: 'Speakers', hint: 'People assigned as speakers.' },
  { key: 'venue', label: 'Venue', hint: 'Location, directions and a map link.' },
  { key: 'registration', label: 'Registration', hint: 'The sign-up form.' },
  { key: 'forms', label: 'Forms', hint: 'Forms you share with a link, listed here while they are open.' },
  { key: 'feedback', label: 'Feedback', hint: 'Collect ratings after the event.' },
  { key: 'sponsors', label: 'Sponsors', hint: 'Appears once you add a sponsor.' },
  { key: 'faqs', label: 'FAQs', hint: 'Appears once you add a question.' },
  { key: 'contact', label: 'Contact', hint: 'Appears once you add contact details.' },
];

const FONTS_HEADING = [['fraunces', 'Fraunces (serif)'], ['sora', 'Sora'], ['inter', 'Inter'], ['plex-serif', 'IBM Plex Serif']] as const;
const FONTS_BODY = [['inter', 'Inter'], ['dm-sans', 'DM Sans'], ['plex-sans', 'IBM Plex Sans']] as const;

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-6 shadow-sm">
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-sm">{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${label} colour`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-11 cursor-pointer rounded-md border bg-transparent p-1" />
        <Input aria-label={`${label} hex`} className="font-mono uppercase" value={value} maxLength={7} onChange={(e) => onChange(e.target.value)} />
      </div>
    </Field>
  );
}

/** Drops empty strings/objects so we only store what the organizer actually filled in. */
function clean<T>(v: T): T | undefined {
  if (typeof v === 'string') return (v.trim() === '' ? undefined : v.trim()) as T | undefined;
  if (Array.isArray(v)) return v as T;
  if (v && typeof v === 'object') {
    const entries = Object.entries(v).map(([k, x]) => [k, clean(x)] as const).filter(([, x]) => x !== undefined);
    return (entries.length ? Object.fromEntries(entries) : undefined) as T | undefined;
  }
  return v ?? undefined;
}

export function PublicPageEditor() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.EVENT_UPDATE, eventId);
  const eventQ = useEvent(org.id, eventId);
  const snap = usePageSnapshot(org.id, eventId);
  const save = useSavePage(org.id, eventId, snap.data?.slug ?? '');

  const [config, setConfig] = useState<PublicConfig>({});
  const [override, setOverride] = useState<ThemeOverride>({});
  const [cover, setCover] = useState<string | null>(null);
  const [closesAt, setClosesAt] = useState('');
  const [limit, setLimit] = useState('');
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!snap.data || ready) return;
    setConfig(structuredClone(snap.data.config));
    setOverride(structuredClone(snap.data.themeOverride));
    setCover(snap.data.coverImageUrl);
    setClosesAt(toLocalInput(snap.data.config.registration?.closesAt ?? null));
    setLimit(snap.data.config.registration?.limit ? String(snap.data.config.registration.limit) : '');
    setReady(true);
  }, [snap.data, ready]);

  const effective: ThemeConfig | null = useMemo(() => (snap.data ? { ...snap.data.theme, ...override } as ThemeConfig : null), [snap.data, override]);

  if (!allowed) return <PermissionDenied />;
  if (snap.isPending || eventQ.isPending || !ready || !effective) return <ListSkeleton rows={4} />;
  if (snap.isError) return <ErrorState message={snap.error.message} onRetry={() => void snap.refetch()} />;

  const data = snap.data;
  const event = eventQ.data!.event;
  const base = `/o/${org.slug}/events/${eventId}`;
  const isPublished = ['PUBLISHED', 'LIVE', 'COMPLETED'].includes(data.status);

  const patch = <K extends keyof PublicConfig>(key: K, value: PublicConfig[K]) => { setConfig((c) => ({ ...c, [key]: value })); setDirty(true); setMessage(null); };
  const patchIn = <K extends 'hero' | 'venue' | 'contact' | 'registration' | 'feedback'>(key: K, value: Partial<NonNullable<PublicConfig[K]>>) => patch(key, { ...(config[key] ?? {}), ...value } as PublicConfig[K]);
  const setTheme = (v: ThemeOverride) => { setOverride((o) => ({ ...o, ...v })); setDirty(true); setMessage(null); };
  const order = [...(config.order ?? []), ...SECTION_ORDER.filter((k) => !(config.order ?? []).includes(k))];
  const move = (key: SectionKey, by: -1 | 1) => {
    const i = order.indexOf(key); const j = i + by;
    if (j < 0 || j >= order.length) return;
    const next = [...order]; [next[i], next[j]] = [next[j]!, next[i]!];
    patch('order', next);
  };
  const applyPreset = (t: (typeof THEME_PRESETS)[number]['theme']) => setTheme({ ...t });
  const pickTemplate = (key: string) => {
    const t = PAGE_TEMPLATES.find((x) => x.key === key)!;
    setConfig((c) => applyTemplate(c, t));
    const preset = THEME_PRESETS.find((p) => p.key === t.preset);
    if (preset) setTheme({ ...preset.theme });
    setDirty(true); setMessage(null);
  };
  const faqs = config.faqs ?? [];
  const sponsors = config.sponsors ?? [];

  const onSave = async () => {
    setMessage(null);
    const sections = Object.fromEntries(Object.entries(config.sections ?? {}).filter(([, on]) => on === false));
    const payload = clean({
      sections,
      layout: config.layout,
      order: config.order,
      hero: config.hero, venue: config.venue, contact: config.contact,
      faqs: faqs.filter((f) => f.question.trim() && f.answer.trim()).map((f) => ({ question: f.question.trim(), answer: f.answer.trim() })),
      sponsors: sponsors.filter((s) => s.name.trim()).map((s) => clean(s)!),
      registration: {
        formId: config.registration?.formId || null,
        open: config.registration?.open ?? true,
        closesAt: fromLocalInput(closesAt),
        limit: limit ? Number(limit) : null,
        note: config.registration?.note?.trim() || undefined,
      },
    }) as PublicConfig;
    try {
      await save.mutateAsync({
        config: payload,
        theme: Object.keys(override).length ? override : undefined,
        coverImageUrl: cover !== data.coverImageUrl ? cover : undefined,
      });
      setDirty(false);
      setMessage({ tone: 'ok', text: 'Saved' });
    } catch (e) {
      setMessage({ tone: 'err', text: e instanceof ApiError ? explain(e) : 'Could not save. Please try again.' });
    }
  };

  const resetTheme = async () => {
    await save.mutateAsync({ theme: 'reset' });
    setOverride({});
    setReady(false);
    setMessage({ tone: 'ok', text: 'Branding reset to the default' });
  };

  const registrationForms = data.forms.filter((f) => f.status === 'PUBLISHED' && f.purpose === 'REGISTRATION');
  const feedbackForms = data.forms.filter((f) => f.status === 'PUBLISHED' && f.purpose === 'FEEDBACK');
  const hasLogo = effective.logoUrl;

  return (
    <div className="max-w-3xl space-y-6 pb-28">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5 shadow-sm">
        <div className="min-w-0">
          <p className="text-sm font-medium">{isPublished ? 'Your public page is live' : 'Your public page is not published yet'}</p>
          <p className="mt-0.5 truncate font-mono text-sm text-muted-foreground">/e/{data.slug}</p>
          {!isPublished && <p className="mt-1 text-xs text-muted-foreground">Publish the event from <Link to={`${base}/settings`} className="text-primary hover:underline">Settings</Link> to make it visible. Until then only you can preview it.</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" render={<Link to={`/o/${org.slug}/events/${eventId}/preview`} />} nativeButton={false}><Eye /> Preview</Button>
          {isPublished && <Button variant="outline" render={<a href={`/e/${data.slug}`} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>View live <ExternalLink /></Button>}
        </div>
      </section>

      <Card title="Start from a template" description="Picks a layout, section order, look and button text in one go. Your text, FAQs, sponsors and images stay. Nothing is saved until you press Save.">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PAGE_TEMPLATES.map((t) => {
            const p = THEME_PRESETS.find((x) => x.key === t.preset)!.theme;
            return (
              <li key={t.key}>
                <button type="button" onClick={() => pickTemplate(t.key)} className="flex h-full w-full flex-col gap-2 rounded-xl border bg-background p-4 text-left transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                  <span className="flex gap-1" aria-hidden>{[p.secondary, p.primary, p.accent].map((c) => <span key={c} className="size-4 rounded-full border" style={{ background: c }} />)}</span>
                  <span className="font-medium">{t.label}</span>
                  <span className="text-xs text-muted-foreground">{t.blurb}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Layout" description="How visitors move around the page.">
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Navigation layout">
          {([['top', 'Top bar', 'Section links across the top. Best for short pages.'], ['sidebar', 'Side menu', 'A menu on the left that follows the reader (a slide-down menu on phones). Best for long pages.']] as const).map(([v, l, h]) => (
            <button key={v} type="button" role="radio" aria-checked={(config.layout ?? 'top') === v} onClick={() => patch('layout', v)}
              className={cn('rounded-xl border p-4 text-left transition-colors', (config.layout ?? 'top') === v ? 'border-primary bg-primary/5' : 'hover:border-primary/50')}>
              <span className="block font-medium">{l}</span><span className="mt-1 block text-xs text-muted-foreground">{h}</span>
            </button>
          ))}
        </div>
        <Field label="Headline style"><select className={cn(selectClass, 'max-w-xs')} value={config.hero?.style ?? 'banner'} onChange={(e) => patchIn('hero', { style: e.target.value as 'banner' | 'centered' })}><option value="banner">Left-aligned banner</option><option value="centered">Centred</option></select></Field>
      </Card>

      <Card title="Branding" description="Colours and fonts for this event's page. Everything else inherits from your organization.">
        <div>
          <p className="mb-2 text-sm font-medium">Themes</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {THEME_PRESETS.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={() => applyPreset(p.theme)} title={p.label}
                  className="w-full overflow-hidden rounded-lg border text-left transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                  <span className="flex h-8" aria-hidden><span className="flex-1" style={{ background: p.theme.secondary }} /><span className="flex-1" style={{ background: p.theme.primary }} /><span className="flex-1" style={{ background: p.theme.accent }} /></span>
                  <span className="block px-2 py-1.5 text-xs">{p.label}{p.theme.mode === 'dark' && <span className="text-muted-foreground"> · dark</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <ColorField label="Primary" value={effective.primary} onChange={(primary) => setTheme({ primary })} />
          <ColorField label="Secondary" value={effective.secondary} onChange={(secondary) => setTheme({ secondary })} />
          <ColorField label="Accent" value={effective.accent} onChange={(accent) => setTheme({ accent })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Heading font"><select className={selectClass} value={effective.fontHeading} onChange={(e) => setTheme({ fontHeading: e.target.value as ThemeConfig['fontHeading'] })}>{FONTS_HEADING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Body font"><select className={selectClass} value={effective.fontBody} onChange={(e) => setTheme({ fontBody: e.target.value as ThemeConfig['fontBody'] })}>{FONTS_BODY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Corners"><select className={selectClass} value={effective.radius} onChange={(e) => setTheme({ radius: e.target.value as ThemeConfig['radius'] })}><option value="sharp">Sharp</option><option value="soft">Soft</option><option value="round">Round</option></select></Field>
          <Field label="Appearance"><select className={selectClass} value={effective.mode} onChange={(e) => setTheme({ mode: e.target.value as ThemeConfig['mode'] })}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Match visitor</option></select></Field>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <ImageField label="Cover image" value={cover} onChange={(u) => { setCover(u); setDirty(true); }} upload={staffUploader(org.id, eventId)} />
          <ImageField label="Logo" aspect="square" value={hasLogo} onChange={(u) => setTheme({ logoUrl: u })} upload={staffUploader(org.id, eventId)} />
        </div>
        {/* Live sample, themed exactly like the public page */}
        <div style={themeStyle(effective)} className={cn('rounded-xl border bg-background p-5 text-foreground', effective.mode === 'dark' && 'dark')} aria-label="Branding preview">
          <p className="text-xs text-muted-foreground">Preview</p>
          <p className="mt-1 text-2xl font-semibold">{event.name}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground">Register now</span>
            <span className="rounded-md border px-3 py-1.5 text-sm">Learn more</span>
            <span className="rounded-md px-3 py-1.5 text-sm" style={{ background: 'var(--ek-accent)', color: '#1c1a17' }}>Accent</span>
          </div>
        </div>
        {Object.keys(data.themeOverride).length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => void resetTheme()}><RotateCcw /> Reset to the organization default</Button>}
      </Card>

      <Card title="Headline" description="The big text at the top. Leave blank to use the event name.">
        <Field label="Headline" htmlFor="h-head"><Input id="h-head" value={config.hero?.headline ?? ''} maxLength={120} placeholder={event.name} onChange={(e) => patchIn('hero', { headline: e.target.value })} /></Field>
        <Field label="Subheadline" htmlFor="h-sub"><Input id="h-sub" value={config.hero?.subheadline ?? ''} maxLength={240} onChange={(e) => patchIn('hero', { subheadline: e.target.value })} /></Field>
        <Field label="Button text" htmlFor="h-cta"><Input id="h-cta" className="max-w-xs" value={config.hero?.ctaLabel ?? ''} maxLength={30} placeholder="Register now" onChange={(e) => patchIn('hero', { ctaLabel: e.target.value })} /></Field>
      </Card>

      <Card title="Sections" description="Use the arrows to reorder, and the switches to hide. Sections with nothing to show are hidden automatically.">
        <ul className="divide-y">
          {order.map((k, i) => {
            const s = SECTIONS.find((x) => x.key === k)!;
            return (
              <li key={s.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex shrink-0 flex-col">
                  <button type="button" aria-label={`Move ${s.label} up`} disabled={i === 0} onClick={() => move(s.key, -1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowUp className="size-4" /></button>
                  <button type="button" aria-label={`Move ${s.label} down`} disabled={i === order.length - 1} onClick={() => move(s.key, 1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowDown className="size-4" /></button>
                </div>
                <div className="min-w-0 flex-1"><Label htmlFor={`sec-${s.key}`} className="text-sm font-medium">{s.label}</Label><p className="text-xs text-muted-foreground">{s.hint}</p></div>
                <Switch id={`sec-${s.key}`} checked={config.sections?.[s.key] !== false} onCheckedChange={(on) => patch('sections', { ...(config.sections ?? {}), [s.key]: on })} />
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Registration" description="Who can sign up, and until when.">
        <Field label="Registration form" htmlFor="r-form" hint={registrationForms.length === 0 ? 'Publish a form in the Forms tab first.' : undefined}>
          <select id="r-form" className={selectClass} value={config.registration?.formId ?? ''} onChange={(e) => patchIn('registration', { formId: e.target.value || null })}>
            <option value="">Automatic (first published registration form)</option>
            {registrationForms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
          <div><Label htmlFor="r-open" className="text-sm font-medium">Accepting registrations</Label><p className="text-xs text-muted-foreground">Turn off to close sign-ups immediately.</p></div>
          <Switch id="r-open" checked={config.registration?.open !== false} onCheckedChange={(open) => patchIn('registration', { open })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Closes on" htmlFor="r-close"><Input id="r-close" type="datetime-local" value={closesAt} onChange={(e) => { setClosesAt(e.target.value); setDirty(true); }} /></Field>
          <Field label="Maximum registrations" htmlFor="r-limit" hint="Sign-ups stop when this many are approved or pending."><Input id="r-limit" type="number" min={1} value={limit} placeholder="No limit" onChange={(e) => { setLimit(e.target.value); setDirty(true); }} /></Field>
        </div>
        <Field label="Note shown above the form" htmlFor="r-note"><Input id="r-note" value={config.registration?.note ?? ''} maxLength={300} onChange={(e) => patchIn('registration', { note: e.target.value })} /></Field>
      </Card>

      <Card title="Feedback" description="Collect ratings once the event is underway or over.">
        <Field label="Feedback form" htmlFor="f-form" hint={feedbackForms.length === 0 ? 'Publish a feedback-purpose form in the Forms tab first.' : undefined}>
          <select id="f-form" className={selectClass} value={config.feedback?.formId ?? ''} onChange={(e) => patchIn('feedback', { formId: e.target.value || null })}>
            <option value="">Automatic (first published feedback form)</option>
            {feedbackForms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        <Field label="Note shown above the form" htmlFor="f-note"><Input id="f-note" value={config.feedback?.note ?? ''} maxLength={300} onChange={(e) => patchIn('feedback', { note: e.target.value })} /></Field>
      </Card>

      <Card title="Venue">
        <Field label="Directions" htmlFor="v-dir"><Textarea id="v-dir" rows={3} maxLength={1000} value={config.venue?.directions ?? ''} onChange={(e) => patchIn('venue', { directions: e.target.value })} /></Field>
        <Field label="Map link" htmlFor="v-map" hint="A link starting with https://"><Input id="v-map" type="url" value={config.venue?.mapUrl ?? ''} placeholder="https://maps.google.com/…" onChange={(e) => patchIn('venue', { mapUrl: e.target.value })} /></Field>
      </Card>

      <Card title="Contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" htmlFor="c-mail"><Input id="c-mail" type="email" value={config.contact?.email ?? ''} onChange={(e) => patchIn('contact', { email: e.target.value })} /></Field>
          <Field label="Phone" htmlFor="c-phone"><Input id="c-phone" type="tel" value={config.contact?.phone ?? ''} onChange={(e) => patchIn('contact', { phone: e.target.value })} /></Field>
        </div>
        <Field label="Website" htmlFor="c-web" hint="Links must start with https://"><Input id="c-web" type="url" value={config.contact?.website ?? ''} onChange={(e) => patchIn('contact', { website: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {(['instagram', 'x', 'linkedin', 'youtube', 'facebook'] as const).map((k) => (
            <Field key={k} label={k === 'x' ? 'X' : k[0]!.toUpperCase() + k.slice(1)} htmlFor={`s-${k}`}>
              <Input id={`s-${k}`} type="url" value={config.contact?.social?.[k] ?? ''} placeholder="https://…" onChange={(e) => patchIn('contact', { social: { ...(config.contact?.social ?? {}), [k]: e.target.value } })} />
            </Field>
          ))}
        </div>
      </Card>

      <Card title="FAQs" description="Up to 20 questions. Rows missing a question or an answer are skipped.">
        {faqs.map((f, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex gap-2">
              <Input aria-label={`Question ${i + 1}`} placeholder="Question" value={f.question} onChange={(e) => patch('faqs', faqs.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`} onClick={() => patch('faqs', faqs.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
            <Textarea aria-label={`Answer ${i + 1}`} rows={2} placeholder="Answer" value={f.answer} onChange={(e) => patch('faqs', faqs.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={faqs.length >= 20} onClick={() => patch('faqs', [...faqs, { question: '', answer: '' }])}><Plus /> Add a question</Button>
      </Card>

      <Card title="Sponsors" description="Logos must be uploaded here. Up to 30 sponsors.">
        {sponsors.map((s, i) => (
          <div key={i} className="space-y-3 rounded-lg border p-3">
            <div className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]">
              <Input aria-label={`Sponsor ${i + 1} name`} placeholder="Name" value={s.name} onChange={(e) => patch('sponsors', sponsors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <Input aria-label={`Sponsor ${i + 1} tier`} placeholder="Tier (e.g. Gold)" value={s.tier ?? ''} onChange={(e) => patch('sponsors', sponsors.map((x, j) => (j === i ? { ...x, tier: e.target.value } : x)))} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove sponsor ${i + 1}`} onClick={() => patch('sponsors', sponsors.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
            <Input aria-label={`Sponsor ${i + 1} link`} type="url" placeholder="Link (https://…)" value={s.url ?? ''} onChange={(e) => patch('sponsors', sponsors.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <ImageField label="Logo" aspect="square" value={s.logoUrl} upload={staffUploader(org.id, eventId)} onChange={(u) => patch('sponsors', sponsors.map((x, j) => (j === i ? { ...x, logoUrl: u ?? undefined } : x)))} />
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={sponsors.length >= 30} onClick={() => patch('sponsors', [...sponsors, { name: '' }])}><Plus /> Add a sponsor</Button>
      </Card>

      {/* Sticky save bar */}
      <div className="fixed inset-x-0 bottom-16 z-20 border-t bg-card/95 px-4 py-3 backdrop-blur lg:bottom-0 lg:left-60">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Button onClick={() => void onSave()} disabled={!dirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</Button>
          <span role="status" aria-live="polite" className={cn('text-sm', message?.tone === 'err' ? 'text-destructive' : message ? 'text-success' : 'text-muted-foreground')}>
            {message?.text ?? (dirty ? 'Unsaved changes' : '')}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Turn the API's validation details into something an organizer can act on. */
function explain(e: ApiError): string {
  const d = e.details as Record<string, string[] | string> | undefined;
  const first = d && Object.values(d).flat()[0];
  return typeof first === 'string' ? `${e.message}: ${first}` : e.message;
}
