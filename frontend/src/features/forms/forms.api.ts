import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { FormDefinition } from './engine/form-definition';

export type FormStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type FormPurpose = 'GENERAL' | 'REGISTRATION' | 'FEEDBACK';
export type SubmissionStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED';

export interface FormSummary {
  id: string;
  name: string;
  description: string | null;
  purpose: FormPurpose;
  status: FormStatus;
  version: number;
  publishedAt: string | null;
  updatedAt: string;
  /** Shareable-link code (null until the link is first turned on) and its settings. */
  publicCode: string | null;
  publicSettings: Partial<FormSharing>;
  _count: { submissions: number };
}

export interface FormSharing {
  enabled: boolean;
  closesAt: string | null;
  limit: number | null;
  uniqueEmail: boolean;
  allowDrafts: boolean;
  note: string;
  portalFor?: ('ATTENDEE' | 'VOLUNTEER' | 'PERFORMER' | 'SPEAKER' | 'JUDGE')[];
  theme: Partial<Record<'primary' | 'secondary' | 'accent' | 'fontHeading' | 'fontBody' | 'radius' | 'mode', string>>;
}

export interface FormDetail extends Omit<FormSummary, '_count'> {
  definition: FormDefinition;
  publishedDefinition: FormDefinition | null;
}

export interface Submission {
  id: string;
  formId: string;
  formVersion: number;
  status: SubmissionStatus;
  participantType?: 'ATTENDEE' | 'VOLUNTEER' | 'PERFORMER' | 'SPEAKER' | 'JUDGE';
  data: Record<string, unknown>;
  metadata: { source?: string } | null;
  submittedAt: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const formKeys = {
  list: (o: string, e: string) => ['forms', o, e] as const,
  detail: (o: string, e: string, f: string) => ['form', o, e, f] as const,
  submissions: (o: string, e: string, f: string) => ['submissions', o, e, f] as const,
};

const base = (o: string, e: string) => `/organizations/${o}/events/${e}/forms`;

export const useForms = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: formKeys.list(o, e), queryFn: () => api<{ forms: FormSummary[] }>(base(o, e)).then((r) => r.forms), enabled });

export const useForm = (o: string, e: string, f: string) =>
  useQuery({ queryKey: formKeys.detail(o, e, f), queryFn: () => api<{ form: FormDetail }>(`${base(o, e)}/${f}`).then((r) => r.form) });

export function useCreateForm(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; description?: string | null; purpose?: FormPurpose; definition?: FormDefinition }) =>
      api<{ form: FormDetail }>(base(o, e), { method: 'POST', body: input }).then((r) => r.form),
    onSuccess: () => qc.invalidateQueries({ queryKey: formKeys.list(o, e) }),
  });
}

export function useSaveForm(o: string, e: string, f: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name?: string; description?: string | null; purpose?: FormPurpose; definition?: FormDefinition }) =>
      api<{ form: FormDetail }>(`${base(o, e)}/${f}`, { method: 'PUT', body: input }).then((r) => r.form),
    onSuccess: (form) => {
      qc.setQueryData(formKeys.detail(o, e, f), form);
      void qc.invalidateQueries({ queryKey: formKeys.list(o, e) });
    },
  });
}

/** publish | unpublish | duplicate */
export function useFormAction(o: string, e: string, f: string, action: 'publish' | 'unpublish' | 'duplicate') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ form: FormDetail }>(`${base(o, e)}/${f}/${action}`, { method: 'POST' }).then((r) => r.form),
    onSuccess: (form) => {
      if (action !== 'duplicate') qc.setQueryData(formKeys.detail(o, e, f), form);
      void qc.invalidateQueries({ queryKey: formKeys.list(o, e) });
    },
  });
}

export function useDeleteForm(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (f: string) => api(`${base(o, e)}/${f}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: formKeys.list(o, e) }),
  });
}

export interface SubmissionQuery { status?: SubmissionStatus; participantType?: NonNullable<Submission['participantType']>; q?: string; page: number }

export const useSubmissions = (o: string, e: string, f: string | undefined, query: SubmissionQuery) =>
  useQuery({
    queryKey: [...formKeys.submissions(o, e, f ?? ''), query],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(query.page), pageSize: '20' });
      if (query.status) p.set('status', query.status);
      if (query.participantType) p.set('participantType', query.participantType);
      if (query.q) p.set('q', query.q);
      return api<Paged<Submission>>(`${base(o, e)}/${f}/submissions?${p}`);
    },
    enabled: Boolean(f),
    placeholderData: keepPreviousData,
  });

export function useSetSubmissionStatus(o: string, e: string, f: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: SubmissionStatus }) =>
      api<{ submission: Submission }>(`${base(o, e)}/${f}/submissions/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: formKeys.submissions(o, e, f) }),
  });
}

export function useSetParticipantType(o: string, e: string, f: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, participantType }: { id: string; participantType: NonNullable<Submission['participantType']> }) =>
      api<{ participantType: string }>(`${base(o, e)}/${f}/submissions/${id}/participant-type`, { method: 'PATCH', body: { participantType } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: formKeys.submissions(o, e, f) }),
  });
}

export function useAddSubmission(o: string, e: string, f: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) => api(`${base(o, e)}/${f}/submissions`, { method: 'POST', body: { data } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: formKeys.submissions(o, e, f) });
      void qc.invalidateQueries({ queryKey: formKeys.list(o, e) });
    },
  });
}

/** Authenticated CSV download (needs the bearer token, so not a plain <a href>). */
export async function downloadCsv(path: string, filename: string): Promise<void> {
  const { getAccessToken } = await import('@/api/client');
  const res = await fetch(`${import.meta.env.VITE_API_URL}${path}`, {
    headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` }, credentials: 'include',
  });
  if (!res.ok) throw new Error('Export failed');
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

export const exportUrl = (o: string, e: string, f: string) => `${base(o, e)}/${f}/submissions/export`;

export function useSaveSharing(o: string, e: string, f: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FormSharing) =>
      api<{ form: { id: string; publicCode: string | null; publicSettings: Partial<FormSharing> } }>(`${base(o, e)}/${f}/sharing`, { method: 'PUT', body: input }).then((r) => r.form),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: formKeys.detail(o, e, f) });
      void qc.invalidateQueries({ queryKey: formKeys.list(o, e) });
    },
  });
}
