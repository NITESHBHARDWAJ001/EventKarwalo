import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { QuoteDetails, QuotePayload } from '@/features/quotes/quotes.api';

/** OFFERED: waiting for the customer. AWAITING_PAYMENT: accepted, first payment due. CONFIRMED: first payment made, more to come. PAID: everything paid. */
export type BookingStatus = 'OFFERED' | 'AWAITING_PAYMENT' | 'CONFIRMED' | 'PAID' | 'COMPLETED' | 'CANCELLED' | 'DISPUTED';
export type BookingRole = 'customer' | 'vendor';
export type InstallmentStatus = 'PENDING' | 'PAID' | 'REFUNDED' | 'CANCELLED';

export interface Installment { id: string; seq: number; label: string; percent: number; amount: number; dueAt: string | null; status: InstallmentStatus; paidAt: string | null }
export interface NextPayment { id: string; seq: number; label: string; amount: number; dueAt: string | null; overdue: boolean }

export interface Booking {
  id: string; title: string; description: string | null; amount: number; eventDate: string; status: BookingStatus; expiresAt: string | null;
  cancelReason: string | null; cancelledBy: string | null; disputeReason: string | null; disputedBy: string | null; completedAt: string | null; createdAt: string;
  fromRequest: boolean; canReview: boolean; review: { rating: number; comment: string | null; vendorReply: string | null } | null; vendor: { name: string; slug: string; logoUrl: string | null }; customer: { name: string }; role: BookingRole;
  /** The itemised quotation this booking was agreed on, if there was one. */
  details: QuoteDetails | null;
  paid: number; balance: number;
  installments: Installment[];
  nextPayment: NextPayment | null;
  /** What the customer would get back if they cancelled now. Only for a booking with money paid in. */
  cancelPreview: { percent: number | null; amount: number } | null;
  /** Only present for the vendor. */
  commissionBps?: number; commissionAmount?: number; vendorAmount?: number; payoutStatus?: 'PENDING' | 'PAID' | null; receivedSoFar?: number;
}
export interface PaymentsInfo { open: boolean; test: boolean; provider?: string }

export interface CheckoutOrder {
  orderId: string; publicKey: string; amountPaise: number; currency: 'INR'; bookingId: string; installmentId: string; label: string; description: string; test: boolean;
}
export type PayResult = { booking: Booking; checkout?: CheckoutOrder };

export const STATUS_TEXT: Record<BookingStatus, string> = {
  OFFERED: 'Offer sent', AWAITING_PAYMENT: 'Waiting for payment', CONFIRMED: 'Confirmed · balance due', PAID: 'Paid in full · held by Event Karwalo', COMPLETED: 'Completed', CANCELLED: 'Cancelled', DISPUTED: 'In dispute',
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
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['bookings'] }); void qc.invalidateQueries({ queryKey: ['chat'] }); void qc.invalidateQueries({ queryKey: ['vendor-extras'] }); },
  });
}

const post = (id: string, action: string, body?: unknown) => api<{ booking: Booking; refund?: { percent: number; amount: number } | null }>(`/bookings/${id}/${action}`, { method: 'POST', body });
export const useRespond = () => useBookingMutation((i: { id: string; accept: boolean }) => post(i.id, 'respond', { accept: i.accept }));
export const useWithdrawOffer = () => useBookingMutation((id: string) => post(id, 'withdraw'));
/** Starts the next payment. With the test provider it is taken at once; with a gateway the result carries an order to complete in its window. */
export const usePay = () => useBookingMutation((id: string) => api<PayResult>(`/bookings/${id}/pay`, { method: 'POST', body: {} }));
export const useVerifyPayment = () => useBookingMutation((i: { id: string; orderId: string; paymentId: string; signature: string }) =>
  api<{ booking: Booking }>(`/bookings/${i.id}/pay/verify`, { method: 'POST', body: { orderId: i.orderId, paymentId: i.paymentId, signature: i.signature } }));
export const useComplete = () => useBookingMutation((id: string) => post(id, 'complete'));
export const useCancelBooking = () => useBookingMutation((i: { id: string; reason?: string }) => post(i.id, 'cancel', { reason: i.reason || null }));
export const useDispute = () => useBookingMutation((i: { id: string; reason: string }) => post(i.id, 'dispute', { reason: i.reason }));
export const useCreateOffer = () => useBookingMutation((i: Partial<QuotePayload> & { conversationId: string; title: string; description: string | null; eventDate: string; amount?: number }) =>
  api<{ booking: Booking }>('/bookings/offers', { method: 'POST', body: i }));
