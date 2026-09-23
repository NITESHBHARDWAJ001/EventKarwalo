import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { OrgContext } from '@/api/types';
import { withOfflineCache } from '@/utils/offline-cache';

export const orgContextKey = (orgId: string) => ['org-context', orgId] as const;

/** Server state (permissions, flags, theme) lives in TanStack Query, not Zustand. */
export function useOrgContext(orgId: string | undefined) {
  return useQuery({
    queryKey: orgContextKey(orgId ?? ''),
    queryFn: () => withOfflineCache(`org-context:${orgId}`, () => api<OrgContext>(`/organizations/${orgId}/context`)),
    enabled: Boolean(orgId),
    staleTime: 60_000,
  });
}
