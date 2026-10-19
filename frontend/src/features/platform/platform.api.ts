import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

export interface PlatformOverview {
  totals: { organizations: number; organizationsInactive: number; users: number; usersInactive: number; events: number; eventsByStatus: Record<string, number> };
  marketplace: {
    enabled: boolean; paymentsEnabled: boolean;
    vendors: { active: number; pending: number; suspended: number; blocked: number };
    openRequests: number; bookings: { paid: number; completed: number; disputed: number }; completedVolume: number; commissionEarned: number;
  };
  attention: { key: 'vendors' | 'reports' | 'disputes' | 'payouts'; label: string; count: number; amount?: number; to: string }[];
  signups: { date: string; count: number }[];
  recentOrganizations: { id: string; name: string; slug: string; createdAt: string; members: number; events: number }[];
}
export const usePlatformOverview = (enabled = true) => useQuery({
  queryKey: ['platform', 'overview'], enabled, queryFn: () => api<PlatformOverview>('/platform/overview'), refetchInterval: 60_000,
});

export interface PlatformOrg { id: string; name: string; slug: string; type: string; city: string | null; isActive: boolean; createdAt: string; members: number; events: number }
export const usePlatformOrgs = (q: string) => useQuery({
  queryKey: ['platform', 'orgs', q], placeholderData: keepPreviousData,
  queryFn: () => api<{ organizations: PlatformOrg[] }>(`/platform/organizations${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((r) => r.organizations),
});

export interface PlatformUser { id: string; name: string; email: string; isActive: boolean; createdAt: string; organizations: number; vendor: { businessName: string; status: string } | null }
export const usePlatformUsers = (q: string, page: number) => useQuery({
  queryKey: ['platform', 'users', q, page], placeholderData: keepPreviousData,
  queryFn: () => api<{ total: number; page: number; pageSize: number; users: PlatformUser[] }>(`/platform/users?${new URLSearchParams({ ...(q ? { q } : {}), page: String(page) })}`),
});

export interface PlatformFlag { key: string; label: string; group: string; hint: string; enabled: boolean; default: boolean; customized: boolean }
export const usePlatformFlags = () => useQuery({ queryKey: ['platform', 'flags'], queryFn: () => api<{ flags: PlatformFlag[] }>('/platform/feature-flags').then((r) => r.flags) });

export interface PlatformActivityItem {
  id: string; action: string; entity: string; entityId: string | null; metadata: Record<string, unknown> | null; createdAt: string;
  actor: { name: string; email: string } | null; orgName: string | null;
}
export const usePlatformActivity = (p: { page: number; q: string; entity: string }) => useQuery({
  queryKey: ['platform', 'activity', p], placeholderData: keepPreviousData,
  queryFn: () => api<{ total: number; page: number; pageSize: number; entities: string[]; items: PlatformActivityItem[] }>(`/platform/activity?${new URLSearchParams({ page: String(p.page), ...(p.q ? { q: p.q } : {}), ...(p.entity ? { entity: p.entity } : {}) })}`),
});

/** Any change here can change what other screens show, so refresh the platform data and the public marketplace status. */
function usePlatformMutation<T>(fn: (i: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['platform'] });
      void qc.invalidateQueries({ queryKey: ['marketplace-status'] });
      void qc.invalidateQueries({ queryKey: ['marketplace-admin'] });
    },
  });
}
export const useSetOrgActive = () => usePlatformMutation((i: { id: string; isActive: boolean }) => api(`/platform/organizations/${i.id}`, { method: 'PATCH', body: { isActive: i.isActive } }));
export const useSetUserActive = () => usePlatformMutation((i: { id: string; isActive: boolean }) => api(`/platform/users/${i.id}`, { method: 'PATCH', body: { isActive: i.isActive } }));
export const useSetFlag = () => usePlatformMutation((i: { key: string; enabled: boolean }) => api('/platform/feature-flags', { method: 'PUT', body: i }));
