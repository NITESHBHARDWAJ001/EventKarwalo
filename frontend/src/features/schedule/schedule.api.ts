import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { SubEventKind } from '@/api/types';

export const ROLES = [
  { key: 'speaker', label: 'Speakers' },
  { key: 'judge', label: 'Judges' },
  { key: 'host', label: 'Hosts' },
  { key: 'volunteer', label: 'Volunteers' },
] as const;
export type ScheduleRole = (typeof ROLES)[number]['key'];

export interface ScheduleItem {
  id: string;
  parentId: string | null;
  kind: SubEventKind;
  name: string;
  description: string | null;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  position: number;
  people: Record<ScheduleRole, { id: string; name: string }[]>;
}

export interface Conflict { type: 'room' | 'person'; a: string; b: string; subject: string }
export interface Schedule { items: ScheduleItem[]; conflicts: Conflict[] }

const base = (o: string, e: string) => `/organizations/${o}/events/${e}/schedule`;
const key = (o: string, e: string) => ['schedule', o, e] as const;

export const useSchedule = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: key(o, e), queryFn: () => api<Schedule>(base(o, e)), enabled });

/** The API answers every change with the fresh schedule (including conflicts), so we just store it. */
function useScheduleMutation<V>(o: string, e: string, fn: (v: V) => Promise<Schedule>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (s) => {
      qc.setQueryData(key(o, e), s);
      void qc.invalidateQueries({ queryKey: ['sub-events', o, e] });
    },
  });
}

export const useSetSlot = (o: string, e: string) =>
  useScheduleMutation(o, e, ({ id, slot }: { id: string; slot: { startsAt: string | null; endsAt: string | null; location: string | null } }) =>
    api<Schedule>(`${base(o, e)}/${id}`, { method: 'PATCH', body: slot }));

export const useSetPeople = (o: string, e: string) =>
  useScheduleMutation(o, e, ({ id, role, userIds }: { id: string; role: ScheduleRole; userIds: string[] }) =>
    api<Schedule>(`${base(o, e)}/${id}/people/${role}`, { method: 'PUT', body: { userIds } }));
