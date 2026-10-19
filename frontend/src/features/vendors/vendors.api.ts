import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useSession } from '@/stores/session.store';
import type { UploadFn } from '@/features/forms/upload';
import { uploadViaSigner } from '@/features/forms/upload';

export type PriceUnit = 'PER_EVENT' | 'PER_HOUR' | 'PER_DAY' | 'PER_PERSON' | 'PER_PLATE';
export type VendorStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'BLOCKED';

export const PRICE_UNIT_LABEL: Record<PriceUnit, string> = {
  PER_EVENT: 'per event', PER_HOUR: 'per hour', PER_DAY: 'per day', PER_PERSON: 'per person', PER_PLATE: 'per plate',
};

export interface ServiceCategory { id: string; slug: string; name: string; icon: string | null }
export interface CategoryWithCount extends ServiceCategory { vendorCount: number }

export interface VendorCardData {
  businessName: string; slug: string; tagline: string | null; logoUrl: string | null; coverUrl: string | null;
  city: string | null; state: string | null; verified: boolean; ratingAvg: number | null; ratingCount: number; priceFrom: number | null; priceTo: number | null; priceUnit: PriceUnit;
  yearsExperience: number | null; categories: { slug: string; name: string }[]; previewImageUrl: string | null;
}

export interface VendorPackage { id: string; name: string; description: string | null; price: number; unit: PriceUnit; includes: string[]; isActive?: boolean }
export interface PortfolioItem { id: string; imageUrl: string; caption: string | null }

export interface PublicVendor extends Omit<VendorCardData, 'previewImageUrl'> {
  about: string | null; teamSize: number | null; languages: string[]; sinceYear: number; serves: boolean | null;
  portfolio: PortfolioItem[]; packages: VendorPackage[]; areas: string[];
}

export interface DirectoryFilters { q: string; category: string; pin: string; verified: boolean; sort: string; page: number }

const qs = (f: DirectoryFilters) => {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.category) p.set('category', f.category);
  if (f.pin) p.set('pin', f.pin);
  if (f.verified) p.set('verified', 'true');
  if (f.sort && f.sort !== 'featured') p.set('sort', f.sort);
  if (f.page > 1) p.set('page', String(f.page));
  const s = p.toString();
  return s ? `?${s}` : '';
};

/** Whether the vendor marketplace is switched on. Cached for a while: it changes rarely. */
export function useMarketplaceEnabled() {
  return useQuery({
    queryKey: ['marketplace-status'],
    queryFn: () => api<{ enabled: boolean }>('/public/marketplace', { skipRefresh: true }).then((r) => r.enabled).catch(() => false),
    staleTime: 30_000,
  });
}

export const useVendorCategories = () => useQuery({
  queryKey: ['public-vendor-categories'],
  queryFn: () => api<{ categories: CategoryWithCount[] }>('/public/vendor-categories', { skipRefresh: true }).then((r) => r.categories),
  staleTime: 60_000,
});

export const useVendorDirectory = (f: DirectoryFilters) => useQuery({
  queryKey: ['public-vendors', f],
  queryFn: () => api<{ vendors: VendorCardData[]; total: number; page: number; pageSize: number }>(`/public/vendors${qs(f)}`, { skipRefresh: true }),
  placeholderData: keepPreviousData,
});

export const usePublicVendor = (slug: string, pin: string) => useQuery({
  queryKey: ['public-vendor', slug, pin],
  queryFn: () => api<{ vendor: PublicVendor }>(`/public/vendors/${slug}${/^\d{6}$/.test(pin) ? `?pin=${pin}` : ''}`, { skipRefresh: true }).then((r) => r.vendor),
  placeholderData: keepPreviousData,
  retry: (n, e) => !(e instanceof Error && 'status' in e && (e as { status: number }).status === 404) && n < 2,
});

// ------------------------------------------------------------------ the signed-in vendor

export interface OwnVendor {
  id: string; businessName: string; slug: string; tagline: string | null; about: string | null; logoUrl: string | null; coverUrl: string | null;
  city: string | null; state: string | null; basePinCode: string | null; yearsExperience: number | null; teamSize: number | null; languages: string[];
  priceFrom: number | null; priceTo: number | null; priceUnit: PriceUnit; status: VendorStatus; verified: boolean; statusNote: string | null;
  categories: ServiceCategory[]; portfolio: (PortfolioItem & { sortOrder: number })[]; packages: (VendorPackage & { isActive: boolean })[]; areas: string[];
}

export type VendorInput = Partial<Pick<OwnVendor, 'businessName' | 'tagline' | 'about' | 'logoUrl' | 'coverUrl' | 'city' | 'state' | 'basePinCode' | 'yearsExperience' | 'teamSize' | 'languages' | 'priceFrom' | 'priceTo' | 'priceUnit'>> & { categoryIds?: string[] };

const OWN = ['vendor', 'me'];

export const useServiceCategories = () => useQuery({
  queryKey: ['vendor-categories'],
  queryFn: () => api<{ categories: CategoryWithCount[] }>('/vendors/categories').then((r) => r.categories),
  staleTime: 60_000,
});

export const useOwnVendor = (enabled = true) => useQuery({ queryKey: OWN, enabled, queryFn: () => api<{ vendor: OwnVendor | null }>('/vendors/me').then((r) => r.vendor) });

/** Changing the profile also changes what /auth/me says about it (the status chip in the shell), and any cached public view. */
function useOwnMutation<TIn, TOut>(fn: (input: TIn) => Promise<TOut>, opts: { refreshMe?: boolean } = {}) {
  const qc = useQueryClient();
  const refreshMe = useSession((s) => s.refreshMe);
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: OWN });
      void qc.invalidateQueries({ queryKey: ['public-vendors'] });
      void qc.invalidateQueries({ queryKey: ['public-vendor'] });
      if (opts.refreshMe) await refreshMe();
    },
  });
}

export const useCreateVendor = () => useOwnMutation(
  (input: { businessName: string; categoryIds: string[]; city?: string; basePinCode?: string }) => api<{ vendor: OwnVendor }>('/vendors', { method: 'POST', body: input }).then((r) => r.vendor),
  { refreshMe: true },
);
export const useUpdateVendor = () => useOwnMutation(
  (input: VendorInput) => api<{ vendor: OwnVendor }>('/vendors/me', { method: 'PATCH', body: input }).then((r) => r.vendor),
  { refreshMe: true },
);
export const useAddPhoto = () => useOwnMutation((input: { imageUrl: string; caption?: string | null }) => api('/vendors/me/portfolio', { method: 'POST', body: input }));
export const useUpdatePhoto = () => useOwnMutation((input: { id: string; caption: string | null }) => api(`/vendors/me/portfolio/${input.id}`, { method: 'PATCH', body: { caption: input.caption } }));
export const useDeletePhoto = () => useOwnMutation((id: string) => api(`/vendors/me/portfolio/${id}`, { method: 'DELETE' }));

export interface PackageInput { name: string; description: string | null; price: number; unit: PriceUnit; includes: string[]; isActive: boolean }
export const useSavePackage = () => useOwnMutation((input: { id?: string; data: Partial<PackageInput> }) =>
  input.id ? api(`/vendors/me/packages/${input.id}`, { method: 'PATCH', body: input.data }) : api('/vendors/me/packages', { method: 'POST', body: input.data }));
export const useDeletePackage = () => useOwnMutation((id: string) => api(`/vendors/me/packages/${id}`, { method: 'DELETE' }));
export const useSaveAreas = () => useOwnMutation((areas: string[]) => api<{ areas: string[] }>('/vendors/me/areas', { method: 'PUT', body: { areas } }));

/** Image uploads for the signed-in vendor (a folder of their own on Cloudinary). */
export const vendorUploader: UploadFn = (file) => uploadViaSigner('/vendors/me/uploads/sign', file);

// ------------------------------------------------------------------ platform admin

export interface AdminVendor {
  id: string; businessName: string; slug: string; status: VendorStatus; verified: boolean; statusNote: string | null; city: string | null; createdAt: string;
  tagline: string | null; about: string | null; commissionBps: number | null; owner: { name: string; email: string }; categories: string[]; _count: { portfolio: number; packages: number; areas: number };
  /** How many of the 5 things that make a profile worth opening are done. */
  completeness: number;
}

export const useMarketplaceAdmin = () => useQuery({
  queryKey: ['marketplace-admin'],
  queryFn: () => api<{ enabled: boolean; counts: Partial<Record<VendorStatus, number>>; reportsOpen?: number }>('/platform/marketplace'),
});
export const useAdminVendors = (status: VendorStatus | '', q: string) => useQuery({
  queryKey: ['marketplace-admin', 'vendors', status, q],
  queryFn: () => api<{ vendors: AdminVendor[] }>(`/platform/marketplace/vendors?${new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}) })}`).then((r) => r.vendors),
  placeholderData: keepPreviousData,
});

export function useAdminMutation<T>(fn: (input: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['marketplace-admin'] });
      void qc.invalidateQueries({ queryKey: ['marketplace-status'] });
      void qc.invalidateQueries({ queryKey: ['public-vendors'] });
      void qc.invalidateQueries({ queryKey: ['public-vendor-categories'] });
    },
  });
}
export const toggleMarketplace = (enabled: boolean) => api('/platform/marketplace', { method: 'PUT', body: { enabled } });
export const moderateVendor = (i: { id: string; status?: VendorStatus; verified?: boolean; note?: string | null }) =>
  api(`/platform/marketplace/vendors/${i.id}`, { method: 'PATCH', body: { status: i.status, verified: i.verified, note: i.note } });

export const useAdminCategories = () => useQuery({
  queryKey: ['marketplace-admin', 'categories'],
  queryFn: () => api<{ categories: (CategoryWithCount & { isActive: boolean; sortOrder: number })[] }>('/platform/marketplace/categories').then((r) => r.categories),
});
export const saveCategory = (i: { id?: string; name?: string; isActive?: boolean }) =>
  i.id ? api(`/platform/marketplace/categories/${i.id}`, { method: 'PATCH', body: { name: i.name, isActive: i.isActive } }) : api('/platform/marketplace/categories', { method: 'POST', body: { name: i.name } });

// ------------------------------------------------------------------ platform admin: money

export interface Finance {
  heldInEscrow: number; disputedAmount: number; completedVolume: number; commissionEarned: number; payoutsPending: number; payoutsPaid: number; counts: Record<string, number>;
}
export type BidVisibility = 'off' | 'anonymous' | 'full';
export interface MarketplaceRules {
  bidVisibility: BidVisibility; minAdvancePercent: number; defaultAdvancePercent: number; maxInstallments: number; balanceDaysBeforeEvent: number;
  refundTiers: { minDaysBefore: number; percent: number }[]; kycRequired: boolean;
}
export interface AdminSettings { commissionBps: number; maxCommissionBps: number; payments: { open: boolean; test: boolean; flagOn: boolean; providerConfigured: boolean; provider?: string }; rules: MarketplaceRules }
export interface AdminBooking {
  id: string; title: string; amount: number; commissionAmount: number; vendorAmount: number; status: string; eventDate: string; vendor: string; customer: string; disputeReason: string | null; disputedBy: string | null;
}
export interface AdminPayout { id: string; amount: number; status: 'PENDING' | 'PAID'; reference: string | null; title: string; vendor: string; createdAt: string }

export const useAdminSettings = () => useQuery({ queryKey: ['marketplace-admin', 'settings'], queryFn: () => api<AdminSettings>('/platform/marketplace/settings') });
export const useFinance = () => useQuery({ queryKey: ['marketplace-admin', 'finance'], queryFn: () => api<Finance>('/platform/marketplace/finance'), refetchInterval: 30_000 });
export const useAdminBookings = (status: string) => useQuery({ queryKey: ['marketplace-admin', 'bookings', status], queryFn: () => api<{ bookings: AdminBooking[] }>(`/platform/marketplace/bookings?status=${status}`).then((r) => r.bookings) });
export const useAdminPayouts = (status: 'PENDING' | 'PAID') => useQuery({ queryKey: ['marketplace-admin', 'payouts', status], queryFn: () => api<{ payouts: AdminPayout[] }>(`/platform/marketplace/payouts?status=${status}`).then((r) => r.payouts) });
export const saveSettings = (i: { commissionBps?: number; paymentsEnabled?: boolean; rules?: Partial<MarketplaceRules> }) => api<AdminSettings>('/platform/marketplace/settings', { method: 'PUT', body: i });
export const resolveBooking = (i: { id: string; action: 'RELEASE' | 'REFUND'; note?: string }) => api(`/platform/marketplace/bookings/${i.id}/resolve`, { method: 'POST', body: { action: i.action, note: i.note || null } });
export const setVendorCommission = (i: { id: string; commissionBps: number | null }) => api(`/platform/marketplace/vendors/${i.id}/commission`, { method: 'PATCH', body: { commissionBps: i.commissionBps } });
export const markPayoutPaid = (i: { id: string; reference: string }) => api(`/platform/marketplace/payouts/${i.id}/paid`, { method: 'POST', body: { reference: i.reference } });

// ------------------------------------------------------------------ platform admin: analytics

export interface DayPoint { date: string; count: number }
export interface MarketplaceAnalytics {
  period: { days: number; since: string; until: string };
  vendors: { total: number; active: number; pending: number; suspended: number; blocked: number; verified: number; new: number };
  kpis: {
    requests: number; bids: number; bookings: number; bidsPerRequest: number | null; grossPaid: number; completedVolume: number; commissionEarned: number;
    avgBookingValue: number; cancelRate: number | null; disputeRate: number | null; avgRating: number | null; reviewsInPeriod: number;
  };
  funnel: { key: string; label: string; value: number }[];
  unansweredRequests: number;
  trends: { requests: DayPoint[]; bids: DayPoint[]; bookings: DayPoint[]; gmv: DayPoint[]; vendors: DayPoint[] };
  byCategory: { name: string; vendors: number; requests: number; bids: number; avgBidsPerRequest: number | null; unanswered: number }[];
  coverageGaps: { prefix: string; requests: number; bids: number; vendors: number }[];
  topVendors: { name: string; bookings: number; volume: number; commission: number }[];
  watchlist: {
    contactAttempts: { vendorId: string; name: string; status: VendorStatus | null; attempts: number }[];
    contactAttemptsByKind: { kind: string; count: number }[];
    quietChats: { vendorId: string; name: string; status: VendorStatus | null; conversations: number; bookings: number }[];
    strikes: { kind: string; count: number }[];
  };
}
export const useMarketplaceAnalytics = (days: 7 | 30 | 90) => useQuery({
  queryKey: ['marketplace-admin', 'analytics', days],
  queryFn: () => api<MarketplaceAnalytics>(`/platform/marketplace/analytics?days=${days}`),
  placeholderData: keepPreviousData,
  refetchInterval: 60_000,
});
