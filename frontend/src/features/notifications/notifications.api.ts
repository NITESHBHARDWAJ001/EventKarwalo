import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

export interface AppNotification { id: string; type: string; title: string; body: string | null; url: string | null; readAt: string | null; createdAt: string }

const KEY = ['notifications'];
/** Polling keeps the bell fresh on web and in the Android app without sockets or push. */
const POLL = 30_000;

export const useNotifications = (enabled = true) => useQuery({
  queryKey: [...KEY, 'list'], enabled, refetchInterval: POLL,
  queryFn: () => api<{ notifications: AppNotification[]; unread: number }>('/notifications'),
});

export const useUnreadNotifications = (enabled: boolean) => useQuery({
  queryKey: [...KEY, 'unread'], enabled, refetchInterval: POLL, retry: false,
  queryFn: () => api<{ unread: number }>('/notifications/unread-count').then((r) => r.unread),
});

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: { ids: string[] } | { all: true }) => api('/notifications/read', { method: 'POST', body: i }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: KEY }); },
  });
}

export const useNotificationPrefs = () => useQuery({ queryKey: [...KEY, 'prefs'], queryFn: () => api<{ email: boolean; emailAvailable: boolean }>('/notifications/preferences') });
export function useSetNotificationPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (email: boolean) => api<{ email: boolean; emailAvailable: boolean }>('/notifications/preferences', { method: 'PUT', body: { email } }),
    onSuccess: (data) => { qc.setQueryData([...KEY, 'prefs'], data); },
  });
}
