import { formatDateTime } from '@/utils/format';
import type { FormField } from './engine/form-definition';
import { formatCalculated } from './engine/form-engine';
import type { SubmissionStatus } from './forms.api';

export const SUBMISSION_STATUS: Record<SubmissionStatus, { label: string; tone: string }> = {
  DRAFT: { label: 'Draft', tone: 'bg-muted text-muted-foreground' },
  SUBMITTED: { label: 'New', tone: 'bg-info/15 text-info' },
  UNDER_REVIEW: { label: 'In review', tone: 'bg-warning/15 text-warning' },
  APPROVED: { label: 'Approved', tone: 'bg-success/15 text-success' },
  REJECTED: { label: 'Rejected', tone: 'bg-destructive/10 text-destructive' },
  ARCHIVED: { label: 'Archived', tone: 'bg-muted text-muted-foreground' },
};

const optionLabel = (f: FormField, v: unknown) => f.options?.find((o) => o.value === v)?.label ?? String(v);

/** Plain-text rendering of an answer (tables, CSV-like summaries). */
export function answerText(f: FormField, v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  if (Array.isArray(v)) return v.map((x) => optionLabel(f, x)).join(', ');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (f.type === 'datetime') return formatDateTime(String(v)) ?? '';
  if (f.type === 'address' && typeof v === 'object') return Object.values(v as Record<string, string>).filter(Boolean).join(', ');
  if (f.type === 'file' || f.type === 'image') return 'Attachment';
  if (f.type === 'signature') return 'Signed';
  if (f.type === 'password') return '••••••';
  if (f.type === 'calculated') return formatCalculated(f, v);
  if (f.options) return optionLabel(f, v);
  return String(v);
}

/** Rich rendering for detail views (links, images, signatures). */
export function AnswerValue({ field, value }: { field: FormField; value: unknown }) {
  if (value === undefined || value === null || value === '') return <span className="text-muted-foreground">—</span>;
  if (field.type === 'image' && typeof value === 'string') return <img src={value} alt={field.label} className="max-h-40 rounded-lg border" />;
  if (field.type === 'file' && typeof value === 'string') return <a href={value} target="_blank" rel="noreferrer" className="text-primary hover:underline">View file</a>;
  if (field.type === 'signature' && typeof value === 'string') return <img src={value} alt="Signature" className="h-20 rounded-lg border bg-white" />;
  return <span className="whitespace-pre-line">{answerText(field, value)}</span>;
}
