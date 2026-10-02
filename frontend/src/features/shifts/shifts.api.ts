import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

export interface ShiftPerson { userId: string; name: string; email: string; assignedByOrganizer: boolean }
export interface Shift {
  id: string; title: string; description: string | null; location: string | null;
  startsAt: string; endsAt: string; capacity: number; people: ShiftPerson[];
}
export interface ShiftInput { title: string; description?: string | null; location?: string | null; startsAt: string; endsAt: string; capacity: number }

const base = (o: string, e: string) => `/organizations/${o}/events/${e}/shifts`;
const key = (o: string, e: string) => ['shifts', o, e] as const;

export const useShifts = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: key(o, e), queryFn: () => api<{ shifts: Shift[] }>(base(o, e)).then((r) => r.shifts), enabled });

export const useEligibleVolunteers = (o: string, e: string, enabled: boolean) =>
  useQuery({ queryKey: [...key(o, e), 'eligible'], queryFn: () => api<{ volunteers: { id: string; name: string; email: string }[] }>(`${base(o, e)}/eligible`).then((r) => r.volunteers), enabled });

export function useShiftMutations(o: string, e: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: key(o, e) });
  return {
    create: useMutation({ mutationFn: (input: ShiftInput) => api(base(o, e), { method: 'POST', body: input }), onSuccess: done }),
    update: useMutation({ mutationFn: (v: { id: string; patch: Partial<ShiftInput> }) => api(`${base(o, e)}/${v.id}`, { method: 'PATCH', body: v.patch }), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => api(`${base(o, e)}/${id}`, { method: 'DELETE' }), onSuccess: done }),
    assign: useMutation({ mutationFn: (v: { id: string; userId: string }) => api(`${base(o, e)}/${v.id}/people`, { method: 'POST', body: { userId: v.userId } }), onSuccess: done }),
    unassign: useMutation({ mutationFn: (v: { id: string; userId: string }) => api(`${base(o, e)}/${v.id}/people/${v.userId}`, { method: 'DELETE' }), onSuccess: done }),
  };
}
