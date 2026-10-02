import crypto from 'node:crypto';
import { Prisma, type SubmissionStatus } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { toCsv } from '../../common/utils/csv';
import { audit } from '../audit/audit.service';
import { formDefinitionSchema, isLayoutType, type FormDefinition } from '../forms/form-definition';
import { validateSubmission } from '../forms/form-engine';
import { getFormInEvent } from '../forms/forms.service';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import { ensurePassForSubmission, revokePassesFor } from '../qr/passes.service';

// Crockford base32 (no I, L, O, U): easy to read out loud and type. 12 chars = 60 bits, i.e. unguessable.
const REF_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const PUBLIC_REF_PATTERN = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

export function makePublicRef(): string {
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => REF_ALPHABET[b % 32]!).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export class SubmissionValidationError extends HttpError {
  constructor(public readonly fieldErrors: Record<string, string>) {
    super(422, 'Some answers need attention', 'SUBMISSION_INVALID', fieldErrors);
  }
}

/**
 * The single entry point for creating a submission. Staff manual entry uses it today;
 * the public registration endpoint (Phase 6) will call the same function.
 */
/** The lower-cased answer to the form's first email question: what links a registration to an account. */
export function submissionEmail(definition: FormDefinition, data: Record<string, unknown>): string | null {
  const field = definition.fields.find((f) => f.type === 'email');
  const raw = field ? data[field.key] : null;
  return typeof raw === 'string' && raw.trim() ? raw.trim().toLowerCase() : null;
}

export async function createSubmission(opts: {
  eventId: string;
  formId: string;
  data: Record<string, unknown>;
  submittedById?: string | null;
  metadata?: Prisma.InputJsonValue;
}) {
  const form = await getFormInEvent(opts.eventId, opts.formId);
  if (!form.publishedDefinition) throw HttpError.badRequest('Publish the form before collecting responses');
  const definition = formDefinitionSchema.parse(form.publishedDefinition);

  const { data, errors } = validateSubmission(definition, opts.data);
  if (Object.keys(errors).length) throw new SubmissionValidationError(errors);

  const emailNormalized = submissionEmail(definition, data);

  // The reference is random; on the (astronomically unlikely) collision, try again.
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.formSubmission.create({
        data: {
          formId: form.id, eventId: form.eventId, orgId: form.orgId, formVersion: form.version, publicRef: makePublicRef(),
          submittedById: opts.submittedById ?? null, emailNormalized, participantType: definition.participantType ?? 'ATTENDEE', status: 'SUBMITTED',
          data: data as Prisma.InputJsonValue, metadata: opts.metadata,
        },
      });
    } catch (e) {
      if (attempt < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
      throw e;
    }
  }
}

export interface SubmissionQuery {
  status?: SubmissionStatus;
  participantType?: 'ATTENDEE' | 'VOLUNTEER' | 'PERFORMER' | 'SPEAKER' | 'JUDGE';
  q?: string;
  page: number;
  pageSize: number;
}

export async function listSubmissions(eventId: string, formId: string, query: SubmissionQuery) {
  const conditions: Prisma.Sql[] = [Prisma.sql`"formId" = ${formId}`, Prisma.sql`"eventId" = ${eventId}`];
  // Half-finished, saved-for-later responses aren't responses yet: only listed when asked for by name.
  if (query.status) conditions.push(Prisma.sql`status = ${query.status}::"SubmissionStatus"`);
  else conditions.push(Prisma.sql`status <> 'DRAFT'`);
  if (query.participantType) conditions.push(Prisma.sql`"participantType" = ${query.participantType}::"ParticipantType"`);
  if (query.q) conditions.push(Prisma.sql`data::text ILIKE ${'%' + query.q.replace(/[%_\\]/g, '\\$&') + '%'}`);
  const where = Prisma.join(conditions, ' AND ');

  const [rows, count] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "FormSubmission" WHERE ${where}
      ORDER BY "submittedAt" DESC LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`,
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "FormSubmission" WHERE ${where}`,
  ]);

  const ids = rows.map((r) => r.id);
  const items = await prisma.formSubmission.findMany({ where: { id: { in: ids } } });
  items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return { items, total: Number(count[0]?.n ?? 0), page: query.page, pageSize: query.pageSize };
}

export async function getSubmission(eventId: string, formId: string, submissionId: string) {
  const s = await prisma.formSubmission.findFirst({ where: { id: submissionId, formId, eventId } });
  if (!s) throw HttpError.notFound('Submission not found');
  return s;
}

/** Statuses that need a dedicated permission (registration.approve / registration.reject). */
export const GATED_STATUSES: Partial<Record<SubmissionStatus, 'approve' | 'reject'>> = { APPROVED: 'approve', REJECTED: 'reject' };

export async function updateSubmissionStatus(
  actorId: string, orgId: string, eventId: string, formId: string, submissionId: string, status: SubmissionStatus,
) {
  const before = await getSubmission(eventId, formId, submissionId);
  if (before.status === status) return before;
  const updated = await prisma.formSubmission.update({ where: { id: submissionId }, data: { status } });
  await audit({
    actorId, orgId, eventId, action: `submission.${status.toLowerCase()}`, entity: 'submission', entityId: submissionId,
    metadata: { from: before.status, to: status, formId },
  });
  // Approval issues the QR pass; anything else that stops being 'approved' must invalidate it straight away.
  if (status === 'APPROVED') {
    if ((await resolveFeatureFlags({ orgId, eventId })).qr_enabled) await ensurePassForSubmission(actorId, orgId, eventId, submissionId);
  } else if (before.status === 'APPROVED') {
    await revokePassesFor('SUBMISSION', submissionId, actorId);
  }
  return updated;
}

function displayValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.join('; ');
  if (v && typeof v === 'object') return Object.values(v as Record<string, unknown>).filter(Boolean).join(', ');
  return v;
}

export async function exportSubmissionsCsv(eventId: string, formId: string): Promise<string> {
  const form = await getFormInEvent(eventId, formId);
  const def = formDefinitionSchema.parse(form.publishedDefinition ?? form.definition);
  const fields = def.fields.filter((f) => !isLayoutType(f.type) && f.type !== 'password' && f.type !== 'signature');
  const subs = await prisma.formSubmission.findMany({ where: { formId, eventId, status: { not: 'DRAFT' } }, orderBy: { submittedAt: 'asc' }, take: 50_000 });

  return toCsv(
    ['Submission ID', 'Submitted at', 'Status', ...fields.map((f) => f.label || f.key)],
    subs.map((s) => {
      const data = s.data as Record<string, unknown>;
      return [s.id, s.submittedAt.toISOString(), s.status, ...fields.map((f) => displayValue(data[f.key]))];
    }),
  );
}
