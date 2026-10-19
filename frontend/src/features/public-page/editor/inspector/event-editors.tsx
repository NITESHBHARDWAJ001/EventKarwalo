import { Link } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { ImageField } from '@/components/ImageField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { staffUploader } from '@/features/forms/upload';
import type { SectionKey } from '@/features/public-event/public.api';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import { Field, selectClass } from '../ui';
import type { InspectorCtx } from './context';

/** Where each kind of event content is edited, for sections that show the event's own data. */
const SOURCE_LINKS: Partial<Record<SectionKey, { text: string; to: string; label: string }>> = {
  about: { text: 'The text comes from your event description.', to: 'settings', label: 'Edit in Settings' },
  announcements: { text: 'Shows announcements you mark as public.', to: 'announcements', label: 'Open Announcements' },
  schedule: { text: 'Shows sub-events that have a start and end time.', to: 'schedule', label: 'Open Schedule' },
  subEvents: { text: 'Shows your sub-events and their rounds.', to: 'structure', label: 'Open Structure' },
  speakers: { text: 'Shows people assigned as speakers to sessions.', to: 'schedule', label: 'Open Schedule' },
  forms: { text: 'Lists forms that have a public link switched on.', to: 'forms', label: 'Open Forms' },
};

export function SourceNote({ type, ctx }: { type: SectionKey; ctx: InspectorCtx }) {
  const s = SOURCE_LINKS[type];
  if (!s) return null;
  return (
    <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
      {s.text} <Link to={`/o/${ctx.orgSlug}/events/${ctx.eventId}/${s.to}`} target="_blank" className="font-medium text-primary hover:underline">{s.label}</Link>
    </p>
  );
}

export function FaqsEditor({ ctx }: { ctx: InspectorCtx }) {
  const faqs = ctx.draft.config.faqs ?? [];
  const set = (next: typeof faqs, key?: string) => ctx.setConfig((c) => ({ ...c, faqs: next }), key);
  return (
    <div className="space-y-3">
      {faqs.map((f, i) => (
        <div key={i} className="space-y-2 rounded-lg border p-2.5">
          <div className="flex gap-2">
            <Input aria-label={`Question ${i + 1}`} placeholder="Question" maxLength={200} value={f.question} onChange={(e) => set(faqs.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)), `fq-${i}`)} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove question ${i + 1}`} onClick={() => set(faqs.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
          <Textarea aria-label={`Answer ${i + 1}`} rows={2} maxLength={1500} placeholder="Answer" value={f.answer} onChange={(e) => set(faqs.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)), `fa-${i}`)} />
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" disabled={faqs.length >= 20} onClick={() => set([...faqs, { question: '', answer: '' }])}><Plus /> Add a question</Button>
      <p className="text-xs text-muted-foreground">Up to 20. Rows missing a question or an answer are skipped. The section appears once there is one.</p>
    </div>
  );
}

export function SponsorsEditor({ ctx }: { ctx: InspectorCtx }) {
  const sponsors = ctx.draft.config.sponsors ?? [];
  const set = (next: typeof sponsors, key?: string) => ctx.setConfig((c) => ({ ...c, sponsors: next }), key);
  const upload = staffUploader(ctx.orgId, ctx.eventId);
  return (
    <div className="space-y-3">
      {sponsors.map((s, i) => (
        <div key={i} className="space-y-2 rounded-lg border p-2.5">
          <div className="flex gap-2">
            <Input aria-label={`Sponsor ${i + 1} name`} placeholder="Name" maxLength={80} value={s.name} onChange={(e) => set(sponsors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)), `sn-${i}`)} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove sponsor ${i + 1}`} onClick={() => set(sponsors.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
          <Input aria-label={`Sponsor ${i + 1} tier`} placeholder="Tier (e.g. Gold)" maxLength={30} value={s.tier ?? ''} onChange={(e) => set(sponsors.map((x, j) => (j === i ? { ...x, tier: e.target.value } : x)), `st-${i}`)} />
          <Input aria-label={`Sponsor ${i + 1} link`} type="url" placeholder="Link (https://…)" value={s.url ?? ''} onChange={(e) => set(sponsors.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)), `su-${i}`)} />
          <ImageField label="Logo" aspect="square" value={s.logoUrl} upload={upload} onChange={(u) => set(sponsors.map((x, j) => (j === i ? { ...x, logoUrl: u ?? undefined } : x)))} />
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" disabled={sponsors.length >= 30} onClick={() => set([...sponsors, { name: '' }])}><Plus /> Add a sponsor</Button>
      <p className="text-xs text-muted-foreground">Logos must be uploaded here. Up to 30 sponsors.</p>
    </div>
  );
}

export function VenueEditor({ ctx }: { ctx: InspectorCtx }) {
  const v = ctx.draft.config.venue ?? {};
  const set = (patch: Partial<typeof v>, key: string) => ctx.setConfig((c) => ({ ...c, venue: { ...(c.venue ?? {}), ...patch } }), key);
  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">The address comes from the event location in <Link to={`/o/${ctx.orgSlug}/events/${ctx.eventId}/settings`} target="_blank" className="font-medium text-primary hover:underline">Settings</Link>.</p>
      <Field label="Directions" htmlFor="v-dir"><Textarea id="v-dir" rows={3} maxLength={1000} value={v.directions ?? ''} onChange={(e) => set({ directions: e.target.value }, 'vd')} /></Field>
      <Field label="Map link" htmlFor="v-map" hint="A link starting with https://"><Input id="v-map" type="url" value={v.mapUrl ?? ''} placeholder="https://maps.google.com/…" onChange={(e) => set({ mapUrl: e.target.value }, 'vm')} /></Field>
    </div>
  );
}

export function ContactEditor({ ctx }: { ctx: InspectorCtx }) {
  const c = ctx.draft.config.contact ?? {};
  const set = (patch: Partial<typeof c>, key: string) => ctx.setConfig((cfg) => ({ ...cfg, contact: { ...(cfg.contact ?? {}), ...patch } }), key);
  return (
    <div className="space-y-3">
      <Field label="Email" htmlFor="c-mail"><Input id="c-mail" type="email" value={c.email ?? ''} onChange={(e) => set({ email: e.target.value }, 'ce')} /></Field>
      <Field label="Phone" htmlFor="c-phone"><Input id="c-phone" type="tel" value={c.phone ?? ''} onChange={(e) => set({ phone: e.target.value }, 'cp')} /></Field>
      <Field label="Website" htmlFor="c-web" hint="Links must start with https://"><Input id="c-web" type="url" value={c.website ?? ''} onChange={(e) => set({ website: e.target.value }, 'cw')} /></Field>
      {(['instagram', 'x', 'linkedin', 'youtube', 'facebook'] as const).map((k) => (
        <Field key={k} label={k === 'x' ? 'X' : k[0]!.toUpperCase() + k.slice(1)} htmlFor={`s-${k}`}>
          <Input id={`s-${k}`} type="url" value={c.social?.[k] ?? ''} placeholder="https://…" onChange={(e) => set({ social: { ...(c.social ?? {}), [k]: e.target.value } }, `cs-${k}`)} />
        </Field>
      ))}
    </div>
  );
}

export function RegistrationEditor({ ctx }: { ctx: InspectorCtx }) {
  const r = ctx.draft.config.registration ?? {};
  const forms = ctx.forms.filter((f) => f.status === 'PUBLISHED' && f.purpose === 'REGISTRATION');
  const set = (patch: Partial<typeof r>, key?: string) => ctx.setConfig((c) => ({ ...c, registration: { ...(c.registration ?? {}), ...patch } }), key);
  return (
    <div className="space-y-3">
      <Field label="Registration form" htmlFor="r-form" hint={forms.length === 0 ? 'Publish a form in the Forms tab first.' : undefined}>
        <select id="r-form" className={selectClass} value={r.formId ?? ''} onChange={(e) => set({ formId: e.target.value || null })}>
          <option value="">Automatic (first published registration form)</option>
          {forms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </Field>
      <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
        <div><Label htmlFor="r-open" className="text-sm font-medium">Accepting registrations</Label><p className="text-xs text-muted-foreground">Turn off to close sign-ups at once.</p></div>
        <Switch id="r-open" checked={r.open !== false} onCheckedChange={(open) => set({ open })} />
      </div>
      <Field label="Closes on" htmlFor="r-close"><Input id="r-close" type="datetime-local" value={toLocalInput(r.closesAt ?? null)} onChange={(e) => set({ closesAt: fromLocalInput(e.target.value) }, 'rc')} /></Field>
      <Field label="Maximum registrations" htmlFor="r-limit" hint="Sign-ups stop when this many are approved or pending."><Input id="r-limit" type="number" min={1} value={r.limit ?? ''} placeholder="No limit" onChange={(e) => set({ limit: e.target.value ? Number(e.target.value) : null }, 'rl')} /></Field>
      <Field label="Note shown above the form" htmlFor="r-note"><Input id="r-note" maxLength={300} value={r.note ?? ''} onChange={(e) => set({ note: e.target.value }, 'rn')} /></Field>
    </div>
  );
}

export function FeedbackEditor({ ctx }: { ctx: InspectorCtx }) {
  const f = ctx.draft.config.feedback ?? {};
  const forms = ctx.forms.filter((x) => x.status === 'PUBLISHED' && x.purpose === 'FEEDBACK');
  const set = (patch: Partial<typeof f>, key?: string) => ctx.setConfig((c) => ({ ...c, feedback: { ...(c.feedback ?? {}), ...patch } }), key);
  return (
    <div className="space-y-3">
      <Field label="Feedback form" htmlFor="f-form" hint={forms.length === 0 ? 'Publish a feedback-purpose form in the Forms tab first.' : undefined}>
        <select id="f-form" className={selectClass} value={f.formId ?? ''} onChange={(e) => set({ formId: e.target.value || null })}>
          <option value="">Automatic (first published feedback form)</option>
          {forms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </Field>
      <Field label="Note shown above the form" htmlFor="f-note"><Input id="f-note" maxLength={300} value={f.note ?? ''} onChange={(e) => set({ note: e.target.value }, 'fn')} /></Field>
    </div>
  );
}
