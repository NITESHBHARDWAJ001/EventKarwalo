import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { QuoteDetails, QuotePayload } from '@/features/quotes/quotes.api';

export type RequirementStatus = 'OPEN' | 'AWARDED' | 'CLOSED' | 'EXPIRED';
export type BidStatus = 'ACTIVE' | 'WITHDRAWN' | 'ACCEPTED' | 'REJECTED';

export const STATUS_LABEL: Record<RequirementStatus, string> = { OPEN: 'Taking bids', AWARDED: 'Awarded', CLOSED: 'Closed', EXPIRED: 'Expired' };

export interface RequestListItem {
  id: string; title: string; status: RequirementStatus; eventDate: string; pinCode: string; city: string | null;
  budgetMin: number | null; budgetMax: number | null; biddingEndsAt: string; createdAt: string;
  category: { name: string; slug: string }; bidCount: number; lowestBid: number | null;
}

export interface PosterBid {
  id: string; amount: number; note: string | null; status: BidStatus; updatedAt: string; createdAt: string; revisions: number;
  /** The itemised quotation, or null for an older bid that was only a price. */
  details: QuoteDetails | null;
  /** Every price this vendor has put on the request, oldest first. */
  history: { amount: number; at: string }[];
  /** How close the vendor is to the event: score 0 (further away) to 3 (same pin code). */
  nearness: { score: number; label: string };
  expired: boolean;
  vendor: { businessName: string; slug: string; logoUrl: string | null; verified: boolean; city: string | null; ratingAvg?: number | null; ratingCount?: number };
}
export interface RequestDetail {
  id: string; title: string; details: string | null; status: RequirementStatus; eventDate: string; pinCode: string; city: string | null; guestCount: number | null;
  budgetMin: number | null; budgetMax: number | null; biddingEndsAt: string; createdAt: string; category: { name: string; slug: string }; bids: PosterBid[];
  editedAt?: string | null; matchedVendors?: number;
}

export interface NewRequestInput {
  categoryId: string; title: string; details: string | null; eventDate: string; pinCode: string; city: string | null;
  guestCount: number | null; budgetMin: number | null; budgetMax: number | null; biddingEndsAt: string;
}

const KEY = ['requests'];

export const useMyRequests = () => useQuery({ queryKey: [...KEY, 'mine'], queryFn: () => api<{ requirements: RequestListItem[] }>('/requirements/mine').then((r) => r.requirements) });
export const useRequest = (id: string) => useQuery({ queryKey: [...KEY, 'one', id], queryFn: () => api<{ requirement: RequestDetail }>(`/requirements/${id}`).then((r) => r.requirement), refetchInterval: 20_000 });

function useRequestMutation<TIn, TOut>(fn: (i: TIn) => Promise<TOut>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { void qc.invalidateQueries({ queryKey: KEY }); void qc.invalidateQueries({ queryKey: ['chat'] }); void qc.invalidateQueries({ queryKey: ['bookings'] }); } });
}
export const useCreateRequest = () => useRequestMutation((i: NewRequestInput) => api<{ id: string }>('/requirements', { method: 'POST', body: i }));
export const useAcceptBid = (id: string) => useRequestMutation((bidId: string) => api<{ conversationId: string; bookingId: string }>(`/requirements/${id}/accept`, { method: 'POST', body: { bidId } }));
export const useCloseRequest = (id: string) => useRequestMutation(() => api(`/requirements/${id}/close`, { method: 'POST' }));

// ------------------------------------------------------------------ vendor side

export interface Competition { count: number; min: number | null; max: number | null }
export interface Lead {
  id: string; title: string; details: string | null; eventDate: string; pinCode: string; city: string | null; guestCount: number | null;
  budgetMin: number | null; budgetMax: number | null; biddingEndsAt: string; status: RequirementStatus; createdAt: string;
  category: { name: string; slug: string }; postedBy: string; competition: Competition;
}
export interface LeadListItem extends Lead { myBid: { amount: number; status: BidStatus } | null }
export interface OtherQuote {
  amount: number; lowest: boolean; revisions: number; updatedAt: string;
  summary: { items: string[]; inclusions: number; exclusions: number; payments: number; validUntil: string | null } | null;
  /** Only when the platform shows names. */
  vendor?: { businessName: string; slug: string; verified: boolean; ratingAvg: number | null; ratingCount: number };
}
export interface LeadDetail extends Lead {
  canBid: boolean;
  kycApproved: boolean;
  /** What other vendors quoted, when the platform allows it. Null when it does not. */
  others: OtherQuote[] | null;
  visibility: 'off' | 'anonymous' | 'full';
  myBid: { id: string; amount: number; note: string | null; details: QuoteDetails | null; status: BidStatus; revisions: { amount: number; note: string | null; createdAt: string }[] } | null;
}
export interface MyBidItem {
  id: string; amount: number; status: BidStatus; updatedAt: string; revisions: number;
  requirement: { id: string; title: string; status: RequirementStatus; eventDate: string; biddingEndsAt: string; category: { name: string } };
}

export const useLeads = () => useQuery({ queryKey: [...KEY, 'leads'], queryFn: () => api<{ leads: LeadListItem[] }>('/requirements/leads').then((r) => r.leads), refetchInterval: 30_000 });
export const useMyBids = () => useQuery({ queryKey: [...KEY, 'my-bids'], queryFn: () => api<{ bids: MyBidItem[] }>('/requirements/my-bids').then((r) => r.bids) });
export const useLead = (id: string) => useQuery({ queryKey: [...KEY, 'lead', id], queryFn: () => api<{ lead: LeadDetail }>(`/requirements/leads/${id}`).then((r) => r.lead), refetchInterval: 20_000 });
export const usePlaceBid = (id: string) => useRequestMutation((i: QuotePayload & { note: string | null }) => api(`/requirements/${id}/bid`, { method: 'PUT', body: i }));
export const useWithdrawBid = (id: string) => useRequestMutation(() => api(`/requirements/${id}/bid`, { method: 'DELETE' }));
