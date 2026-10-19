import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useSession } from '@/stores/session.store';
import type { PublicVendor, VendorCardData } from './vendors.api';

// ------------------------------------------------------------------ the vendor's money

export interface PayoutAccountHint { method: 'UPI' | 'BANK'; holderName: string; hint: string; updatedAt: string }
export type PayoutAccountInput =
  | { method: 'UPI'; holderName: string; upiId: string }
  | { method: 'BANK'; holderName: string; accountNumber: string; ifsc: string; bankName?: string };

export interface Earnings {
  totals: { paidOut: number; onItsWay: number; held: number; awaitingCustomerPayment: number; lifetimeEarned: number; platformFees: number };
  payoutAccount: PayoutAccountHint | null;
  payouts: { id: string; title: string; amount: number; jobPrice: number; platformFee: number; status: 'PENDING' | 'PAID'; reference: string | null; paidAt: string | null; createdAt: string }[];
  held: { id: string; title: string; amount: number; eventDate: string; disputed: boolean }[];
}
export interface VendorSummary { activeBids: number; upcomingJobs: number; waitingOnCustomers: number; payoutOnItsWay: number; rating: number | null; reviews: number; unreadChats: number }

export const useEarnings = () => useQuery({ queryKey: ['vendor-extras', 'earnings'], queryFn: () => api<Earnings>('/vendors/me/earnings') });
export const useVendorSummary = (enabled = true) => useQuery({ queryKey: ['vendor-extras', 'summary'], enabled, queryFn: () => api<VendorSummary>('/vendors/me/summary'), refetchInterval: 30_000 });
export const useOwnPreview = () => useQuery({ queryKey: ['vendor-extras', 'preview'], queryFn: () => api<{ vendor: PublicVendor & { status?: string } }>('/vendors/me/preview').then((r) => r.vendor) });

const useExtraMutation = <T,>(fn: (i: T) => Promise<unknown>) => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { void qc.invalidateQueries({ queryKey: ['vendor-extras'] }); } });
};
export const useSavePayoutAccount = () => useExtraMutation((i: PayoutAccountInput) => api('/vendors/me/payout-account', { method: 'PUT', body: i }));
export const useRemovePayoutAccount = () => useExtraMutation(() => api('/vendors/me/payout-account', { method: 'DELETE' }));

// ------------------------------------------------------------------ availability

export interface MyCalendar { blocked: { date: string; reason: string | null }[]; jobs: { id: string; title: string; status: string; date: string }[] }
export const useMyCalendar = (from: string, to: string) => useQuery({ queryKey: ['vendor-extras', 'calendar', from, to], queryFn: () => api<MyCalendar>(`/vendors/me/availability?from=${from}&to=${to}`) });
export const useSaveAvailability = () => useExtraMutation((i: { add?: { date: string; reason?: string | null }[]; remove?: string[] }) => api('/vendors/me/availability', { method: 'PUT', body: { add: i.add ?? [], remove: i.remove ?? [] } }));
export const usePublicAvailability = (slug: string, month: string) => useQuery({
  queryKey: ['public-vendor-availability', slug, month],
  queryFn: () => api<{ month: string; unavailable: string[] }>(`/public/vendors/${slug}/availability?month=${month}`, { skipRefresh: true }),
  staleTime: 30_000,
});

// ------------------------------------------------------------------ saved vendors

export const useSavedSlugs = () => {
  const signedIn = useSession((s) => !!s.me);
  return useQuery({ queryKey: ['saved-vendors', 'slugs'], enabled: signedIn, queryFn: () => api<{ slugs: string[] }>('/vendors/saved/slugs').then((r) => r.slugs).catch(() => [] as string[]) });
};
export const useSavedVendors = () => useQuery({ queryKey: ['saved-vendors', 'list'], queryFn: () => api<{ vendors: VendorCardData[] }>('/vendors/saved').then((r) => r.vendors) });
export const useToggleSaved = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: { slug: string; saved: boolean }) => api(`/vendors/saved/${i.slug}`, { method: i.saved ? 'PUT' : 'DELETE' }),
    onSettled: () => { void qc.invalidateQueries({ queryKey: ['saved-vendors'] }); },
  });
};

// ------------------------------------------------------------------ reports

export type ReportTargetType = 'VENDOR' | 'REQUIREMENT' | 'REVIEW' | 'CONVERSATION';
export const REPORT_REASONS: { id: string; label: string }[] = [
  { id: 'OFF_PLATFORM', label: 'Asked me to deal or pay outside Event Karwalo' },
  { id: 'FAKE', label: 'Fake or misleading' },
  { id: 'ABUSIVE', label: 'Rude or abusive' },
  { id: 'SPAM', label: 'Spam' },
  { id: 'UNSAFE', label: 'Unsafe or illegal' },
  { id: 'OTHER', label: 'Something else' },
];
export const useReport = () => useMutation({
  mutationFn: (i: { targetType: ReportTargetType; target: string; reason: string; details?: string | null }) => api('/reports', { method: 'POST', body: { ...i, details: i.details || null } }),
});

export interface AdminReport {
  id: string; targetType: ReportTargetType; targetId: string; reason: string; reasonLabel: string; details: string | null; status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  resolutionNote: string | null; createdAt: string; resolvedAt: string | null; reporter: string;
}
export type ReportContext =
  | { kind: 'VENDOR'; vendor: { id: string; businessName: string; slug: string; status: string; tagline: string | null; about: string | null; owner: { name: string } } | null }
  | { kind: 'REVIEW'; review: { id: string; rating: number; comment: string | null; vendorReply: string | null; hidden: boolean; vendor: string; author: string } | null }
  | { kind: 'REQUIREMENT'; requirement: { id: string; title: string; details: string | null; status: string; pinCode: string; poster: string } | null }
  | { kind: 'CONVERSATION'; messages: { from: string; body: string; at: string }[] };

export const useAdminReports = (status: 'OPEN' | 'RESOLVED' | 'DISMISSED') => useQuery({
  queryKey: ['marketplace-admin', 'reports', status],
  queryFn: () => api<{ reports: AdminReport[] }>(`/platform/marketplace/reports?status=${status}`).then((r) => r.reports),
});
export const useReportContext = (id: string | null) => useQuery({ queryKey: ['marketplace-admin', 'report-context', id], enabled: !!id, queryFn: () => api<ReportContext>(`/platform/marketplace/reports/${id}/context`) });
export type ReportAction = 'NONE' | 'HIDE_VENDOR' | 'BLOCK_VENDOR' | 'HIDE_REVIEW' | 'CLOSE_REQUEST';
export const resolveReport = (i: { id: string; outcome: 'RESOLVED' | 'DISMISSED'; note?: string; action: ReportAction }) =>
  api(`/platform/marketplace/reports/${i.id}/resolve`, { method: 'POST', body: { outcome: i.outcome, note: i.note || null, action: i.action } });

export interface AdminRequestRow {
  id: string; title: string; status: 'OPEN' | 'AWARDED' | 'CLOSED' | 'EXPIRED'; pinCode: string; city: string | null; eventDate: string; biddingEndsAt: string; createdAt: string;
  budgetMin: number | null; budgetMax: number | null; category: string; poster: string; bids: number;
}
export const useAdminRequests = (status: string, q: string) => useQuery({
  queryKey: ['marketplace-admin', 'requests', status, q],
  queryFn: () => api<{ requests: AdminRequestRow[] }>(`/platform/marketplace/requests?${new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}) })}`).then((r) => r.requests),
});
export const closeRequestAsAdmin = (i: { id: string; reason: string }) => api(`/platform/marketplace/requests/${i.id}/close`, { method: 'POST', body: { reason: i.reason } });
export interface RevealedAccount { method: 'UPI' | 'BANK'; holderName: string; upiId?: string; accountNumber?: string; ifsc?: string; bankName?: string }
export const revealPayoutAccount = (payoutId: string) => api<{ account: RevealedAccount | null }>(`/platform/marketplace/payouts/${payoutId}/account`).then((r) => r.account);
export const adminVendorPreview = (id: string) => api<{ vendor: PublicVendor }>(`/platform/marketplace/vendors/${id}/preview`).then((r) => r.vendor);

// ------------------------------------------------------------------ bookings: detail + receipt

export interface BookingDetail {
  booking: import('@/features/bookings/bookings.api').Booking;
  timeline: { at: string; label: string }[];
  payments?: { id?: string; amount: number; refundedAmount?: number; status: string; createdAt: string; installment?: { label: string; seq: number } | null }[];
  payout?: { amount: number; status: 'PENDING' | 'PAID'; reference: string | null; paidAt: string | null } | null;
  receipt: { number: string; customer: string; vendor: string; title: string; amount: number; eventDate: string; paidAt: string | null; refunded: boolean; paid?: number; platformFee?: number; youReceive?: number } | null;
}
export const useBookingDetail = (id: string) => useQuery({ queryKey: ['bookings', 'detail', id], queryFn: () => api<BookingDetail>(`/bookings/${id}`), retry: false });

// ------------------------------------------------------------------ requests: coverage + edit, package request

export const useCoverage = (categoryId: string, pin: string, date: string) => useQuery({
  queryKey: ['coverage', categoryId, pin, date],
  enabled: !!categoryId && /^\d{6}$/.test(pin),
  queryFn: () => api<{ vendors: number; availableOnDate: number | null }>(`/requirements/coverage?categoryId=${categoryId}&pin=${pin}${date ? `&date=${encodeURIComponent(new Date(date).toISOString())}` : ''}`),
  staleTime: 20_000,
});
export const useEditRequest = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: { id: string; data: { title?: string; details?: string | null; guestCount?: number | null; budgetMin?: number | null; budgetMax?: number | null; biddingEndsAt?: string } }) =>
      api(`/requirements/${i.id}`, { method: 'PATCH', body: i.data }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['requirements'] }); void qc.invalidateQueries({ queryKey: ['requests'] }); },
  });
};
export const useRequestPackage = () => useMutation({
  mutationFn: (i: { vendorSlug: string; packageId: string; eventDate: string; guests?: number | null; note?: string | null }) =>
    api<{ id: string }>('/conversations/package-request', { method: 'POST', body: i }),
});
