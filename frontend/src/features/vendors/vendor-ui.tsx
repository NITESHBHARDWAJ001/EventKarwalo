import { Link } from 'react-router-dom';
import {
  BadgeCheck, Building2, Bus, Camera, Flower2, MapPin, Mic, Music, PartyPopper, Printer, Shapes, Shield, Sparkles, Speaker, Tent, Utensils, Video, type LucideIcon,
} from 'lucide-react';
import { ApiError } from '@/api/client';
import { cn } from '@/lib/utils';
import { RatingBadge } from '@/features/reviews/Stars';
import { PRICE_UNIT_LABEL, type PriceUnit, type VendorCardData } from './vendors.api';
import { SaveHeart } from './vendor-extras-ui';
import { CategoryGlyph } from '@/components/art/Art';

const ICONS: Record<string, LucideIcon> = {
  camera: Camera, video: Video, utensils: Utensils, music: Music, flower: Flower2, building: Building2, sparkles: Sparkles,
  mic: Mic, speaker: Speaker, tent: Tent, shield: Shield, bus: Bus, printer: Printer, party: PartyPopper,
};
export const categoryIcon = (name: string | null | undefined): LucideIcon => (name && ICONS[name]) || Shapes;

/** The server's validation errors name the field; show the first reason (e.g. "Please remove phone numbers...") rather than "Invalid input". */
export function apiMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!(e instanceof ApiError)) return fallback;
  const first = e.details ? Object.values(e.details).flat()[0] : undefined;
  return first ?? e.message ?? fallback;
}

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** "₹25,000 – ₹90,000 per event", "From ₹25,000 per event", or null when the vendor has not set rates. */
export function priceText(v: { priceFrom: number | null; priceTo: number | null; priceUnit: PriceUnit }): string | null {
  const unit = PRICE_UNIT_LABEL[v.priceUnit];
  if (v.priceFrom != null && v.priceTo != null && v.priceTo !== v.priceFrom) return `${rupees(v.priceFrom)} – ${rupees(v.priceTo)} ${unit}`;
  if (v.priceFrom != null) return `From ${rupees(v.priceFrom)} ${unit}`;
  if (v.priceTo != null) return `Up to ${rupees(v.priceTo)} ${unit}`;
  return null;
}

export const location = (v: { city: string | null; state: string | null }) => [v.city, v.state].filter(Boolean).join(', ');

export function VendorAvatar({ name, logoUrl, className }: { name: string; logoUrl: string | null; className?: string }) {
  return logoUrl
    ? <img src={logoUrl} alt="" className={cn('shrink-0 rounded-xl border bg-card object-cover', className)} />
    : <span className={cn('grid shrink-0 place-items-center rounded-xl bg-ek-secondary font-heading font-semibold text-white', className)}>{name.charAt(0).toUpperCase()}</span>;
}

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <span title="Checked by Event Karwalo" className={cn('inline-flex items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium text-success', className)}>
      <BadgeCheck className="size-3.5" />Verified
    </span>
  );
}

export function VendorCard({ v, pin }: { v: VendorCardData; pin?: string }) {
  const price = priceText(v);
  const place = location(v);
  return (
    <div className="relative h-full">
    <SaveHeart slug={v.slug} label={false} className="absolute top-2.5 right-2.5 z-10 p-1.5" />
    <Link to={`/vendors/${v.slug}${/^\d{6}$/.test(pin ?? '') ? `?pin=${pin}` : ''}`} className="group flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md">
      <div className="relative aspect-[16/9] bg-muted">
        {(v.previewImageUrl ?? v.coverUrl)
          ? <img src={(v.previewImageUrl ?? v.coverUrl)!} alt="" loading="lazy" className="size-full object-cover" />
          : <div className="ek-stage ek-dots grid size-full place-items-center"><CategoryGlyph slug={v.categories[0]?.slug} className="size-16 drop-shadow-lg" /></div>}
        {v.verified && <VerifiedBadge className="absolute top-2.5 left-2.5 bg-background/95 shadow-sm" />}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-3">
          <VendorAvatar name={v.businessName} logoUrl={v.logoUrl} className="size-11 text-lg" />
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="truncate font-semibold group-hover:text-primary">{v.businessName}</h2>
            {place && <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" />{place}</p>}
            <RatingBadge average={v.ratingAvg} count={v.ratingCount} className="mt-0.5" />
          </div>
        </div>
        {v.tagline && <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{v.tagline}</p>}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {v.categories.slice(0, 3).map((c) => <span key={c.slug} className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">{c.name}</span>)}
          {v.categories.length > 3 && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">+{v.categories.length - 3}</span>}
        </div>
        <p className={cn('mt-auto pt-4 text-sm font-medium', !price && 'text-muted-foreground')}>{price ?? 'Rates on request'}</p>
      </div>
    </Link>
    </div>
  );
}
