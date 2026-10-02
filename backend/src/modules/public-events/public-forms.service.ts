import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import { formDefinitionSchema, isLayoutType, type FormDefinition } from '../forms/form-definition';
import { readSharing, openState, type Sharing } from '../forms/form-sharing';
import { validateSubmission } from '../forms/form-engine';
import { PUBLIC_REF_PATTERN, SubmissionValidationError, makePublicRef, submissionEmail } from '../submissions/submissions.service';
import { resolveTheme } from '../themes/themes.service';

const PUBLIC_STATUSES = ['PUBLISHED', 'LIVE', 'COMPLETED'];
const DRAFT_TTL_MS = 30 * 86_400_000;
const MAX_DRAFT_BYTES = 450_000;

export class PublicFormError extends HttpError {}

async function loadSharedForm(code: string) {
  const form = await prisma.form.findUnique({
    where: { publicCode: code },
    include: { event: { select: { id: true, orgId: true, name: true, slug: true, status: true, org: { select: { name: true, logoUrl: true, isActive: true } } } } },
  });
  // Off, unpublished, wrong purpose or the event isn't public: indistinguishable from "no such link".
  const sharing = form ? readSharing(form.publicSettings) : null;
  if (!form || !sharing?.enabled || form.status !== 'PUBLISHED' || !form.publishedDefinition || form.purpose !== 'GENERAL'
    || !PUBLIC_STATUSES.includes(form.event.status) || !form.event.org.isActive) throw HttpError.notFound('Form not found');
  const flags = await resolveFeatureFlags({ orgId: form.event.orgId, eventId: form.event.id });
  if (!flags.forms_enabled) throw HttpError.notFound('Form not found');
  return { form, sharing, definition: formDefinitionSchema.parse(form.publishedDefinition) };
}

export async function getPublicForm(code: string) {
  const { form, sharing, definition } = await loadSharedForm(code);
  const base = await resolveTheme({ orgId: form.event.orgId, eventId: form.event.id });
  const state = await openState(form.id, sharing);
  return {
    form: { name: form.name, description: form.description, definition },
    event: { name: form.event.name, slug: form.event.slug },
    organizer: { name: form.event.org.name, logoUrl: form.event.org.logoUrl },
    theme: { ...base, ...sharing.theme },
    note: sharing.note,
    allowDrafts: sharing.allowDrafts,
    state,
  };
}

function emailKey(def: FormDefinition): string | null {
  return def.fields.find((f) => f.type === 'email')?.key ?? null;
}

/**
 * What a half-finished response may keep: known, answerable questions only. Passwords are never stored, calculated
 * values are recomputed, and the whole thing is size-capped — a draft is untrusted input like any other.
 */
function sanitizeDraft(def: FormDefinition, raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of def.fields) {
    if (isLayoutType(f.type) || f.type === 'calculated' || f.type === 'password') continue;
    const v = raw[f.key];
    if (v === undefined || v === null || v === '') continue;
    out[f.key] = v;
  }
  if (Buffer.byteLength(JSON.stringify(out)) > MAX_DRAFT_BYTES) throw new PublicFormError(413, 'That is too much to save', 'DRAFT_TOO_LARGE');
  return out;
}

async function findDraft(formId: string, ref: string) {
  const normalized = ref.trim().toUpperCase();
  if (!PUBLIC_REF_PATTERN.test(normalized)) throw HttpError.notFound('Saved response not found');
  const draft = await prisma.formSubmission.findFirst({ where: { publicRef: normalized, formId, status: 'DRAFT' } });
  if (!draft || Date.now() - draft.updatedAt.getTime() > DRAFT_TTL_MS) throw HttpError.notFound('Saved response not found or expired');
  return draft;
}

export async function saveDraft(code: string, body: { data: Record<string, unknown>; ref?: string; website?: string }) {
  if (body.website) return { ref: 'XXXX-XXXX-XXXX' };
  const { form, sharing, definition } = await loadSharedForm(code);
  if (!sharing.allowDrafts) throw new PublicFormError(409, 'Saving for later is turned off for this form', 'DRAFTS_OFF');
  const data = sanitizeDraft(definition, body.data) as Prisma.InputJsonValue;

  if (body.ref) {
    const draft = await findDraft(form.id, body.ref);
    await prisma.formSubmission.update({ where: { id: draft.id }, data: { data } });
    return { ref: draft.publicRef! };
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const created = await prisma.formSubmission.create({
        data: {
          formId: form.id, eventId: form.eventId, orgId: form.orgId, formVersion: form.version, publicRef: makePublicRef(),
          status: 'DRAFT', data, metadata: { source: 'public-form-draft' },
        },
      });
      return { ref: created.publicRef! };
    } catch (e) {
      if (attempt < 3 && (e as { code?: string }).code === 'P2002') continue;
      throw e;
    }
  }
}

export async function loadDraftData(code: string, ref: string) {
  const { form } = await loadSharedForm(code);
  const draft = await findDraft(form.id, ref);
  return { ref: draft.publicRef!, data: draft.data as Record<string, unknown> };
}

export async function submitPublicForm(code: string, body: { data: Record<string, unknown>; resumeRef?: string; website?: string }, ctx: { userAgent?: string }) {
  // Honeypot: real people never see or fill this field. Pretend it worked so bots learn nothing.
  if (body.website) return { reference: 'XXXX-XXXX-XXXX' };

  const { form, sharing, definition } = await loadSharedForm(code);
  const state = await openState(form.id, sharing);
  if (!state.open) throw new PublicFormError(409, state.reason === 'full' ? 'This form is full' : 'This form is closed', 'FORM_CLOSED');

  const { data, errors } = validateSubmission(definition, body.data);
  if (Object.keys(errors).length) throw new SubmissionValidationError(errors);

  await assertUniqueEmail(form.id, sharing, definition, data);
  const meta = { source: 'public-form', userAgent: (ctx.userAgent ?? '').slice(0, 200) } as Prisma.InputJsonValue;

  // Links the response to an account by email and records what the person is at the event (volunteer, performer, ...).
  const identity = { emailNormalized: submissionEmail(definition, data), participantType: definition.participantType ?? ('ATTENDEE' as const) };
  let submission;
  if (body.resumeRef) {
    const draft = await findDraft(form.id, body.resumeRef);
    submission = await prisma.formSubmission.update({
      where: { id: draft.id },
      data: { status: 'SUBMITTED', data: data as Prisma.InputJsonValue, formVersion: form.version, metadata: meta, submittedAt: new Date(), ...identity },
    });
  } else {
    submission = await createShared(form.id, form.eventId, form.orgId, form.version, data, meta, identity);
  }
  await audit({ orgId: form.orgId, eventId: form.eventId, action: 'form.response_received', entity: 'submission', entityId: submission.id, metadata: { source: 'public-form', formId: form.id } });
  return { reference: submission.publicRef! };
}

async function assertUniqueEmail(formId: string, sharing: Sharing, def: FormDefinition, data: Record<string, unknown>) {
  const key = sharing.uniqueEmail ? emailKey(def) : null;
  const email = key && typeof data[key] === 'string' ? (data[key] as string).toLowerCase() : null;
  if (!key || !email) return;
  const dup = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "FormSubmission"
    WHERE "formId" = ${formId} AND lower(data ->> ${key}) = ${email} AND status NOT IN ('REJECTED', 'ARCHIVED', 'DRAFT') LIMIT 1`;
  // Generic on purpose: the reference code is the secret, so it is never echoed back.
  if (dup.length) throw new PublicFormError(409, 'This email address has already responded', 'ALREADY_RESPONDED');
}

async function createShared(formId: string, eventId: string, orgId: string, version: number, data: Record<string, unknown>, metadata: Prisma.InputJsonValue, identity: { emailNormalized: string | null; participantType: 'ATTENDEE' | 'VOLUNTEER' | 'PERFORMER' | 'SPEAKER' | 'JUDGE' }) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.formSubmission.create({
        data: { formId, eventId, orgId, formVersion: version, publicRef: makePublicRef(), status: 'SUBMITTED', data: data as Prisma.InputJsonValue, metadata, ...identity },
      });
    } catch (e) {
      if (attempt < 3 && (e as { code?: string }).code === 'P2002') continue;
      throw e;
    }
  }
}

/** Signed uploads are only issued while the shared form is open and actually has an upload question. */
export async function sharedFormUploadFolder(code: string): Promise<string> {
  const { form, sharing, definition } = await loadSharedForm(code);
  const state = await openState(form.id, sharing);
  if (!state.open || !definition.fields.some((f) => f.type === 'file' || f.type === 'image')) throw HttpError.forbidden('Uploads are not available');
  return `event-karwalo/public/${form.eventId}`;
}
