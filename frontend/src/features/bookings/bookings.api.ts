import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

export type BookingStatus = 'OFFERED' | 'AWAITING_PAYMENT' | 'PAID' | 'COMPLETED' | 'CANCELLED' | 'DISPUTED';
export type BookingRole = 'customer' | 'vendor';

export interface Booking {
  id: string; title: string; description: string | null; amount: number; eventDate: string; status: BookingStatus; expiresAt: string | null;
  cancelReason: string | null; cancelledBy: string | null; disputeReason: string | null; disputedBy: string | null; completedAt: string | null; createdAt: string;
  fromRequest: boolean; canReview: boolean; review: { rating: number; comment: string | null; vendorReply: string | null } | null; vendor: { name: string; slug: string; logoUrl: string | null }; customer: { name: string }; role: BookingRole;
  /** Only present for the vendor. */
  commissionBps?: number; commissionAmount?: number; vendorAmount?: number; payoutStatus?: 'PENDING' | 'PAID' | null;
}
export interface PaymentsInfo { open: boolean; test: boolean }

export const STATUS_TEXT: Record<BookingStatus, string> = {
  OFFERED: 'Offer sent', AWAITING_PAYMENT: 'Waiting for payment', PAID: 'Paid · held by Event Karwalo', COMPLETED: 'Completed', CANCELLED: 'Cancelled', DISPUTED: 'In dispute',
};

export const useBookings = (as: BookingRole) => useQuery({
  queryKey: ['bookings', as],
  queryFn: () => api<{ bookings: Booking[]; payments: PaymentsInfo }>(`/bookings?as=${as}`),
  refetchInterval: 20_000,
});

function useBookingMutation<TIn, TOut>(fn: (i: TIn) => Promise<TOut>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['bookings'] }); void qc.invalidateQueries({ queryKey: ['chat'] }); },
  });
}

const post = (id: string, action: string, body?: unknown) => api<{ booking: Booking }>(`/bookings/${id}/${action}`, { method: 'POST', body });
export const useRespond = () => useBookingMutation((i: { id: string; accept: boolean }) => post(i.id, 'respond', { accept: i.accept }));
export const useWithdrawOffer = () => useBookingMutation((id: string) => post(id, 'withdraw'));
export const usePay = () => useBookingMutation((id: string) => post(id, 'pay'));
export const useComplete = () => useBookingMutation((id: string) => post(id, 'complete'));
export const useCancelBooking = () => useBookingMutation((i: { id: string; reason?: string }) => post(i.id, 'cancel', { reason: i.reason || null }));
export const useDispute = () => useBookingMutation((i: { id: string; reason: string }) => post(i.id, 'dispute', { reason: i.reason }));
export const useCreateOffer = () => useBookingMutation((i: { conversationId: string; title: string; description: string | null; amount: number; eventDate: string }) =>
  api<{ booking: Booking }>('/bookings/offers', { method: 'POST', body: i }));
