import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapPin, Search, ShieldCheck, X } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { PageHero } from '@/features/marketing/PublicLayout';
import { CategoryGlyph } from '@/components/art/Art';
import { VendorCard } from './vendor-ui';
import { useMarketplaceEnabled, useVendorCategories, useVendorDirectory, type DirectoryFilters } from './vendors.api';

const SORTS = [['featured', 'Featured'], ['rating', 'Top rated'], ['newest', 'Newest'], ['price_low', 'Price: low to high'], ['price_high', 'Price: high to low']] as const;
const field = 'h-9 rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

/** Filters live in the URL, so a search can be shared, bookmarked and survives going back from a profile. */
export function VendorDirectoryPage() {
  const enabled = useMarketplaceEnabled();
  const [params, setParams] = useSearchParams();
  const filters: DirectoryFilters = {
    q: params.get('q') ?? '', category: params.get('category') ?? '', pin: params.get('pin') ?? '',
    verified: params.get('verified') === 'true', sort: params.get('sort') ?? 'featured', page: Math.max(1, Number(params.get('page')) || 1),
  };
  const set = (patch: Partial<DirectoryFilters>) => {
    const next = { ...filters, page: 1, ...patch };
    const p = new URLSearchParams();
    if (next.q) p.set('q', next.q);
    if (next.category) p.set('category', next.category);
    if (next.pin) p.set('pin', next.pin);
    if (next.verified) p.set('verified', 'true');
    if (next.sort !== 'featured') p.set('sort', next.sort);
    if (next.page > 1) p.set('page', String(next.page));
    setParams(p, { replace: true });
  };

  const [text, setText] = useState(filters.q);
  const [pinText, setPinText] = useState(filters.pin);
  useEffect(() => { setText(filters.q); setPinText(filters.pin); }, [filters.q, filters.pin]);
  const pinInvalid = pinText !== '' && !/^\d{6}$/.test(pinText);

  // An invalid pin must not reach the API (it answers 400): treat it as "not set" until it is a full 6 digits.
  const query = { ...filters, pin: /^\d{6}$/.test(filters.pin) ? filters.pin : '' };
  const cats = useVendorCategories();
  const { data, isPending, isError, refetch, isPlaceholderData } = useVendorDirectory(query);
  const activeCategory = cats.data?.find((c) => c.slug === filters.category);
  const anyFilter = Boolean(filters.q || filters.category || filters.pin || filters.verified);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  if (enabled.data === false) {
    return <div className="px-5 py-20"><EmptyState title="Vendors are coming soon" action={<Link to="/" className="text-sm font-medium text-primary hover:underline">Back to home</Link>}>The vendor marketplace is not open yet.</EmptyState></div>;
  }

  return (
    <>
      <PageHero eyebrow="Vendors" title="Everyone your event needs, in one place.">
        Photographers, caterers, DJs, decorators and more. Browse their work and rates, chat with them, and book. Chat and payment stay on Event Karwalo.
      </PageHero>

      <section className="mx-auto max-w-6xl px-5 py-8">
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-2" role="tablist" aria-label="Services">
          <button type="button" role="tab" aria-selected={!filters.category} onClick={() => set({ category: '' })}
            className={cn('shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium', !filters.category ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>All</button>
          {cats.data?.map((c) => {
            const active = c.slug === filters.category;
            return (
              <button key={c.slug} type="button" role="tab" aria-selected={active} onClick={() => set({ category: active ? '' : c.slug })}
                className={cn('flex shrink-0 items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-2 text-sm font-medium', active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
                <CategoryGlyph slug={c.slug} className="size-5" />{c.name}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <form className="relative w-full sm:w-72" onSubmit={(e) => { e.preventDefault(); set({ q: text.trim() }); }} role="search">
            <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <input aria-label="Search vendors" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== filters.q && set({ q: text.trim() })} placeholder="Search by name, service or city" className={cn(field, 'w-full pl-9')} />
          </form>
          <div className="relative">
            <MapPin className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <input
              aria-label="Your pin code" aria-invalid={pinInvalid} inputMode="numeric" maxLength={6} value={pinText} placeholder="Your pin code"
              onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setPinText(v); if (v.length === 6 || v === '') set({ pin: v }); }}
              className={cn(field, 'w-40 pl-9', pinInvalid && 'border-destructive')}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={filters.verified} onChange={(e) => set({ verified: e.target.checked })} className="size-4 accent-[var(--ek-primary)]" />
            <ShieldCheck className="size-4 text-success" />Verified only
          </label>
          <select aria-label="Sort by" value={filters.sort} onChange={(e) => set({ sort: e.target.value })} className={cn(field, 'ml-auto')}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        {pinInvalid && <p className="mt-2 text-xs text-muted-foreground">Enter all 6 digits to see vendors who serve that area.</p>}
        {filters.pin.length === 6 && <p className="mt-2 text-xs text-muted-foreground">Showing vendors who serve {filters.pin}.</p>}

        <div className="mt-6" aria-live="polite">
          {isPending && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 rounded-xl" />)}</div>}
          {isError && <ErrorState message="We couldn't load vendors. Please try again." onRetry={() => void refetch()} />}
          {data && (
            <>
              <p className="mb-4 text-sm text-muted-foreground">
                {data.total === 0 ? 'No vendors found' : `${data.total} vendor${data.total === 1 ? '' : 's'}`}{activeCategory && <> in <strong className="text-foreground">{activeCategory.name}</strong></>}
                {anyFilter && <button type="button" className="ml-3 inline-flex items-center gap-1 text-primary hover:underline" onClick={() => { setText(''); setPinText(''); setParams({}, { replace: true }); }}><X className="size-3" />Clear filters</button>}
              </p>
              {data.vendors.length === 0
                ? <EmptyState title={anyFilter ? 'No vendors match' : 'No vendors yet'} action={<Button variant="outline" render={<Link to="/vendors/join" />} nativeButton={false}>Join as a vendor</Button>}>
                  {anyFilter ? 'Try a different service, or clear the pin code to look further out.' : 'Vendors appear here once they are approved.'}
                </EmptyState>
                : <ul className={cn('grid gap-x-5 gap-y-8 pt-6 sm:grid-cols-2 lg:grid-cols-3', isPlaceholderData && 'opacity-60')}>{data.vendors.map((v) => <li key={v.slug}><VendorCard v={v} pin={query.pin} /></li>)}</ul>}
              {pages > 1 && (
                <nav className="mt-10 flex items-center justify-center gap-3" aria-label="Pages">
                  <Button variant="outline" size="sm" disabled={filters.page <= 1} onClick={() => { set({ page: filters.page - 1 }); window.scrollTo(0, 0); }}>Previous</Button>
                  <span className="text-sm text-muted-foreground">Page {filters.page} of {pages}</span>
                  <Button variant="outline" size="sm" disabled={filters.page >= pages} onClick={() => { set({ page: filters.page + 1 }); window.scrollTo(0, 0); }}>Next</Button>
                </nav>
              )}
            </>
          )}
        </div>

        <p className="mt-10 text-center text-sm text-muted-foreground">New here? <Link to="/vendors/how-it-works" className="font-medium text-primary hover:underline">See how hiring a vendor works</Link> · <Link to="/vendors/saved" className="font-medium text-primary hover:underline">Your saved vendors</Link></p>

        <aside className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-6 shadow-sm">
          <div>
            <h2 className="font-heading text-xl font-semibold">Not sure who to pick?</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">Post what you need and let matching vendors near you send their price. Compare and choose.</p>
          </div>
          <Button render={<Link to="/requests/new" />} nativeButton={false}>Post a request</Button>
        </aside>

        <aside className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/40 p-6">
          <div>
            <h2 className="font-heading text-xl font-semibold">Do you offer event services?</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">Create a free profile, show your work and rates, and get found by people planning events near you.</p>
          </div>
          <Button render={<Link to="/vendors/join" />} nativeButton={false}>Join as a vendor</Button>
        </aside>
      </section>
    </>
  );
}
