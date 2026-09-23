import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

export type Priority = 'NORMAL' | 'IMPORTANT' | 'URGENT';
export type Audience = 'EVERYONE' | 'PARTICIPANTS' | 'VOLUNTEERS' | 'JUDGES' | 'SPEAKERS' | 'SUB_EVENT';

export interface Announcement {
  id: string;
  title: string;
  content: string;
  priority: Priority;
  audience: Audience;
  subEventId: string | null;
  isPublic: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface AnnouncementInput {
  title: string;
  content: string;
  priority: Priority;
  audience: Audience;
  subEventId?: string | null;
  isPublic: boolean;
  expiresAt?: string | null;
}

export const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'EVERYONE', label: 'Everyone' },
  { value: 'PARTICIPANTS', label: 'Participants' },
  { value: 'VOLUNTEERS', label: 'Volunteers' },
  { value: 'JUDGES', label: 'Judges' },
  { value: 'SPEAKERS', label: 'Speakers' },
  { value: 'SUB_EVENT', label: 'A specific sub-event' },
];

export type AnnouncementState = 'draft' | 'scheduled' | 'live' | 'expired';

export function stateOf(a: Announcement, now = new Date()): AnnouncementState {
  if (!a.publishedAt) return 'draft';
  if (new Date(a.publishedAt) > now) return 'scheduled';
  if (a.expiresAt && new Date(a.expiresAt) <= now) return 'expired';
  return 'live';
}

const base = (o: string, e: string) => `/organizations/${o}/events/${e}/announcements`;
const key = (o: string, e: string) => ['announcements', o, e] as const;

export const useAnnouncements = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: key(o, e), queryFn: () => api<{ announcements: Announcement[]; canManage: boolean }>(base(o, e)), enabled });

export function useAnnouncementActions(o: string, e: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: key(o, e) });
  return {
    save: useMutation({
      mutationFn: async ({ id, input, publish }: { id?: string; input: AnnouncementInput; publish?: boolean }) => {
        const saved = id
          ? (await api<{ announcement: Announcement }>(`${base(o, e)}/${id}`, { method: 'PUT', body: input })).announcement
          : (await api<{ announcement: Announcement }>(base(o, e), { method: 'POST', body: input })).announcement;
        if (publish) await api(`${base(o, e)}/${saved.id}/publish`, { method: 'POST', body: {} });
        return saved;
      },
      onSuccess: refresh,
    }),
    publish: useMutation({ mutationFn: ({ id, publishAt }: { id: string; publishAt?: string }) => api(`${base(o, e)}/${id}/publish`, { method: 'POST', body: publishAt ? { publishAt } : {} }), onSuccess: refresh }),
    unpublish: useMutation({ mutationFn: (id: string) => api(`${base(o, e)}/${id}/unpublish`, { method: 'POST' }), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id: string) => api(`${base(o, e)}/${id}`, { method: 'DELETE' }), onSuccess: refresh }),
  };
}
