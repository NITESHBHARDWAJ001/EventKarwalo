import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

export interface PublicReview { id: string; rating: number; comment: string | null; vendorReply: string | null; vendorRepliedAt: string | null; createdAt: string; reviewer: string }
export interface ReviewsPage {
  summary: { average: number | null; count: number; distribution: Record<string, number> };
  page: number; pageSize: number; reviews: PublicReview[];
}

export const usePublicReviews = (slug: string, page: number) => useQuery({
  queryKey: ['public-reviews', slug, page],
  queryFn: () => api<ReviewsPage>(`/public/vendors/${slug}/reviews${page > 1 ? `?page=${page}` : ''}`, { skipRefresh: true }),
  placeholderData: keepPreviousData,
});

export interface ReceivedReview extends PublicReview { job: string }
export const useReceivedReviews = () => useQuery({
  queryKey: ['reviews', 'received'],
  queryFn: () => api<{ average: number | null; count: number; reviews: ReceivedReview[] }>('/reviews/received'),
});

function useReviewMutation<TIn, TOut>(fn: (i: TIn) => Promise<TOut>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['reviews'] });
      void qc.invalidateQueries({ queryKey: ['bookings'] });
      void qc.invalidateQueries({ queryKey: ['chat'] });
      void qc.invalidateQueries({ queryKey: ['public-reviews'] });
      void qc.invalidateQueries({ queryKey: ['public-vendor'] });
      void qc.invalidateQueries({ queryKey: ['public-vendors'] });
      void qc.invalidateQueries({ queryKey: ['marketplace-admin'] });
    },
  });
}
export const useCreateReview = () => useReviewMutation((i: { bookingId: string; rating: number; comment: string | null }) => api('/reviews', { method: 'POST', body: i }));
export const useReplyToReview = () => useReviewMutation((i: { id: string; reply: string }) => api(`/reviews/${i.id}/reply`, { method: 'POST', body: { reply: i.reply } }));

export interface AdminReview { id: string; rating: number; comment: string | null; vendorReply: string | null; hidden: boolean; hiddenReason: string | null; createdAt: string; vendor: string; customer: string; job: string }
export const useAdminReviews = () => useQuery({ queryKey: ['marketplace-admin', 'reviews'], queryFn: () => api<{ reviews: AdminReview[] }>('/platform/marketplace/reviews').then((r) => r.reviews) });
export const useHideReview = () => useReviewMutation((i: { id: string; hidden: boolean; reason?: string }) => api(`/platform/marketplace/reviews/${i.id}/hide`, { method: 'POST', body: { hidden: i.hidden, reason: i.reason || null } }));
