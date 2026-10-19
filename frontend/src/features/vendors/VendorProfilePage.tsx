import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Clock, Languages, Lock, MapPin, MessageSquare, Star, Users } from 'lucide-react';
import { ApiError } from '@/api/client';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useStartConversation } from '@/features/chat/chat.api';
import { useSession } from '@/stores/session.store';
import { ReviewsSection } from '@/features/reviews/ReviewViews';
import { RatingBadge } from '@/features/reviews/Stars';
import { apiMessage, location, priceText, rupees, VendorAvatar, VerifiedBadge } from './vendor-ui';
import { AvailabilityMonth, PackageRequestDialog, ReportButton, SaveHeart } from './vendor-extras-ui';
import { PRICE_UNIT_LABEL, usePublicVendor, type PublicVendor } from './vendors.api';

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return <section id={id} className="scroll-mt-24"><h2 className="font-heading text-2xl font-semibold">{title}</h2><div className="mt-4">{children}</div></section>;
}

function Gallery({ items }: { items: PublicVendor['portfolio'] }) {
  const [open, setOpen] = useState<number | null>(null);
  const move = (d: number) => setOpen((i) => (i === null ? i : (i + d + items.length) % items.length));
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => setOpen(i)} className="group block aspect-[4/3] w-full overflow-hidden rounded-xl border bg-muted focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={p.caption ? `Open photo: ${p.caption}` : `Open photo ${i + 1}`}>
              <img src={p.imageUrl} alt={p.caption ?? ''} loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogTitle className="sr-only">Photo {open !== null ? open + 1 : ''} of {items.length}</DialogTitle>
          {open !== null && items[open] && (
            <figure>
              <img src={items[open].imageUrl} alt={items[open].caption ?? ''} className="max-h-[70vh] w-full rounded-lg object-contain" />
              <figcaption className="mt-3 flex items-center justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{items[open].caption ?? ''}</span>
                {items.length > 1 && (
                  <span className="flex shrink-0 items-center gap-1">
                    <Button size="icon-sm" variant="outline" aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft /></Button>
                    <span className="px-1 text-xs text-muted-foreground">{open + 1} / {items.length}</span>
                    <Button size="icon-sm" variant="outline" aria-label="Next photo" onClick={() => move(1)}><ChevronRight /></Button>
                  </span>
                )}
              </figcaption>
            </figure>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Asks "do you serve my pin code?" without leaving the page. */
function ServiceArea({ vendor, pin, onPin }: { vendor: PublicVendor; pin: string; onPin: (p: string) => void }) {
  const full = pin.length === 6;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="pin-check" className="text-sm font-medium">Check your pin code</label>
        <input
          id="pin-check" inputMode="numeric" maxLength={6} value={pin} placeholder="e.g. 560001"
          onChange={(e) => onPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          className="h-9 w-36 rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {full && vendor.serves !== null && (
          <span role="status" className={cn('rounded-full px-3 py-1 text-sm font-medium', vendor.serves ? 'bg-success/12 text-success' : 'bg-destructive/10 text-destructive')}>
            {vendor.serves ? 'Serves your area' : 'Does not list your area'}
          </span>
        )}
      </div>
      {vendor.areas.length > 0
        ? <ul className="flex flex-wrap gap-1.5">{vendor.areas.map((a) => <li key={a} className="rounded-md bg-muted px-2 py-1 text-xs">{a.length === 3 ? `${a}xxx (whole area)` : a}</li>)}</ul>
        : <p className="text-sm text-muted-foreground">This vendor has not listed service areas yet.</p>}
    </div>
  );
}

/** Opens (or reopens) the conversation with this vendor. Signed-out visitors sign in first and come straight back. */
function MessageButton({ vendor }: { vendor: PublicVendor }) {
  const status = useSession((s) => s.status);
  const own = useSession((s) => s.me?.vendor?.slug) === vendor.slug;
  const navigate = useNavigate();
  const here = useLocation();
  const start = useStartConversation();
  const [error, setError] = useState<string | null>(null);

  if (own) return <p role="note" className="mt-4 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">This is your public page. <Link to="/vendor" className="font-medium text-primary hover:underline">Back to your dashboard</Link></p>;
  const go = () => {
    if (status !== 'authed') return navigate('/login', { state: { from: here.pathname + here.search } });
    setError(null);
    start.mutate({ vendorSlug: vendor.slug }, { onSuccess: (r) => navigate(`/messages/${r.id}`), onError: (e) => setError(apiMessage(e, 'Could not open the chat.')) });
  };
  return (
    <>
      <Button className="mt-4 w-full" onClick={go} disabled={start.isPending}><MessageSquare /> {status === 'authed' ? `Message ${vendor.businessName.split(' ')[0]}` : 'Sign in to message'}</Button>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
      <p className="mt-3 text-xs text-muted-foreground">Ask about dates and prices. Share your event details in the chat and get a quote.</p>
    </>
  );
}

export function VendorProfilePage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const pin = params.get('pin') ?? '';
  const { data: v, isPending, isError, error, refetch } = usePublicVendor(slug, pin);

  if (isPending) return <div className="mx-auto max-w-6xl px-5 py-12"><Skeleton className="h-56 rounded-xl" /></div>;
  if (isError) {
    return error instanceof ApiError && error.status === 404
      ? <div className="px-5 py-10"><EmptyState title="Vendor not found" action={<Link to="/vendors" className="text-sm font-medium text-primary hover:underline">Browse vendors</Link>}>This vendor may not be listed any more, or the link may be wrong.</EmptyState></div>
      : <ErrorState message="We couldn't load this profile. Please try again." onRetry={() => void refetch()} />;
  }

  return <VendorProfileView v={v} pin={pin} onPin={(p) => setParams(p ? { pin: p } : {}, { replace: true })} />;
}

/** The public page of a vendor. Also used to preview a page before it is live (by the owner, or an admin deciding on approval). */
export function VendorProfileView({ v, pin, onPin, preview }: { v: PublicVendor; pin: string; onPin: (p: string) => void; preview?: boolean }) {
  const [requesting, setRequesting] = useState<PublicVendor['packages'][number] | null>(null);
  const price = priceText(v);
  const place = location(v);
  const setPin = onPin;
  const facts = [
    v.yearsExperience != null && { icon: Clock, text: `${v.yearsExperience} year${v.yearsExperience === 1 ? '' : 's'} of experience` },
    v.teamSize != null && { icon: Users, text: `Team of ${v.teamSize}` },
    v.languages.length > 0 && { icon: Languages, text: v.languages.join(', ') },
    { icon: Star, text: `On Event Karwalo since ${v.sinceYear}` },
  ].filter(Boolean) as { icon: typeof Clock; text: string }[];

  return (
    <>
      <div className="relative h-44 bg-ek-secondary sm:h-60">
        {v.coverUrl && <img src={v.coverUrl} alt="" className="size-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
      </div>

      <div className="mx-auto max-w-6xl px-5">
        <header className="relative -mt-12 flex flex-wrap items-end gap-5 sm:-mt-14">
          <VendorAvatar name={v.businessName} logoUrl={v.logoUrl} className="size-24 text-4xl shadow-md ring-4 ring-background sm:size-28" />
          <div className="min-w-0 flex-1 basis-72 pb-1">
            {!preview && <Link to="/vendors" className="text-xs text-muted-foreground hover:text-foreground">← All vendors</Link>}
            <h1 className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{v.businessName}{v.verified && <VerifiedBadge className="text-sm" />}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <RatingBadge average={v.ratingAvg} count={v.ratingCount} className="text-sm" />
              {place && <span className="flex items-center gap-1"><MapPin className="size-3.5" />{place}</span>}
              {v.categories.map((c) => <Link key={c.slug} to={`/vendors?category=${c.slug}`} className="font-medium text-foreground hover:text-primary">{c.name}</Link>)}
            </p>
          </div>
          {!preview && <SaveHeart slug={v.slug} className="mb-1" />}
        </header>

        <div className="mt-8 grid gap-10 pb-16 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-12">
            {v.tagline && <p className="text-lg text-muted-foreground">{v.tagline}</p>}
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {facts.map(({ icon: Icon, text }) => <li key={text} className="flex items-center gap-2"><Icon className="size-4 text-primary" />{text}</li>)}
            </ul>

            {v.about && <Section id="about" title="About"><p className="max-w-prose whitespace-pre-line text-muted-foreground">{v.about}</p></Section>}

            <Section id="packages" title="Packages & rates">
              {v.packages.length === 0
                ? <p className="text-sm text-muted-foreground">{price ? <>Indicative rates: <strong className="text-foreground">{price}</strong>. Ask for a quote for your event.</> : 'This vendor shares rates through a quote. Ask for one for your event.'}</p>
                : (
                  <ul className="grid gap-4 sm:grid-cols-2">
                    {v.packages.map((p) => (
                      <li key={p.id} className="flex flex-col rounded-xl border bg-card p-5 shadow-sm">
                        <h3 className="font-semibold">{p.name}</h3>
                        <p className="mt-1"><span className="font-heading text-2xl font-semibold">{rupees(p.price)}</span> <span className="text-sm text-muted-foreground">{PRICE_UNIT_LABEL[p.unit]}</span></p>
                        {p.description && <p className="mt-2 text-sm text-muted-foreground">{p.description}</p>}
                        {p.includes.length > 0 && <ul className="mt-3 space-y-1.5 text-sm">{p.includes.map((i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{i}</li>)}</ul>}
                        {!preview && <Button size="sm" variant="outline" className="mt-4 self-start" onClick={() => setRequesting(p)}>Request this package</Button>}
                      </li>
                    ))}
                  </ul>
                )}
            </Section>

            {v.portfolio.length > 0 && <Section id="work" title="Their work"><Gallery items={v.portfolio} /></Section>}

            <Section id="area" title="Where they work"><ServiceArea vendor={v} pin={pin} onPin={setPin} /></Section>

            <Section id="availability" title="Availability"><AvailabilityMonth slug={v.slug} /></Section>

            <Section id="reviews" title="Reviews"><ReviewsSection slug={v.slug} vendorName={v.businessName} /></Section>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-xl border bg-card p-5 shadow-sm">
              {price ? <p className="font-heading text-xl font-semibold">{price}</p> : <p className="font-heading text-xl font-semibold">Rates on request</p>}
              <p className="mt-1 text-xs text-muted-foreground">Final price is agreed in a quote for your event.</p>
              {preview ? <p role="note" className="mt-4 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Preview: this is how visitors see your page. The message button is hidden here.</p> : <MessageButton vendor={v} />}
              <div className="mt-4 flex gap-2.5 border-t pt-4 text-xs text-muted-foreground">
                <Lock className="mt-0.5 size-4 shrink-0 text-primary" />
                <p>Chat, quotes and payment all happen on Event Karwalo. Vendors who share contact details or take payment outside it are removed.</p>
              </div>
              {!preview && <div className="mt-3 text-right"><ReportButton targetType="VENDOR" target={v.slug} title={`Report ${v.businessName}`} label="Report this vendor" /></div>}
            </div>
          </aside>
        </div>
      </div>
      {requesting && <PackageRequestDialog vendorSlug={v.slug} vendorName={v.businessName} pkg={requesting} onClose={() => setRequesting(null)} />}
    </>
  );
}
