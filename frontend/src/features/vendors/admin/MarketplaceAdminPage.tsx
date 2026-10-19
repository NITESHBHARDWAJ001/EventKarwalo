import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Eye } from 'lucide-react';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { PERMISSIONS } from '@/config/permissions';
import { useOrg } from '@/hooks/useOrg';
import { cn } from '@/lib/utils';
import { apiMessage } from '../vendor-ui';
import { useSearchParams } from 'react-router-dom';
import { AnalyticsAdmin } from './AnalyticsAdmin';
import { KycAdmin } from './KycAdmin';
import { MoneyAdmin } from './MoneyAdmin';
import { RulesAdmin } from './RulesAdmin';
import { useKycQueue } from '../kyc.api';
import { ReportsAdmin, RequestsAdmin } from './ReportsAdmin';
import { ReviewsAdmin } from '@/features/reviews/ReviewViews';
import { StatusChip } from '../dashboard/vendor-dashboard-ui';
import {
  moderateVendor, saveCategory, setVendorCommission, toggleMarketplace, useAdminCategories, useAdminMutation, useAdminVendors, useMarketplaceAdmin,
  type AdminVendor, type VendorStatus,
} from '../vendors.api';

const TABS: [VendorStatus | '', string][] = [['PENDING', 'To review'], ['ACTIVE', 'Live'], ['SUSPENDED', 'Hidden'], ['BLOCKED', 'Blocked'], ['', 'All']];

/** Moderation needs a reason the vendor will read. */
function ReasonDialog({ vendor, status, onClose }: { vendor: AdminVendor; status: 'SUSPENDED' | 'BLOCKED'; onClose: () => void }) {
  const mod = useAdminMutation(moderateVendor);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const blocking = status === 'BLOCKED';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          if (note.trim().length < 3) return setError('Write a short reason. The vendor will see it.');
          mod.mutate({ id: vendor.id, status, note: note.trim() }, { onSuccess: onClose, onError: (er) => setError(apiMessage(er, 'Could not update.')) });
        }}>
          <DialogHeader>
            <DialogTitle>{blocking ? 'Block' : 'Hide'} {vendor.businessName}?</DialogTitle>
            <DialogDescription>{blocking ? 'Blocking removes the profile from the public and stops the vendor editing it. Use it for rule-breaking such as taking payments outside Event Karwalo.' : 'The profile is hidden until you make it live again.'}</DialogDescription>
          </DialogHeader>
          <Textarea aria-label="Reason" autoFocus rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason shown to the vendor" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="destructive" disabled={mod.isPending}>{blocking ? 'Block vendor' : 'Hide vendor'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** An optional commission just for this vendor. Empty means the platform default. */
function CommissionField({ v }: { v: AdminVendor }) {
  const set = useAdminMutation(setVendorCommission);
  const [text, setText] = useState(v.commissionBps == null ? '' : String(v.commissionBps / 100));
  const [error, setError] = useState<string | null>(null);
  const dirty = text !== (v.commissionBps == null ? '' : String(v.commissionBps / 100));
  return (
    <form className="mt-2 flex flex-wrap items-center gap-2 text-xs" onSubmit={(e) => {
      e.preventDefault();
      const n = text.trim() === '' ? null : Number(text);
      if (n !== null && (!Number.isFinite(n) || n < 0 || n > 50)) return setError('0 to 50');
      setError(null);
      set.mutate({ id: v.id, commissionBps: n === null ? null : Math.round(n * 100) }, { onError: (er) => setError(apiMessage(er)) });
    }}>
      <label htmlFor={`fee-${v.id}`} className="text-muted-foreground">Own commission</label>
      <Input id={`fee-${v.id}`} className="h-7 w-20" inputMode="decimal" placeholder="default" value={text} onChange={(e) => setText(e.target.value)} />%
      {dirty && <Button type="submit" size="xs" variant="outline" disabled={set.isPending}>Save</Button>}
      {error && <span role="alert" className="text-destructive">{error}</span>}
    </form>
  );
}

function VendorRow({ v }: { v: AdminVendor }) {
  const mod = useAdminMutation(moderateVendor);
  const [reason, setReason] = useState<'SUSPENDED' | 'BLOCKED' | null>(null);
  const go = (status: VendorStatus) => mod.mutate({ id: v.id, status });
  return (
    <li className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="flex flex-wrap items-center gap-2 font-semibold">{v.businessName}<StatusChip status={v.status} />{v.verified && <span className="rounded-full bg-info/12 px-2 py-0.5 text-xs font-medium text-info">Verified</span>}</p>
          <p className="text-sm text-muted-foreground">{v.owner.name} · {v.owner.email}{v.city && ` · ${v.city}`}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><span className={cn('rounded-full px-2 py-0.5 font-medium', v.completeness >= 4 ? 'bg-success/12 text-success' : v.completeness >= 2 ? 'bg-warning/15 text-warning' : 'bg-destructive/10 text-destructive')} title="About, logo and cover, 3 photos, rates or a package, service areas">Profile {v.completeness}/5</span></p>
          <p className="mt-1 text-xs text-muted-foreground">{v.categories.join(', ') || 'No services'} · {v._count.portfolio} photo{v._count.portfolio === 1 ? '' : 's'} · {v._count.packages} package{v._count.packages === 1 ? '' : 's'} · {v._count.areas} area{v._count.areas === 1 ? '' : 's'} · joined {new Date(v.createdAt).toLocaleDateString()}</p>
          {v.tagline && <p className="mt-2 text-sm">{v.tagline}</p>}
          {v.about && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{v.about}</p>}
          {v.statusNote && <p className="mt-2 rounded-md bg-muted px-2.5 py-1.5 text-xs"><strong>Note:</strong> {v.statusNote}</p>}
          <CommissionField v={v} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {v.status === 'ACTIVE'
            ? <Button size="sm" variant="ghost" render={<Link to={`/vendors/${v.slug}`} target="_blank" />} nativeButton={false}>View <ExternalLink /></Button>
            : <Button size="sm" variant="ghost" render={<Link to={`vendors/${v.id}/preview`} relative="path" />} nativeButton={false}>Preview <Eye /></Button>}
          {v.status !== 'ACTIVE' && v.status !== 'BLOCKED' && <Button size="sm" disabled={mod.isPending} onClick={() => go('ACTIVE')}>{v.status === 'PENDING' ? 'Approve' : 'Make live'}</Button>}
          {v.status === 'BLOCKED' && <Button size="sm" variant="outline" disabled={mod.isPending} onClick={() => go('ACTIVE')}>Unblock</Button>}
          {v.status !== 'BLOCKED' && <Button size="sm" variant="outline" disabled={mod.isPending} onClick={() => mod.mutate({ id: v.id, verified: !v.verified })}>{v.verified ? 'Remove badge' : 'Verify'}</Button>}
          {(v.status === 'ACTIVE' || v.status === 'PENDING') && <Button size="sm" variant="outline" onClick={() => setReason('SUSPENDED')}>Hide</Button>}
          {v.status !== 'BLOCKED' && <Button size="sm" variant="destructive" onClick={() => setReason('BLOCKED')}>Block</Button>}
        </div>
      </div>
      {reason && <ReasonDialog vendor={v} status={reason} onClose={() => setReason(null)} />}
    </li>
  );
}

function Categories() {
  const cats = useAdminCategories();
  const save = useAdminMutation(saveCategory);
  const [name, setName] = useState('');
  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Service categories</h2>
      <p className="mt-0.5 mb-4 text-sm text-muted-foreground">What vendors can offer. Hiding a category stops new vendors choosing it; existing profiles keep it.</p>
      <ul className="divide-y">
        {cats.data?.map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
            <span className={cn('flex-1', !c.isActive && 'text-muted-foreground line-through')}>{c.name}</span>
            <span className="text-xs text-muted-foreground">{c.vendorCount} vendor{c.vendorCount === 1 ? '' : 's'}</span>
            <Switch aria-label={`${c.name} is shown`} checked={c.isActive} onCheckedChange={(on) => save.mutate({ id: c.id, isActive: on })} />
          </li>
        ))}
      </ul>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim().length >= 2) save.mutate({ name: name.trim() }, { onSuccess: () => setName('') }); }}>
        <Input aria-label="New category" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Add a category, e.g. Mehendi artists" />
        <Button type="submit" variant="outline" disabled={save.isPending}>Add</Button>
      </form>
      {save.isError && <p role="alert" className="mt-2 text-sm text-destructive">{apiMessage(save.error, 'Could not save.')}</p>}
    </section>
  );
}

const SECTIONS = [['analytics', 'Analytics'], ['vendors', 'Vendors'], ['verification', 'Verification'], ['requests', 'Requests'], ['reports', 'Reports'], ['money', 'Money'], ['content', 'Reviews and services']] as const;
type Section = (typeof SECTIONS)[number][0];

export function MarketplaceAdminPage() {
  const { can } = useOrg();
  const [params, setParams] = useSearchParams();
  const section: Section = SECTIONS.some(([k]) => k === params.get('tab')) ? (params.get('tab') as Section) : 'analytics';
  const [status, setStatus] = useState<VendorStatus | ''>('PENDING');
  const [q, setQ] = useState('');
  const overview = useMarketplaceAdmin();
  const vendors = useAdminVendors(status, q);
  const toggle = useAdminMutation(toggleMarketplace);
  const kycWaiting = useKycQueue('SUBMITTED').data?.length ?? 0;

  if (!can(PERMISSIONS.PLATFORM_MANAGE)) return <PermissionDenied />;
  const counts = overview.data?.counts ?? {};

  return (
    <div className="max-w-5xl space-y-8">
      <div>
        <h1 className="text-3xl font-semibold">Marketplace</h1>
        <p className="mt-1 text-sm text-muted-foreground">Vendors who offer services for events: review them, keep the rules, and choose when the marketplace is open.</p>
      </div>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5 shadow-sm">
        <div>
          <h2 className="font-semibold">Marketplace is {overview.data?.enabled ? 'open' : 'closed'}</h2>
          <p className="text-sm text-muted-foreground">{overview.data?.enabled ? 'The vendor directory and sign-up are visible to everyone.' : 'Vendor pages and sign-up are hidden from the public. You can still review vendors here.'}</p>
        </div>
        <Switch aria-label="Marketplace open" checked={overview.data?.enabled ?? false} disabled={overview.isPending || toggle.isPending} onCheckedChange={(on) => toggle.mutate(on)} />
      </section>

      <nav className="-mx-1 flex gap-1 overflow-x-auto border-b px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Marketplace sections">
        {SECTIONS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={section === k} onClick={() => setParams(k === 'analytics' ? {} : { tab: k }, { replace: true })}
            className={cn('-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium', section === k ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {label}{k === 'vendors' && counts.PENDING ? ` (${counts.PENDING})` : ''}{k === 'verification' && kycWaiting ? ` (${kycWaiting})` : ''}{k === 'reports' && overview.data?.reportsOpen ? ` (${overview.data.reportsOpen})` : ''}
          </button>
        ))}
      </nav>

      {section === 'analytics' && <AnalyticsAdmin />}
      {section === 'money' && <><MoneyAdmin /><RulesAdmin /></>}
      {section === 'verification' && <KycAdmin />}
      {section === 'reports' && <ReportsAdmin />}
      {section === 'requests' && <RequestsAdmin />}

      {section === 'vendors' && <section>
        <h2 className="mb-3 text-xl font-semibold">Vendors</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Vendor status">
            {TABS.map(([s, label]) => (
              <button key={label} type="button" role="tab" aria-selected={status === s} onClick={() => setStatus(s)}
                className={cn('rounded-full border px-3 py-1 text-sm font-medium', status === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
                {label}{s && counts[s] ? ` (${counts[s]})` : ''}
              </button>
            ))}
          </div>
          <Input aria-label="Search vendors" className="ml-auto w-full sm:w-64" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" />
        </div>
        <div className="mt-5">
          {vendors.isPending && <ListSkeleton rows={3} />}
          {vendors.isError && <ErrorState message="Could not load vendors." onRetry={() => void vendors.refetch()} />}
          {vendors.data && (vendors.data.length === 0
            ? <EmptyState title={status === 'PENDING' ? 'Nothing waiting for review' : 'No vendors here'}>{status === 'PENDING' ? 'New vendor profiles show up here to approve.' : 'Try another tab or search.'}</EmptyState>
            : <ul className="space-y-3">{vendors.data.map((v) => <VendorRow key={v.id} v={v} />)}</ul>)}
        </div>
      </section>}

      {section === 'content' && <><ReviewsAdmin /><Categories /></>}
    </div>
  );
}
