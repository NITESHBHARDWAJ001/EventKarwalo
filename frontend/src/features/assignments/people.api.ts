import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';

export interface Person { id: string; name: string; email: string; roles: string[] }

/** Org members who can be assigned to tasks / sessions. Only loaded for people allowed to assign. */
export const usePeople = (orgId: string, eventId: string, enabled = true) =>
  useQuery({
    queryKey: ['people', orgId, eventId],
    queryFn: () => api<{ people: Person[] }>(`/organizations/${orgId}/events/${eventId}/people`).then((r) => r.people),
    enabled,
    staleTime: 60_000,
  });

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
