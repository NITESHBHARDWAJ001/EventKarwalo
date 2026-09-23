import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { EventStatus, EventSummary, SubEvent, SubEventKind } from '@/api/types';
import type { FeatureFlags } from '@/config/feature-flags';
import { withOfflineCache } from '@/utils/offline-cache';

export const eventKeys = {
  list: (orgId: string) => ['events', orgId] as const,
  detail: (orgId: string, eventId: string) => ['event', orgId, eventId] as const,
  subEvents: (orgId: string, eventId: string) => ['sub-events', orgId, eventId] as const,
};

const base = (orgId: string) => `/organizations/${orgId}/events`;

export interface EventInput {
  name: string;
  category?: string | null;
  description?: string | null;
  location?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  expectedParticipants?: number | null;
}

export interface SubEventInput {
  name: string;
  kind: SubEventKind;
  description?: string | null;
  location?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  parentId?: string | null;
}

export const useEvents = (orgId: string) =>
  useQuery({ queryKey: eventKeys.list(orgId), queryFn: () => api<{ events: EventSummary[] }>(base(orgId)).then((r) => r.events) });

export const useEvent = (orgId: string, eventId: string) =>
  useQuery({
    queryKey: eventKeys.detail(orgId, eventId),
    queryFn: () => withOfflineCache(`event:${orgId}:${eventId}`, () => api<{ event: EventSummary; features: FeatureFlags }>(`${base(orgId)}/${eventId}`)),
  });

export const useSubEvents = (orgId: string, eventId: string) =>
  useQuery({
    queryKey: eventKeys.subEvents(orgId, eventId),
    queryFn: () => api<{ subEvents: SubEvent[] }>(`${base(orgId)}/${eventId}/sub-events`).then((r) => r.subEvents),
  });

/** Bundles the invalidations every event mutation needs. */
function useInvalidate(orgId: string, eventId?: string) {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: eventKeys.list(orgId) }),
    ...(eventId ? [
      qc.invalidateQueries({ queryKey: eventKeys.detail(orgId, eventId) }),
      qc.invalidateQueries({ queryKey: eventKeys.subEvents(orgId, eventId) }),
    ] : []),
  ]);
}

export function useCreateEvent(orgId: string) {
  const invalidate = useInvalidate(orgId);
  return useMutation({
    mutationFn: (input: EventInput & { subEvents: Omit<SubEventInput, 'parentId'>[] }) =>
      api<{ event: EventSummary }>(base(orgId), { method: 'POST', body: input }).then((r) => r.event),
    onSuccess: invalidate,
  });
}

export function useCloneEvent(orgId: string, eventId: string) {
  const invalidate = useInvalidate(orgId);
  return useMutation({
    mutationFn: (input: { name: string; startsAt?: string | null; endsAt?: string | null }) =>
      api<{ event: EventSummary }>(`${base(orgId)}/${eventId}/clone`, { method: 'POST', body: input }).then((r) => r.event),
    onSuccess: invalidate,
  });
}

export function useUpdateEvent(orgId: string, eventId: string) {
  const invalidate = useInvalidate(orgId, eventId);
  return useMutation({
    mutationFn: (input: Partial<EventInput> & { status?: EventStatus }) =>
      api<{ event: EventSummary }>(`${base(orgId)}/${eventId}`, { method: 'PATCH', body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteEvent(orgId: string, eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api(`${base(orgId)}/${eventId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: eventKeys.detail(orgId, eventId) });
      return qc.invalidateQueries({ queryKey: eventKeys.list(orgId) });
    },
  });
}

export function useSaveSubEvent(orgId: string, eventId: string) {
  const invalidate = useInvalidate(orgId, eventId);
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<SubEventInput> }) =>
      id
        ? api(`${base(orgId)}/${eventId}/sub-events/${id}`, { method: 'PATCH', body: input })
        : api(`${base(orgId)}/${eventId}/sub-events`, { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteSubEvent(orgId: string, eventId: string) {
  const invalidate = useInvalidate(orgId, eventId);
  return useMutation({
    mutationFn: (id: string) => api(`${base(orgId)}/${eventId}/sub-events/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useSetModules(orgId: string, eventId: string) {
  const qc = useQueryClient();
  const key = eventKeys.detail(orgId, eventId);
  return useMutation({
    mutationFn: (flags: Partial<FeatureFlags>) =>
      api<{ features: FeatureFlags }>(`${base(orgId)}/${eventId}/features`, { method: 'PUT', body: { flags } }),
    // Optimistic: flip the switch immediately, roll back on failure.
    onMutate: async (flags) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<{ event: EventSummary; features: FeatureFlags }>(key);
      if (prev) qc.setQueryData(key, { ...prev, features: { ...prev.features, ...flags } });
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
