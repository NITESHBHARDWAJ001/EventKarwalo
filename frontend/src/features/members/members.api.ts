import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Member } from '@/api/types';

const membersKey = (o: string) => ['members', o] as const;

export const useMembers = (o: string, enabled = true) =>
  useQuery({ queryKey: membersKey(o), queryFn: () => api<{ members: Member[] }>(`/organizations/${o}/members`).then((r) => r.members), enabled });

export function useAddMember(o: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; roleId: string; eventId?: string | null }) =>
      api<{ userId: string; assignmentId: string }>(`/organizations/${o}/members`, { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: membersKey(o) }),
  });
}

export function useAssignRole(o: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: string; roleId: string; eventId?: string | null }) =>
      api<{ assignmentId: string }>(`/organizations/${o}/members/${v.userId}/roles`, { method: 'POST', body: { roleId: v.roleId, eventId: v.eventId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: membersKey(o) }),
  });
}

export function useRemoveRoleAssignment(o: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: string; assignmentId: string }) =>
      api(`/organizations/${o}/members/${v.userId}/roles/${v.assignmentId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: membersKey(o) }),
  });
}
