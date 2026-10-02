import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Check, Plus, X } from 'lucide-react';
import type { SubEventKind } from '@/api/types';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PermissionDenied } from '@/components/states';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { fromLocalInput } from '@/utils/format';
import { ALL_FORM_TEMPLATES, templateById } from '@/features/forms/builder/form-templates';
import { PAGE_TEMPLATES } from '@/features/public-page/presets';
import { useCreateEvent } from './events.api';
import { runEventSetup } from './setup';
import { KIND_LABEL, STARTERS, type Starter } from './events.constants';
import { eventDetailsSchema, type EventDetailsParsed, type EventDetailsValues } from './events.schemas';

interface DraftItem { key: number; name: string; kind: SubEventKind }
const STEPS = ['What', 'Details', 'Structure'] as const;

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-3" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-3">
          <span className={cn(
            'grid size-7 place-items-center rounded-full text-xs font-semibold transition-colors',
            i < step ? 'bg-primary text-primary-foreground' : i === step ? 'border-2 border-primary text-primary' : 'border text-muted-foreground',
          )}>
            {i < step ? <Check className="size-3.5" /> : i + 1}
          </span>
          <span className={cn('hidden text-sm sm:inline', i === step ? 'font-medium' : 'text-muted-foreground')}>{label}</span>
          {i < STEPS.length - 1 && <span className="h-px w-6 bg-border sm:w-10" />}
        </li>
      ))}
    </ol>
  );
}

function Field({ label, error, children, htmlFor }: { label: string; error?: string; children: React.ReactNode; htmlFor: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function CreateEventPage() {
  const { org, can } = useOrg();
  const navigate = useNavigate();
  const create = useCreateEvent(org.id);
  const [step, setStep] = useState(0);
  const [starter, setStarter] = useState<Starter | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(1);
  const [formIds, setFormIds] = useState<string[]>([]);
  const [pageStyle, setPageStyle] = useState(true);

  const form = useForm<EventDetailsValues, unknown, EventDetailsParsed>({
    resolver: zodResolver(eventDetailsSchema),
    defaultValues: { name: '', startsAt: '', endsAt: '', location: '', description: '' },
  });
  const { register, handleSubmit, formState: { errors } } = form;

  if (!can(PERMISSIONS.EVENT_CREATE)) return <PermissionDenied />;

  const pick = (s: Starter) => {
    setStarter(s);
    setItems(s.structure.map((x, i) => ({ key: i, ...x })));
    setNextKey(s.structure.length + 1);
    setFormIds(s.forms ?? []);
    setPageStyle(Boolean(s.page));
    setStep(1);
  };

  const addItem = (kind: SubEventKind) => {
    setItems((prev) => [...prev, { key: nextKey, name: '', kind }]);
    setNextKey((k) => k + 1);
  };

  const submit = (details: EventDetailsParsed) => {
    setServerError(null);
    const subEvents = items.filter((i) => i.name.trim().length >= 2).map((i) => ({ name: i.name.trim(), kind: i.kind }));
    create.mutate(
      {
        name: details.name,
        category: starter?.category ?? null,
        description: details.description || null,
        location: details.location || null,
        startsAt: fromLocalInput(details.startsAt),
        endsAt: fromLocalInput(details.endsAt),
        expectedParticipants: details.expectedParticipants ?? null,
        subEvents,
      },
      {
        onSuccess: async (event) => {
          const failed = await runEventSetup(org.id, event.id, { formIds, pageTemplate: pageStyle ? starter?.page ?? null : null });
          navigate(`/o/${org.slug}/events/${event.id}/overview`, { state: failed.length ? { setupWarning: `Created, but these could not be set up automatically: ${failed.join(', ')}. You can add them yourself.` } : undefined });
        },
        onError: (e) => setServerError(e instanceof ApiError ? e.message : 'Could not create the event. Please try again.'),
      },
    );
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between gap-4">
        <Link to={`/o/${org.slug}/events`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Events
        </Link>
        <Stepper step={step} />
      </div>

      {step === 0 && (
        <section className="mt-10">
          <h1 className="text-3xl font-semibold">What are you organizing?</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Pick the closest match — we'll suggest a starting structure you can change freely.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {STARTERS.map((s) => (
              <button
                key={s.id}
                onClick={() => pick(s)}
                className={cn(
                  'rounded-xl border bg-card p-4 text-left shadow-sm transition-all hover:border-primary/50 hover:shadow-md',
                  s.id === 'scratch' && 'border-dashed shadow-none sm:col-span-2',
                )}
              >
                <span className="block font-semibold">{s.label}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{s.hint}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 1 && (
        <form
          className="mt-10 space-y-6"
          noValidate
          onSubmit={(e) => { e.preventDefault(); void form.trigger().then((ok) => ok && setStep(2)); }}
        >
          <div>
            <h1 className="text-3xl font-semibold">Tell us about it</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">Only the name is required. You can fill in the rest later.</p>
          </div>
          <Field label="Event name" htmlFor="name" error={errors.name?.message}>
            <Input id="name" autoFocus placeholder="e.g. SIET Tech Fest 2026" {...register('name')} />
          </Field>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field label="Starts" htmlFor="startsAt"><Input id="startsAt" type="datetime-local" {...register('startsAt')} /></Field>
            <Field label="Ends" htmlFor="endsAt" error={errors.endsAt?.message}><Input id="endsAt" type="datetime-local" {...register('endsAt')} /></Field>
          </div>
          <div className="grid gap-6 sm:grid-cols-[1fr_11rem]">
            <Field label="Location" htmlFor="location"><Input id="location" placeholder="Venue or address" {...register('location')} /></Field>
            <Field label="Expected people" htmlFor="expected" error={errors.expectedParticipants?.message}>
              <Input id="expected" type="number" min={1} inputMode="numeric" {...register('expectedParticipants')} />
            </Field>
          </div>
          <Field label="Description" htmlFor="description">
            <Textarea id="description" rows={4} placeholder="What is this event about?" {...register('description')} />
          </Field>
          <div className="flex justify-between pt-2">
            <Button type="button" variant="ghost" onClick={() => setStep(0)}>Back</Button>
            <Button type="submit">Continue</Button>
          </div>
        </form>
      )}

      {step === 2 && (
        <section className="mt-10">
          <h1 className="text-3xl font-semibold">What will your event contain?</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Break it into sub-events, sessions, activities or rounds. Skip this and add them later if you prefer.</p>

          <ul className="mt-6 space-y-2">
            {items.map((item) => (
              <li key={item.key} className="flex items-center gap-2 rounded-lg border bg-card p-2 pl-3">
                <span className="w-20 shrink-0 text-xs font-medium tracking-wide text-muted-foreground uppercase">{KIND_LABEL[item.kind]}</span>
                <Input
                  value={item.name}
                  aria-label={`${KIND_LABEL[item.kind]} name`}
                  placeholder="Name"
                  className="border-0 shadow-none focus-visible:ring-0"
                  onChange={(e) => setItems((prev) => prev.map((p) => (p.key === item.key ? { ...p, name: e.target.value } : p)))}
                />
                <Button variant="ghost" size="icon" aria-label="Remove" onClick={() => setItems((prev) => prev.filter((p) => p.key !== item.key))}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-wrap gap-2">
            {(Object.keys(KIND_LABEL) as SubEventKind[]).map((k) => (
              <Button key={k} type="button" variant="outline" size="sm" onClick={() => addItem(k)}><Plus /> {KIND_LABEL[k]}</Button>
            ))}
          </div>

          {(starter?.forms?.length || starter?.page) ? (
            <div className="mt-8 rounded-xl border bg-card p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Set it up for me</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">Ready-made forms and a page style for a {starter.label.toLowerCase()}. Everything stays editable, and you can untick anything.</p>
              <ul className="mt-4 space-y-2">
                {(starter.forms ?? []).map((id) => {
                  const t = templateById(id) ?? ALL_FORM_TEMPLATES[0]!;
                  return (
                    <li key={id}>
                      <label className="flex cursor-pointer items-start gap-3 text-sm">
                        <input type="checkbox" className="mt-1 accent-[var(--ek-primary)]" checked={formIds.includes(id)} onChange={(e) => setFormIds((f) => (e.target.checked ? [...f, id] : f.filter((x) => x !== id)))} />
                        <span><span className="font-medium">{t.name}</span><span className="block text-xs text-muted-foreground">{t.description}</span></span>
                      </label>
                    </li>
                  );
                })}
                {starter.page && (
                  <li>
                    <label className="flex cursor-pointer items-start gap-3 text-sm">
                      <input type="checkbox" className="mt-1 accent-[var(--ek-primary)]" checked={pageStyle} onChange={(e) => setPageStyle(e.target.checked)} />
                      <span><span className="font-medium">Public page style: {PAGE_TEMPLATES.find((p) => p.key === starter.page)?.label}</span><span className="block text-xs text-muted-foreground">Layout, section order and a colour theme for your event page.</span></span>
                    </label>
                  </li>
                )}
              </ul>
            </div>
          ) : null}

          {serverError && <p role="alert" className="mt-6 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{serverError}</p>}

          <div className="mt-8 flex justify-between">
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>Back</Button>
            <Button onClick={() => void handleSubmit(submit)()} disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create event'}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
