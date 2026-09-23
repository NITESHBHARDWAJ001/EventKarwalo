import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Paged } from '@/features/forms/forms.api';

export type PassSubject = 'SUBMISSION' | 'RECORD';

export interface PassSummary {
  id: string;
  label: string;
  subjectType: PassSubject;
  subjectId: string;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: string;
  checkedInAt: string | null;
}

export interface PassWithToken { id: string; label: string; token: string; status: 'ACTIVE' | 'REVOKED'; subjectType: PassSubject; subjectId: string }

export interface AttendanceRow { id: string; label: string; scope: string; checkedInAt: string; method: 'QR' | 'MANUAL'; syncedLate: boolean }

export interface LiveSummary {
  event: { status: string; name: string };
  now: string;
  registrations: { approved: number; passes: number };
  checkedIn: number;
  attendanceRate: number | null;
  activeSessions: { id: string; name: string; location: string | null; startsAt: string; endsAt: string; checkedIn: number }[];
  upcoming: { id: string; name: string; location: string | null; startsAt: string; endsAt: string; checkedIn: number }[];
  volunteers: number;
  openIssues: { blockedTasks: number; overdueTasks: number };
  announcements: { id: string; title: string; priority: string; publishedAt: string }[];
  recent: { id: string; label: string; scope: string; checkedInAt: string }[];
}

const qr = (o: string, e: string) => `/organizations/${o}/events/${e}/qr`;
const att = (o: string, e: string) => `/organizations/${o}/events/${e}/attendance`;
export const qrKeys = {
  passes: (o: string, e: string) => ['passes', o, e] as const,
  subject: (o: string, e: string, t: PassSubject, id: string) => ['pass-subject', o, e, t, id] as const,
  attendance: (o: string, e: string) => ['attendance', o, e] as const,
  live: (o: string, e: string) => ['live', o, e] as const,
};

export const usePasses = (o: string, e: string, query: { q: string; page: number }, enabled = true) =>
  useQuery({
    queryKey: [...qrKeys.passes(o, e), query],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(query.page), pageSize: '15' });
      if (query.q) p.set('q', query.q);
      return api<Paged<PassSummary>>(`${qr(o, e)}/passes?${p}`);
    },
    enabled, placeholderData: keepPreviousData,
  });

export const usePassToken = (o: string, e: string, passId: string | null) =>
  useQuery({
    queryKey: ['pass-token', o, e, passId],
    queryFn: () => api<{ pass: PassWithToken }>(`${qr(o, e)}/passes/${passId}`).then((r) => r.pass),
    enabled: Boolean(passId), staleTime: 0, gcTime: 0, // tokens are credentials: don't keep them around in the cache
  });

export const useSubjectPass = (o: string, e: string, type: PassSubject, id: string, enabled = true) =>
  useQuery({
    queryKey: qrKeys.subject(o, e, type, id),
    queryFn: () => api<{ pass: { id: string; label: string } | null }>(`${qr(o, e)}/subjects/${type.toLowerCase()}/${id}`).then((r) => r.pass),
    enabled,
  });

function useRefreshAll(o: string, e: string) {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: qrKeys.passes(o, e) }),
    qc.invalidateQueries({ queryKey: ['pass-subject', o, e] }),
    qc.invalidateQueries({ queryKey: qrKeys.attendance(o, e) }),
    qc.invalidateQueries({ queryKey: qrKeys.live(o, e) }),
  ]);
}

export const useEnsurePass = (o: string, e: string) => {
  const refresh = useRefreshAll(o, e);
  return useMutation({
    mutationFn: (v: { subjectType: PassSubject; subjectId: string }) => api<{ pass: PassWithToken }>(`${qr(o, e)}/passes`, { method: 'POST', body: v }).then((r) => r.pass),
    onSuccess: refresh,
  });
};

export const useGenerateApproved = (o: string, e: string) => {
  const refresh = useRefreshAll(o, e);
  return useMutation({ mutationFn: () => api<{ created: number; alreadyHad: number }>(`${qr(o, e)}/passes/generate-approved`, { method: 'POST' }), onSuccess: refresh });
};

export const useRevokePass = (o: string, e: string) => {
  const refresh = useRefreshAll(o, e);
  return useMutation({ mutationFn: (id: string) => api(`${qr(o, e)}/passes/${id}/revoke`, { method: 'POST' }), onSuccess: refresh });
};

export const useRegeneratePass = (o: string, e: string) => {
  const refresh = useRefreshAll(o, e);
  return useMutation({ mutationFn: (id: string) => api<{ pass: PassWithToken }>(`${qr(o, e)}/passes/${id}/regenerate`, { method: 'POST' }).then((r) => r.pass), onSuccess: refresh });
};

export const useAttendanceLog = (o: string, e: string, query: { q: string; scope: string; page: number }, enabled = true) =>
  useQuery({
    queryKey: [...qrKeys.attendance(o, e), query],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(query.page), pageSize: '15' });
      if (query.q) p.set('q', query.q);
      if (query.scope) p.set('scope', query.scope);
      return api<Paged<AttendanceRow>>(`${att(o, e)}?${p}`);
    },
    enabled, placeholderData: keepPreviousData,
  });

export const useManualCheckIn = (o: string, e: string) => {
  const refresh = useRefreshAll(o, e);
  return useMutation({
    mutationFn: (v: { passId: string; subEventId?: string | null }) => api<{ result: string }>(`${att(o, e)}/manual`, { method: 'POST', body: { ...v, operationId: crypto.randomUUID() } }),
    onSuccess: refresh,
  });
};

export const useUndoCheckIn = (o: string, e: string) => {
  const refresh = useRefreshAll(o, e);
  return useMutation({ mutationFn: (id: string) => api(`${att(o, e)}/${id}`, { method: 'DELETE' }), onSuccess: refresh });
};

export const useLive = (o: string, e: string, enabled = true) =>
  useQuery({
    queryKey: qrKeys.live(o, e),
    queryFn: () => api<LiveSummary>(`/organizations/${o}/events/${e}/live`),
    enabled, refetchInterval: 15_000, refetchIntervalInBackground: false,
  });
