import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Paged } from '@/features/forms/forms.api';

export const PLACEHOLDER_KEYS = ['name', 'eventName', 'date', 'orgName'] as const;
export type PlaceholderKey = (typeof PLACEHOLDER_KEYS)[number];

interface FieldBase { id: string; x: number; y: number; fontSize: number; fontFamily: string; color: string; align: 'left' | 'center' | 'right'; bold: boolean }
export type CertificateField = (FieldBase & { kind: 'placeholder'; placeholder: PlaceholderKey }) | (FieldBase & { kind: 'text'; text: string });

export interface CertificateTemplate {
  id: string; name: string; backgroundUrl: string; orientation: 'landscape' | 'portrait'; fields: CertificateField[]; createdAt: string;
}
export interface TemplateSummary { id: string; name: string; backgroundUrl: string; orientation: 'landscape' | 'portrait'; fields: CertificateField[]; createdAt: string; _count: { certificates: number } }

export interface EligiblePerson { subjectId: string; name: string; alreadyIssued: boolean }
export type SubjectType = 'SUBMISSION' | 'RECORD';

export interface IssuedCertificate {
  id: string; recipientName: string; subjectType: SubjectType; imageUrl: string | null; verifyCode: string;
  issuedAt: string | null; revokedAt: string | null; template: { name: string };
}

const base = (o: string, e: string) => `/organizations/${o}/events/${e}/certificates`;
const keys = {
  templates: (o: string, e: string) => ['cert-templates', o, e] as const,
  template: (o: string, e: string, id: string) => ['cert-template', o, e, id] as const,
  list: (o: string, e: string) => ['certificates', o, e] as const,
  eligible: (o: string, e: string, templateId: string, subjectType: SubjectType, sourceId: string) => ['cert-eligible', o, e, templateId, subjectType, sourceId] as const,
};

export const useTemplates = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: keys.templates(o, e), queryFn: () => api<{ templates: TemplateSummary[] }>(`${base(o, e)}/templates`).then((r) => r.templates), enabled });

export const useTemplate = (o: string, e: string, templateId: string) =>
  useQuery({ queryKey: keys.template(o, e, templateId), queryFn: () => api<{ template: CertificateTemplate }>(`${base(o, e)}/templates/${templateId}`).then((r) => r.template) });

export interface TemplateInput { name: string; backgroundUrl: string; orientation: 'landscape' | 'portrait'; fields: CertificateField[] }

export function useCreateTemplate(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TemplateInput) => api<{ template: CertificateTemplate }>(`${base(o, e)}/templates`, { method: 'POST', body: input }).then((r) => r.template),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.templates(o, e) }),
  });
}

export function useSaveTemplate(o: string, e: string, templateId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<TemplateInput>) => api<{ template: CertificateTemplate }>(`${base(o, e)}/templates/${templateId}`, { method: 'PUT', body: input }).then((r) => r.template),
    onSuccess: (t) => { qc.setQueryData(keys.template(o, e, templateId), t); void qc.invalidateQueries({ queryKey: keys.templates(o, e) }); },
  });
}

export function useDeleteTemplate(o: string, e: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (templateId: string) => api(`${base(o, e)}/templates/${templateId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.templates(o, e) }),
  });
}

export const useEligible = (o: string, e: string, templateId: string, subjectType: SubjectType, sourceId: string, enabled: boolean) =>
  useQuery({
    queryKey: keys.eligible(o, e, templateId, subjectType, sourceId),
    queryFn: () => {
      const p = new URLSearchParams({ templateId, subjectType, ...(subjectType === 'SUBMISSION' ? { formId: sourceId } : { collectionId: sourceId }) });
      return api<{ people: EligiblePerson[] }>(`${base(o, e)}/eligible?${p}`).then((r) => r.people);
    },
    enabled,
  });

function useInvalidateIssued(o: string, e: string, templateId?: string) {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: keys.list(o, e) }),
    qc.invalidateQueries({ queryKey: keys.templates(o, e) }),
    ...(templateId ? [qc.invalidateQueries({ queryKey: ['cert-eligible', o, e, templateId] })] : []),
  ]);
}

export function useIssueCertificate(o: string, e: string) {
  const invalidate = useInvalidateIssued(o, e);
  return useMutation({
    mutationFn: (v: { templateId: string; subjectType: SubjectType; subjectId: string }) =>
      api<{ certificate: { id: string } }>(base(o, e), { method: 'POST', body: v }).then((r) => r.certificate),
    onSuccess: invalidate,
  });
}

export function useAttachImage(o: string, e: string) {
  const invalidate = useInvalidateIssued(o, e);
  return useMutation({
    mutationFn: (v: { certificateId: string; imageUrl: string }) => api(`${base(o, e)}/${v.certificateId}/image`, { method: 'PUT', body: { imageUrl: v.imageUrl } }),
    onSuccess: invalidate,
  });
}

export function useRevokeCertificate(o: string, e: string) {
  const invalidate = useInvalidateIssued(o, e);
  return useMutation({ mutationFn: (certificateId: string) => api(`${base(o, e)}/${certificateId}/revoke`, { method: 'POST' }), onSuccess: invalidate });
}

export const useIssuedCertificates = (o: string, e: string, query: { templateId?: string; q: string; page: number }, enabled = true) =>
  useQuery({
    queryKey: [...keys.list(o, e), query],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(query.page), pageSize: '20' });
      if (query.templateId) p.set('templateId', query.templateId);
      if (query.q) p.set('q', query.q);
      return api<Paged<IssuedCertificate>>(`${base(o, e)}?${p}`);
    },
    enabled, placeholderData: keepPreviousData,
  });
