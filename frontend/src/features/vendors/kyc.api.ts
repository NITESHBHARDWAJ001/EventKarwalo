import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiBlob, apiForm } from '@/api/client';

/** Vendor verification: who is behind the business. Filled in by the vendor, decided by a platform admin. */

export type KycStatus = 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED';
export type KycEntity = 'INDIVIDUAL' | 'PROPRIETORSHIP' | 'PARTNERSHIP' | 'COMPANY';
export type KycDocKind = 'PAN_CARD' | 'ADDRESS_PROOF' | 'BUSINESS_PROOF' | 'GST_CERTIFICATE' | 'BANK_PROOF';

export const ENTITY_OPTIONS: { id: KycEntity; label: string; hint: string }[] = [
  { id: 'INDIVIDUAL', label: 'Individual', hint: 'You work on your own, with no business registration.' },
  { id: 'PROPRIETORSHIP', label: 'Proprietorship', hint: 'A business in your name, such as a shop or studio.' },
  { id: 'PARTNERSHIP', label: 'Partnership firm', hint: 'A firm with two or more partners.' },
  { id: 'COMPANY', label: 'Company or LLP', hint: 'A registered private limited company or LLP.' },
];
export const DOC_LABEL: Record<KycDocKind, string> = {
  PAN_CARD: 'PAN card', ADDRESS_PROOF: 'Address proof', BUSINESS_PROOF: 'Business registration', GST_CERTIFICATE: 'GST certificate', BANK_PROOF: 'Cancelled cheque or bank proof',
};
export const DOC_HINT: Record<KycDocKind, string> = {
  PAN_CARD: 'A clear photo or scan of the PAN card of the person or business named above.',
  ADDRESS_PROOF: 'Aadhaar, electricity bill, rent agreement or similar, showing the address above. Hide the first 8 digits of an Aadhaar number if you like.',
  BUSINESS_PROOF: 'Partnership deed, certificate of incorporation or LLP agreement.',
  GST_CERTIFICATE: 'Needed because you gave a GSTIN.',
  BANK_PROOF: 'A cancelled cheque or the first page of a bank passbook.',
};
export const MAX_DOC_BYTES = 3 * 1024 * 1024;

export interface KycDoc { id: string; kind: KycDocKind; fileName: string; mimeType: string; sizeBytes: number; createdAt: string }
export interface KycDetails {
  entityType: KycEntity | null; legalName: string | null; panHint: string | null; gstin: string | null; addressLine: string | null; city: string | null; state: string | null; pinCode: string | null;
  contactName: string | null; contactPhone: string | null; contactEmail: string | null; submittedAt: string | null; reviewedAt: string | null; reviewNote: string | null; documents: KycDoc[];
}
export interface KycView { required: boolean; status: KycStatus; editable: boolean; missing: string[]; requiredDocs: KycDocKind[]; kyc: KycDetails | null }

export interface KycInput {
  entityType?: KycEntity | null; legalName?: string | null; pan?: string | null; gstin?: string | null; addressLine?: string | null; city?: string | null; state?: string | null; pinCode?: string | null;
  contactName?: string | null; contactPhone?: string | null; contactEmail?: string | null;
}

const KEY = ['kyc'];
export const useMyKyc = () => useQuery({ queryKey: [...KEY, 'mine'], queryFn: () => api<KycView>('/vendors/me/kyc') });

function useKycMutation<T>(fn: (i: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { void qc.invalidateQueries({ queryKey: KEY }); void qc.invalidateQueries({ queryKey: ['quote-rules'] }); void qc.invalidateQueries({ queryKey: ['requests'] }); } });
}
export const useSaveKyc = () => useKycMutation((i: KycInput) => api<KycView>('/vendors/me/kyc', { method: 'PUT', body: i }));
export const useSubmitKyc = () => useKycMutation(() => api<KycView>('/vendors/me/kyc/submit', { method: 'POST' }));
export const useUploadKycDoc = () => useKycMutation((i: { kind: KycDocKind; file: File }) => {
  const form = new FormData();
  form.append('kind', i.kind);
  form.append('file', i.file);
  return apiForm<{ document: KycDoc }>('/vendors/me/kyc/documents', form);
});
export const useRemoveKycDoc = () => useKycMutation((id: string) => api(`/vendors/me/kyc/documents/${id}`, { method: 'DELETE' }));

/** Opens a stored document in a new tab. It is fetched with the person's sign-in, never from a public address. */
export async function openKycDocument(path: string) {
  const blob = await apiBlob(path);
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ------------------------------------------------------------------ platform admin

export interface KycQueueItem { vendorId: string; status: KycStatus; entityType: KycEntity | null; legalName: string | null; submittedAt: string | null; reviewedAt: string | null; businessName: string; slug: string; owner: string; documents: number }
export interface KycAdminDetail {
  vendorId: string; status: KycStatus; businessName: string; slug: string; owner: { name: string; email: string };
  entityType: KycEntity | null; legalName: string | null; pan: string | null; gstin: string | null; addressLine: string | null; city: string | null; state: string | null; pinCode: string | null;
  contactName: string | null; contactPhone: string | null; contactEmail: string | null; submittedAt: string | null; reviewedAt: string | null; reviewNote: string | null;
  documents: KycDoc[]; payout: { method: 'UPI' | 'BANK'; holderName: string; hint: string } | null; requiredDocs: KycDocKind[];
}
export const useKycQueue = (status: string) => useQuery({
  queryKey: ['marketplace-admin', 'kyc', status],
  queryFn: () => api<{ items: KycQueueItem[] }>(`/platform/marketplace/kyc${status ? `?status=${status}` : ''}`).then((r) => r.items),
});
export const useKycAdminDetail = (vendorId: string | null) => useQuery({
  queryKey: ['marketplace-admin', 'kyc-detail', vendorId], enabled: !!vendorId, gcTime: 0,
  queryFn: () => api<KycAdminDetail>(`/platform/marketplace/kyc/${vendorId}`),
});
export const useDecideKyc = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (i: { vendorId: string; decision: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES'; note?: string }) => api(`/platform/marketplace/kyc/${i.vendorId}/decision`, { method: 'POST', body: { decision: i.decision, note: i.note || null } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['marketplace-admin'] }); },
  });
};

export const KYC_STATUS: Record<KycStatus, { label: string; cls: string }> = {
  NOT_STARTED: { label: 'Not started', cls: 'bg-muted text-muted-foreground' },
  DRAFT: { label: 'Draft', cls: 'bg-muted text-muted-foreground' },
  SUBMITTED: { label: 'In review', cls: 'bg-warning/15 text-warning' },
  APPROVED: { label: 'Verified', cls: 'bg-success/15 text-success' },
  REJECTED: { label: 'Not approved', cls: 'bg-destructive/10 text-destructive' },
  CHANGES_REQUESTED: { label: 'Changes needed', cls: 'bg-warning/15 text-warning' },
};
