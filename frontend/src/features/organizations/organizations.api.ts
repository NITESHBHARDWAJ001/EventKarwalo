import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { OrganizationSummary } from '@/api/types';
import { useSession } from '@/stores/session.store';

export const ORG_TYPES = [
  ['COLLEGE', 'College'], ['UNIVERSITY', 'University'], ['COMPANY', 'Company'], ['EVENT_COMPANY', 'Event company'],
  ['NGO', 'NGO'], ['COMMUNITY', 'Community'], ['INDIVIDUAL', 'Individual'],
] as const;
export type OrgType = (typeof ORG_TYPES)[number][0];

export function useCreateOrganization() {
  const refreshMe = useSession((s) => s.refreshMe);
  return useMutation({
    mutationFn: (input: { name: string; type: OrgType }) => api<{ organization: OrganizationSummary }>('/organizations', { method: 'POST', body: input }).then((r) => r.organization),
    onSuccess: () => refreshMe(),
  });
}

export function useUpdateOrganization(orgId: string) {
  const refreshMe = useSession((s) => s.refreshMe);
  return useMutation({
    mutationFn: (input: { name?: string; type?: OrgType; logoUrl?: string | null; description?: string | null; website?: string | null; city?: string | null }) =>
      api<{ organization: OrganizationSummary }>(`/organizations/${orgId}`, { method: 'PATCH', body: input }).then((r) => r.organization),
    onSuccess: () => refreshMe(),
  });
}

export interface AuditItem {
  id: string; action: string; entity: string; entityId: string | null; metadata: Record<string, unknown> | null; createdAt: string;
  actor: { id: string; name: string; email: string } | null; eventId: string | null; eventName: string | null;
}
export interface AuditPage { items: AuditItem[]; total: number; page: number; pageSize: number; entities: string[] }

export const useAudit = (orgId: string, q: { page: number; entity: string; q: string }, enabled = true) =>
  useQuery({
    queryKey: ['audit', orgId, q],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(q.page), pageSize: '25' });
      if (q.entity) p.set('entity', q.entity);
      if (q.q) p.set('q', q.q);
      return api<AuditPage>(`/organizations/${orgId}/audit?${p}`);
    },
    enabled, placeholderData: keepPreviousData,
  });

export const useUpdateProfile = () => {
  const refreshMe = useSession((s) => s.refreshMe);
  return useMutation({ mutationFn: (input: { name: string }) => api('/auth/me', { method: 'PATCH', body: input }), onSuccess: () => refreshMe() });
};

export const useChangePassword = () =>
  useMutation({ mutationFn: (input: { currentPassword: string; newPassword: string }) => api('/auth/change-password', { method: 'POST', body: input }) });
