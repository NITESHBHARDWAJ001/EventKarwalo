import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ThemeConfig } from '@/theme/theme.schema';
import { withOfflineCache } from '@/utils/offline-cache';

export type ParticipantType = 'ATTENDEE' | 'VOLUNTEER' | 'PERFORMER' | 'SPEAKER' | 'JUDGE';
export type RegStatus = 'received' | 'in_review' | 'approved' | 'not_approved' | 'closed';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'COMPLETED';

export const TYPE_LABEL: Record<ParticipantType, string> = { ATTENDEE: 'Attendee', VOLUNTEER: 'Volunteer', PERFORMER: 'Performer', SPEAKER: 'Speaker', JUDGE: 'Judge' };

export interface Participation {
  event: { name: string; slug: string; startsAt: string | null; endsAt: string | null; location: string | null; coverImageUrl: string | null; organizer: { name: string; logoUrl: string | null } };
  types: ParticipantType[];
  status: RegStatus;
  registrations: number;
  upcoming: boolean;
}

export interface PortalView {
  event: { name: string; slug: string; description: string | null; startsAt: string | null; endsAt: string | null; location: string | null; coverImageUrl: string | null; organizer: { name: string; logoUrl: string | null } };
  theme: ThemeConfig;
  person: { name: string } | null;
  types: ParticipantType[];
  registrations: { reference: string | null; form: string; type: ParticipantType; status: RegStatus; submittedAt: string }[];
  passes: { token: string; label: string }[];
  certificates: { verifyCode: string; imageUrl: string; recipientName: string }[];
  schedule: { id: string; name: string; kind: string; startsAt: string; endsAt: string; location: string | null; mine: boolean; myRole: string | null }[];
  announcements: { id: string; title: string; content: string; priority: 'NORMAL' | 'IMPORTANT' | 'URGENT'; publishedAt: string }[];
  tasks: { id: string; title: string; description: string | null; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'; status: TaskStatus; dueAt: string | null }[];
  shifts: { id: string; title: string; description: string | null; location: string | null; startsAt: string; endsAt: string; capacity: number; taken: number; mine: boolean; full: boolean; canJoin: boolean; canLeave: boolean; note: string | null }[];
  todos: { name: string; description: string | null; code: string; done: boolean | null }[];
  /** Which cards this person may see (the server already removed the data of hidden ones). */
  cards: Record<'pass' | 'tasks' | 'shifts' | 'todo' | 'mySessions' | 'schedule' | 'updates' | 'certificates' | 'feedback' | 'team' | 'results', boolean>;
  /** null when teams are off, or the person is not approved. */
  team: { enabled: true; maxSize: number; team: null | { id: string; name: string; joinCode: string; capacity: number; isLeader: boolean; locked: boolean; members: { userId: string; name: string; isLeader: boolean }[] } } | null;
  results: { round: string; rank: number; of: number; total: number | null; criteria: { label: string; percent: number }[]; comments: string[] }[];
  welcome: string[];
  capabilities: { signedIn: boolean; canUpdateTasks: boolean };
}

export const useParticipations = () =>
  useQuery({ queryKey: ['me', 'participations'], queryFn: () => api<{ participations: Participation[] }>('/me/participations').then((r) => r.participations) });

/** Cached on the person's own device so the entry pass still opens at a venue with no signal. */
export const useMyEvent = (slug: string) =>
  useQuery({
    queryKey: ['me', 'event', slug],
    queryFn: () => withOfflineCache(`me-event:${slug}`, () => api<PortalView>(`/me/events/${encodeURIComponent(slug)}`)),
    retry: false,
  });

export const useGuestPortal = (ref: string) =>
  useQuery({
    queryKey: ['portal', 'guest', ref],
    queryFn: () => withOfflineCache(`portal:${ref}`, () => api<PortalView>(`/public/registrations/${encodeURIComponent(ref)}/portal`, { skipRefresh: true })),
    retry: false,
  });

export function useUpdateMyTask(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: TaskStatus }) => api<{ task: { id: string; status: TaskStatus } }>(`/me/tasks/${v.id}`, { method: 'PATCH', body: { status: v.status } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['me', 'event', slug] }),
  });
}

export function useMyShift(slug: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['me', 'event', slug] });
  return {
    join: useMutation({ mutationFn: (id: string) => api(`/me/shifts/${id}`, { method: 'PUT' }), onSuccess: done, onError: done }),
    leave: useMutation({ mutationFn: (id: string) => api(`/me/shifts/${id}`, { method: 'DELETE' }), onSuccess: done, onError: done }),
  };
}

export type PortalCardKey = keyof PortalView['cards'];
export interface PortalSettings { hidden: Partial<Record<ParticipantType, PortalCardKey[]>>; welcome: Partial<Record<ParticipantType, string>>; teams: { enabled: boolean; maxSize: number } }

const settingsUrl = (o: string, e: string) => `/organizations/${o}/events/${e}/portal`;
export const usePortalSettings = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: ['portal-settings', o, e], queryFn: () => api<{ settings: PortalSettings }>(settingsUrl(o, e)).then((r) => r.settings), enabled });
export function useSavePortalSettings(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (settings: PortalSettings) => api<{ settings: PortalSettings }>(settingsUrl(o, e), { method: 'PUT', body: settings }).then((r) => r.settings),
    onSuccess: (s) => qc.setQueryData(['portal-settings', o, e], s),
  });
}

/** Team actions for the signed-in participant. Every rule is enforced by the server; errors carry its message. */
export function useMyTeam(slug: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['me', 'event', slug] });
  const base = `/me/events/${encodeURIComponent(slug)}/team`;
  return {
    create: useMutation({ mutationFn: (name: string) => api(base, { method: 'POST', body: { name } }), onSuccess: done, onError: done }),
    join: useMutation({ mutationFn: (code: string) => api(`${base}/join`, { method: 'POST', body: { code } }), onSuccess: done }),
    leave: useMutation({ mutationFn: () => api(`${base}/leave`, { method: 'POST' }), onSuccess: done }),
    rename: useMutation({ mutationFn: (name: string) => api(base, { method: 'PATCH', body: { name } }), onSuccess: done }),
    removeMember: useMutation({ mutationFn: (userId: string) => api(`${base}/members/${userId}`, { method: 'DELETE' }), onSuccess: done }),
  };
}
