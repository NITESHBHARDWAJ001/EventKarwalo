import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Clock, Gavel, Wallet } from 'lucide-react';
import { StatTile, WelcomeBanner } from '@/components/dashboard';
import { ArrowRight, Check, Circle, ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ImageField } from '@/components/ImageField';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/states';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useUnread } from '@/features/chat/chat.api';
import { useEarnings, useVendorSummary } from '../extras.api';
import { useMyKyc } from '../kyc.api';
import { CategoryGlyph } from '@/components/art/Art';
import { apiMessage, rupees } from '../vendor-ui';
import {
  PRICE_UNIT_LABEL, useAddPhoto, useDeletePackage, useDeletePhoto, useSaveAreas, useSavePackage, useServiceCategories, useUpdatePhoto, useUpdateVendor, vendorUploader,
  type PackageInput, type PriceUnit,
} from '../vendors.api';
import { useVendor } from './VendorLayout';
import { completeness, selectClass, StatusChip, useSavedFlash } from './vendor-dashboard-ui';

const errMsg = (e: unknown, fallback = 'Could not save. Please try again.') => apiMessage(e, fallback);
const UNITS = Object.entries(PRICE_UNIT_LABEL) as [PriceUnit, string][];

// ------------------------------------------------------------------ overview

const STATUS_COPY = {
  PENDING: { title: 'Your profile is being reviewed', text: 'A platform admin checks every new profile before it goes public. You can keep improving it meanwhile.' },
  ACTIVE: { title: 'Your profile is live', text: 'People can find you in the vendor directory.' },
  SUSPENDED: { title: 'Your profile is hidden', text: 'It is not shown to the public right now. Fix what the note says and ask the platform to review it again.' },
  BLOCKED: { title: 'Your profile has been blocked', text: 'It is no longer shown and cannot be edited.' },
} as const;

export function VendorOverviewPage() {
  const v = useVendor();
  const { steps, done, total } = completeness(v);
  const copy = STATUS_COPY[v.status];
  const unread = useUnread(true).data?.vendor ?? 0;
  const summary = useVendorSummary(v.status === 'ACTIVE' || v.status === 'PENDING').data;
  const earnings = useEarnings().data;
  const kyc = useMyKyc().data;
  const needsKyc = kyc != null && kyc.required && kyc.status !== 'APPROVED';
  const needsPayout = earnings != null && earnings.payoutAccount == null && (earnings.totals.held + earnings.totals.onItsWay + earnings.totals.awaitingCustomerPayment > 0);
  return (
    <div className="space-y-8">
      <WelcomeBanner eyebrow="Vendor dashboard" title={<>Welcome, {v.businessName}</>} actions={<>
        <Button size="lg" render={<Link to="/vendor/leads" />} nativeButton={false}>See new leads</Button>
        <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to="/vendor/preview" />} nativeButton={false}>Preview my page</Button>
      </>}>
        {v.status === 'ACTIVE' ? 'Your profile is live. Respond quickly to leads: vendors who bid first win more jobs.' : copy.text}
      </WelcomeBanner>

      {unread > 0 && (
        <Link to="/vendor/messages" className="flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm font-medium hover:bg-primary/10">
          <span>You have {unread} unread conversation{unread === 1 ? '' : 's'}</span><ArrowRight className="size-4 text-primary" />
        </Link>
      )}

      {needsKyc && (
        <Link to="/vendor/verification" className="flex items-center justify-between gap-3 rounded-xl border border-warning/50 bg-warning/10 p-4 text-sm font-medium hover:bg-warning/15">
          <span>{kyc.status === 'SUBMITTED' ? 'Your verification is being reviewed. You can send quotations once it is approved.' : kyc.status === 'CHANGES_REQUESTED' || kyc.status === 'REJECTED' ? 'Your verification needs your attention. Open it to see what to fix.' : 'Verify your business to send quotations and receive payouts. It takes a few minutes.'}</span><ArrowRight className="size-4 shrink-0" />
        </Link>
      )}

      {needsPayout && (
        <Link to="/vendor/earnings" className="flex items-center justify-between gap-3 rounded-xl border border-warning/50 bg-warning/10 p-4 text-sm font-medium hover:bg-warning/15">
          <span>You have money coming, but no payout details yet. Add a UPI id or bank account so we can send it.</span><ArrowRight className="size-4 shrink-0" />
        </Link>
      )}

      {summary && (
        <section aria-label="At a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile to="/vendor/leads" icon={Gavel} tone="coral" label="Bids placed" value={summary.activeBids} hint="Waiting on customers" />
          <StatTile to="/vendor/bookings" icon={CalendarCheck} tone="mint" label="Upcoming jobs" value={summary.upcomingJobs} />
          <StatTile to="/vendor/bookings" icon={Clock} tone="sun" label="Awaiting payment" value={summary.waitingOnCustomers} hint="Offers accepted, not paid" />
          <StatTile to="/vendor/earnings" icon={Wallet} tone="violet" label="Payout on its way" value={`₹${summary.payoutOnItsWay.toLocaleString('en-IN')}`} />
        </section>
      )}

      <section className={cn('rounded-xl border p-5', v.status === 'BLOCKED' && 'border-destructive/40 bg-destructive/5')}>
        <div className="flex flex-wrap items-center gap-3"><h2 className="font-semibold">{copy.title}</h2><StatusChip status={v.status} /></div>
        <p className="mt-1 text-sm text-muted-foreground">{copy.text}</p>
        {v.statusNote && (v.status === 'SUSPENDED' || v.status === 'BLOCKED') && <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm"><strong>Note from the platform:</strong> {v.statusNote}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" render={<Link to="/vendor/preview" />} nativeButton={false}>Preview my page</Button>
          {v.status === 'ACTIVE' && <Button variant="outline" size="sm" render={<Link to={`/vendors/${v.slug}`} target="_blank" />} nativeButton={false}>View public page <ExternalLink /></Button>}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Complete your profile</h2>
          <span className="text-sm text-muted-foreground">{done} of {total}</span>
        </div>
        <div className="mt-3 h-1.5 rounded-full bg-muted" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done / total) * 100}%` }} /></div>
        <ul className="mt-4 divide-y">
          {steps.map((s) => (
            <li key={s.key}>
              <Link to={s.to} className="flex items-center gap-3 py-3 text-sm hover:text-primary">
                {s.done ? <Check className="size-4 text-success" /> : <Circle className="size-4 text-muted-foreground" />}
                <span className={cn('flex-1', s.done && 'text-muted-foreground line-through')}>{s.label}</span>
                {!s.done && <ArrowRight className="size-4" />}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {summary && summary.reviews > 0 && <p className="text-sm text-muted-foreground">Your rating: <strong className="text-foreground">{summary.rating?.toFixed(1)}</strong> from {summary.reviews} review{summary.reviews === 1 ? '' : 's'}. <Link to="/vendor/reviews" className="font-medium text-primary hover:underline">Read them</Link></p>}
      <p className="text-xs text-muted-foreground">New to this? <Link to="/vendors/how-it-works" className="font-medium text-primary hover:underline">See how it works for customers</Link>. All chat and payment stays on Event Karwalo.</p>
    </div>
  );
}

// ------------------------------------------------------------------ profile

export function VendorProfileEditPage() {
  const v = useVendor();
  const update = useUpdateVendor();
  const cats = useServiceCategories();
  const [saved, flash] = useSavedFlash();
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState(() => initial(v));
  useEffect(() => setF(initial(v)), [v]);
  const locked = v.status === 'BLOCKED';

  const set = <K extends keyof typeof f>(k: K, val: (typeof f)[K]) => setF((p) => ({ ...p, [k]: val }));
  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  const toggleCat = (id: string) => set('categoryIds', f.categoryIds.includes(id) ? f.categoryIds.filter((x) => x !== id) : f.categoryIds.length < 5 ? [...f.categoryIds, id] : f.categoryIds);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (f.businessName.trim().length < 2) return setError('Enter your business name.');
    if (f.categoryIds.length === 0) return setError('Pick at least one service.');
    if (f.basePinCode && !/^\d{6}$/.test(f.basePinCode)) return setError('A pin code has 6 digits.');
    const from = num(f.priceFrom), to = num(f.priceTo);
    if ([from, to].some((n) => n !== null && (!Number.isInteger(n) || n < 0))) return setError('Rates must be whole rupee amounts.');
    if (from !== null && to !== null && to < from) return setError('The top of your range must not be below the start.');
    setError(null);
    update.mutate({
      businessName: f.businessName.trim(), categoryIds: f.categoryIds, tagline: f.tagline.trim() || null, about: f.about.trim() || null,
      logoUrl: f.logoUrl, coverUrl: f.coverUrl, city: f.city.trim() || null, state: f.state.trim() || null, basePinCode: f.basePinCode || null,
      yearsExperience: num(f.yearsExperience), teamSize: num(f.teamSize), languages: f.languages.split(',').map((l) => l.trim()).filter(Boolean),
      priceFrom: from, priceTo: to, priceUnit: f.priceUnit,
    }, { onSuccess: flash, onError: (err) => setError(errMsg(err)) });
  };

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold">Profile</h1>
      <p className="mt-1 text-sm text-muted-foreground">This is what people see on your public page.</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-6 rounded-xl border bg-card p-6 shadow-sm">
        <fieldset disabled={locked} className="space-y-6">
          <div className="space-y-1.5"><Label htmlFor="p-name">Business name</Label><Input id="p-name" value={f.businessName} maxLength={80} onChange={(e) => set('businessName', e.target.value)} /></div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Services <span className="font-normal text-muted-foreground">(up to 5)</span></legend>
            <div className="flex flex-wrap gap-2">
              {cats.data?.map((c) => {
                const on = f.categoryIds.includes(c.id);
                return <button key={c.id} type="button" aria-pressed={on} onClick={() => toggleCat(c.id)} className={cn('flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-2 text-sm font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}><CategoryGlyph slug={c.slug} className="size-5" />{c.name}</button>;
              })}
            </div>
          </fieldset>
          <div className="space-y-1.5"><Label htmlFor="p-tag">Tagline</Label><Input id="p-tag" value={f.tagline} maxLength={120} placeholder="One line about what makes you different" onChange={(e) => set('tagline', e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="p-about">About</Label><Textarea id="p-about" rows={6} maxLength={3000} value={f.about} placeholder="Your story, your style and the kind of events you do best." onChange={(e) => set('about', e.target.value)} /></div>
          <div className="grid gap-5 sm:grid-cols-2">
            <ImageField label="Logo" aspect="square" value={f.logoUrl} onChange={(u) => set('logoUrl', u)} upload={vendorUploader} />
            <ImageField label="Cover photo" value={f.coverUrl} onChange={(u) => set('coverUrl', u)} upload={vendorUploader} />
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="p-city">City</Label><Input id="p-city" value={f.city} maxLength={60} onChange={(e) => set('city', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="p-state">State</Label><Input id="p-state" value={f.state} maxLength={60} onChange={(e) => set('state', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="p-pin">Base pin code</Label><Input id="p-pin" inputMode="numeric" maxLength={6} value={f.basePinCode} onChange={(e) => set('basePinCode', e.target.value.replace(/\D/g, ''))} /></div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="p-years">Years of experience</Label><Input id="p-years" type="number" min={0} max={80} value={f.yearsExperience} onChange={(e) => set('yearsExperience', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="p-team">Team size</Label><Input id="p-team" type="number" min={1} value={f.teamSize} onChange={(e) => set('teamSize', e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="p-lang">Languages</Label><Input id="p-lang" value={f.languages} placeholder="English, Hindi, Marathi" onChange={(e) => set('languages', e.target.value)} /><p className="text-xs text-muted-foreground">Separate with commas.</p></div>
          <div>
            <p className="text-sm font-medium">Indicative rates</p>
            <p className="mb-2 text-xs text-muted-foreground">A starting point shown on your card. Exact prices come from your packages and quotes.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="p-from">From (₹)</Label><Input id="p-from" type="number" min={0} value={f.priceFrom} onChange={(e) => set('priceFrom', e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="p-to">Up to (₹)</Label><Input id="p-to" type="number" min={0} value={f.priceTo} onChange={(e) => set('priceTo', e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="p-unit">Charged</Label><select id="p-unit" className={selectClass} value={f.priceUnit} onChange={(e) => set('priceUnit', e.target.value as PriceUnit)}>{UNITS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            </div>
          </div>
          <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Phone numbers, emails, links and social handles are not allowed anywhere on your profile. Customers reach you through Event Karwalo.</p>
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={locked || update.isPending}>{update.isPending ? 'Saving…' : 'Save changes'}</Button>
          {saved && <span role="status" className="text-sm text-success">Saved</span>}
        </div>
      </form>
    </div>
  );
}

function initial(v: ReturnType<typeof useVendor>) {
  return {
    businessName: v.businessName, categoryIds: v.categories.map((c) => c.id), tagline: v.tagline ?? '', about: v.about ?? '', logoUrl: v.logoUrl, coverUrl: v.coverUrl,
    city: v.city ?? '', state: v.state ?? '', basePinCode: v.basePinCode ?? '', yearsExperience: v.yearsExperience?.toString() ?? '', teamSize: v.teamSize?.toString() ?? '',
    languages: v.languages.join(', '), priceFrom: v.priceFrom?.toString() ?? '', priceTo: v.priceTo?.toString() ?? '', priceUnit: v.priceUnit,
  };
}

// ------------------------------------------------------------------ photos

export function VendorPhotosPage() {
  const v = useVendor();
  const add = useAddPhoto();
  const del = useDeletePhoto();
  const edit = useUpdatePhoto();
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [captionFor, setCaptionFor] = useState<{ id: string; caption: string } | null>(null);
  const locked = v.status === 'BLOCKED';

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null); setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (v.portfolio.length + 1 > 24) { setError('You can show up to 24 photos.'); break; }
        const imageUrl = await vendorUploader(file);
        await add.mutateAsync({ imageUrl });
      }
    } catch (e) { setError(errMsg(e, e instanceof Error ? e.message : 'Upload failed')); } finally { setUploading(false); }
  };

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-semibold">Photos</h1><p className="mt-1 text-sm text-muted-foreground">Show your best work. {v.portfolio.length} of 24 used.</p></div>
        <div>
          <input id="photo-up" type="file" accept="image/*" multiple className="sr-only" disabled={uploading || locked} onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
          <Button disabled={uploading || locked} render={<label htmlFor="photo-up" />} nativeButton={false}><Plus />{uploading ? 'Uploading…' : 'Add photos'}</Button>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      {v.portfolio.length === 0
        ? <div className="mt-8"><EmptyState title="No photos yet">Profiles with photos get far more attention. Add some of your best work.</EmptyState></div>
        : (
          <ul className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3">
            {v.portfolio.map((p) => (
              <li key={p.id} className="group relative overflow-hidden rounded-xl border bg-card">
                <img src={p.imageUrl} alt={p.caption ?? ''} className="aspect-[4/3] w-full object-cover" />
                <div className="flex items-center justify-between gap-1 p-2">
                  <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{p.caption ?? 'No caption'}</p>
                  <Button size="icon-sm" variant="ghost" aria-label="Edit caption" onClick={() => setCaptionFor({ id: p.id, caption: p.caption ?? '' })}><Pencil /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Remove photo" onClick={() => setRemoving(p.id)}><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}

      <Dialog open={captionFor !== null} onOpenChange={(o) => !o && setCaptionFor(null)}>
        <DialogContent className="sm:max-w-md">
          {captionFor && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); edit.mutate({ id: captionFor.id, caption: captionFor.caption.trim() || null }, { onSuccess: () => setCaptionFor(null), onError: (er) => setError(errMsg(er)) }); }}>
              <DialogHeader><DialogTitle>Photo caption</DialogTitle><DialogDescription>A short line shown with the photo. No contact details.</DialogDescription></DialogHeader>
              <Input aria-label="Caption" autoFocus maxLength={160} value={captionFor.caption} onChange={(e) => setCaptionFor({ ...captionFor, caption: e.target.value })} />
              <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setCaptionFor(null)}>Cancel</Button><Button type="submit" disabled={edit.isPending}>Save</Button></div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)} title="Remove this photo?" description="It disappears from your public page." confirmLabel="Remove"
        onConfirm={() => { if (removing) del.mutate(removing, { onSettled: () => setRemoving(null) }); }} />
    </div>
  );
}

// ------------------------------------------------------------------ packages

const EMPTY_PKG = { name: '', description: '', price: '', unit: 'PER_EVENT' as PriceUnit, includes: '', isActive: true };

export function VendorPackagesPage() {
  const v = useVendor();
  const save = useSavePackage();
  const del = useDeletePackage();
  const [editing, setEditing] = useState<{ id?: string; f: typeof EMPTY_PKG } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = v.status === 'BLOCKED';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const { f } = editing;
    const price = Number(f.price);
    if (f.name.trim().length < 2) return setError('Give the package a name.');
    if (!Number.isInteger(price) || price <= 0) return setError('Enter a price in whole rupees.');
    setError(null);
    const data: Partial<PackageInput> = { name: f.name.trim(), description: f.description.trim() || null, price, unit: f.unit, includes: f.includes.split('\n').map((l) => l.trim()).filter(Boolean), isActive: f.isActive };
    save.mutate({ id: editing.id, data }, { onSuccess: () => setEditing(null), onError: (er) => setError(errMsg(er)) });
  };
  const open = (p?: (typeof v.packages)[number]) => { setError(null); setEditing(p ? { id: p.id, f: { name: p.name, description: p.description ?? '', price: String(p.price), unit: p.unit, includes: p.includes.join('\n'), isActive: p.isActive } } : { f: EMPTY_PKG }); };

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-semibold">Packages</h1><p className="mt-1 text-sm text-muted-foreground">Ready-to-book offers with a clear price. {v.packages.length} of 12 used.</p></div>
        <Button disabled={locked || v.packages.length >= 12} onClick={() => open()}><Plus /> New package</Button>
      </div>
      {v.packages.length === 0
        ? <div className="mt-8"><EmptyState title="No packages yet">Packages show customers exactly what they get for the price. Add one for your most popular service.</EmptyState></div>
        : (
          <ul className="mt-8 space-y-3">
            {v.packages.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 shadow-sm">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex items-center gap-2 font-semibold">{p.name}{!p.isActive && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">Hidden</span>}</p>
                  <p className="text-sm text-muted-foreground">{rupees(p.price)} {PRICE_UNIT_LABEL[p.unit]}{p.includes.length > 0 && ` · ${p.includes.length} included`}</p>
                </div>
                <Button size="sm" variant="outline" disabled={locked} onClick={() => open(p)}><Pencil /> Edit</Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Delete ${p.name}`} disabled={locked} onClick={() => setRemoving(p.id)}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          {editing && (
            <form onSubmit={submit} noValidate className="space-y-4">
              <DialogHeader><DialogTitle>{editing.id ? 'Edit package' : 'New package'}</DialogTitle><DialogDescription>No phone numbers, emails or links.</DialogDescription></DialogHeader>
              <div className="space-y-1.5"><Label htmlFor="k-name">Name</Label><Input id="k-name" autoFocus maxLength={80} value={editing.f.name} onChange={(e) => setEditing({ ...editing, f: { ...editing.f, name: e.target.value } })} placeholder="e.g. Full day wedding" /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="k-price">Price (₹)</Label><Input id="k-price" type="number" min={1} value={editing.f.price} onChange={(e) => setEditing({ ...editing, f: { ...editing.f, price: e.target.value } })} /></div>
                <div className="space-y-1.5"><Label htmlFor="k-unit">Charged</Label><select id="k-unit" className={selectClass} value={editing.f.unit} onChange={(e) => setEditing({ ...editing, f: { ...editing.f, unit: e.target.value as PriceUnit } })}>{UNITS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              </div>
              <div className="space-y-1.5"><Label htmlFor="k-desc">Description</Label><Textarea id="k-desc" rows={3} maxLength={600} value={editing.f.description} onChange={(e) => setEditing({ ...editing, f: { ...editing.f, description: e.target.value } })} /></div>
              <div className="space-y-1.5"><Label htmlFor="k-inc">What is included</Label><Textarea id="k-inc" rows={4} value={editing.f.includes} placeholder={'One item per line\n2 photographers\nEdited album'} onChange={(e) => setEditing({ ...editing, f: { ...editing.f, includes: e.target.value } })} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--ek-primary)]" checked={editing.f.isActive} onChange={(e) => setEditing({ ...editing, f: { ...editing.f, isActive: e.target.checked } })} />Show on my public page</label>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save package'}</Button></div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)} title="Delete this package?" description="It is removed from your public page." confirmLabel="Delete"
        onConfirm={() => { if (removing) del.mutate(removing, { onSettled: () => setRemoving(null) }); }} />
    </div>
  );
}

// ------------------------------------------------------------------ service areas

export function VendorAreasPage() {
  const v = useVendor();
  const saveAreas = useSaveAreas();
  const [list, setList] = useState<string[]>(v.areas);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSavedFlash();
  useEffect(() => setList(v.areas), [v.areas]);
  const locked = v.status === 'BLOCKED';
  const dirty = JSON.stringify([...list].sort()) !== JSON.stringify([...v.areas].sort());

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    // Several at once: "560001, 560002 561"
    const parts = text.split(/[\s,;]+/).filter(Boolean);
    const bad = parts.find((p) => !/^(\d{3}|\d{6})$/.test(p));
    if (parts.length === 0) return;
    if (bad) return setError(`"${bad}" is not valid. Use a 6-digit pin code, or the first 3 digits to cover a whole area.`);
    if (new Set([...list, ...parts]).size > 80) return setError('You can list up to 80 areas.');
    setError(null); setText('');
    setList((l) => [...new Set([...l, ...parts])].sort());
  };

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold">Service areas</h1>
      <p className="mt-1 text-sm text-muted-foreground">Where you can work. Customers who search by pin code only see vendors who serve it.</p>
      <div className="mt-8 space-y-5 rounded-xl border bg-card p-6 shadow-sm">
        <form onSubmit={add} className="space-y-2">
          <Label htmlFor="a-add">Add pin codes</Label>
          <div className="flex gap-2"><Input id="a-add" disabled={locked} value={text} onChange={(e) => setText(e.target.value)} placeholder="560001, 560002, or 561 for a whole area" /><Button type="submit" variant="outline" disabled={locked}>Add</Button></div>
          <p className="text-xs text-muted-foreground">A 3-digit code such as <strong>560</strong> covers every pin code that starts with it, so you do not have to list each one.</p>
        </form>
        {list.length === 0
          ? <p className="text-sm text-muted-foreground">No areas yet. Add at least one so customers near you can find you.</p>
          : <ul className="flex flex-wrap gap-2">{list.map((a) => (
            <li key={a} className="flex items-center gap-1 rounded-full border bg-muted/50 py-1 pr-1 pl-3 text-sm">
              {a.length === 3 ? `${a}xxx (whole area)` : a}
              <button type="button" disabled={locked} aria-label={`Remove ${a}`} onClick={() => setList((l) => l.filter((x) => x !== a))} className="rounded-full p-1 text-muted-foreground hover:bg-background hover:text-foreground"><X className="size-3.5" /></button>
            </li>
          ))}</ul>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex items-center gap-3">
          <Button disabled={!dirty || locked || saveAreas.isPending} onClick={() => saveAreas.mutate(list, { onSuccess: flash, onError: (e) => setError(errMsg(e)) })}>{saveAreas.isPending ? 'Saving…' : 'Save areas'}</Button>
          {saved && <span role="status" className="text-sm text-success">Saved</span>}
        </div>
      </div>
    </div>
  );
}
