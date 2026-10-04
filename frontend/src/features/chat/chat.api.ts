import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Booking, PaymentsInfo } from '@/features/bookings/bookings.api';

export type ChatSide = 'customer' | 'vendor';

export interface ConversationItem {
  id: string;
  with: { name: string; logoUrl: string | null; slug: string | null };
  last: { body: string; mine: boolean; at: string } | null;
  unread: boolean;
  lastMessageAt: string;
}
export interface ChatMessage { id: string; body: string; createdAt: string; mine: boolean }
export interface Thread { id: string; role: ChatSide; with: { name: string; logoUrl: string | null; slug: string | null }; closed: boolean; messages: ChatMessage[]; bookings: Booking[]; payments: PaymentsInfo }

/** Polling is plenty for a first version and works everywhere (including the Android app); a socket can replace it later. */
const LIST_POLL = 15_000;
const THREAD_POLL = 4_000;

export const useConversations = (side: ChatSide) => useQuery({
  queryKey: ['chat', 'list', side],
  queryFn: () => api<{ conversations: ConversationItem[] }>(`/conversations?as=${side}`).then((r) => r.conversations),
  refetchInterval: LIST_POLL,
});

export const useThread = (id: string | undefined) => useQuery({
  queryKey: ['chat', 'thread', id],
  enabled: Boolean(id),
  queryFn: () => api<Thread>(`/conversations/${id}`),
  refetchInterval: THREAD_POLL,
  placeholderData: keepPreviousData,
});

/** Unread thread counts for the header and dashboard. Off unless the person is signed in and the marketplace is on. */
export const useUnread = (enabled: boolean) => useQuery({
  queryKey: ['chat', 'unread'],
  enabled,
  queryFn: () => api<{ customer: number; vendor: number }>('/conversations/unread'),
  refetchInterval: LIST_POLL,
  retry: false,
});

export function useSendMessage(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api<{ message: ChatMessage }>(`/conversations/${id}/messages`, { method: 'POST', body: { body } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['chat'] }); },
  });
}

export function useStartConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { vendorSlug: string; message?: string }) => api<{ id: string }>('/conversations', { method: 'POST', body: input }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['chat'] }); },
  });
}
