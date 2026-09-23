import type { PassSubject, Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { displayName } from '../qr/passes.service';
import { makePublicRef } from '../submissions/submissions.service';
import { certificateFieldsSchema, templateInputSchema, type TemplateInput } from './certificate-fields';

// ---------------------------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------------------------

export const listTemplates = (eventId: string) =>
  prisma.certificateTemplate.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' }, include: { _count: { select: { certificates: true } } } });

async function getTemplate(eventId: string, templateId: string) {
  const t = await prisma.certificateTemplate.findFirst({ where: { id: templateId, eventId } });
  if (!t) throw HttpError.notFound('Template not found');
  return { ...t, fields: certificateFieldsSchema.parse(t.fields) };
}
export { getTemplate };

export async function createTemplate(actorId: string, orgId: string, eventId: string, input: TemplateInput) {
  const t = await prisma.certificateTemplate.create({
    data: { orgId, eventId, name: input.name, backgroundUrl: input.backgroundUrl, orientation: input.orientation, fields: input.fields as Prisma.InputJsonValue, createdById: actorId },
  });
  await audit({ actorId, orgId, eventId, action: 'certificate_template.created', entity: 'certificateTemplate', entityId: t.id, metadata: { name: t.name } });
  return t;
}

export async function updateTemplate(actorId: string, orgId: string, eventId: string, templateId: string, input: Partial<TemplateInput>) {
  await getTemplate(eventId, templateId);
  const { fields, ...rest } = input;
  const t = await prisma.certificateTemplate.update({
    where: { id: templateId }, data: { ...rest, ...(fields ? { fields: certificateFieldsSchema.parse(fields) as Prisma.InputJsonValue } : {}) },
  });
  await audit({ actorId, orgId, eventId, action: 'certificate_template.updated', entity: 'certificateTemplate', entityId: templateId, metadata: { fields: Object.keys(input) } });
  return t;
}

export async function deleteTemplate(actorId: string, orgId: string, eventId: string, templateId: string) {
  const t = await getTemplate(eventId, templateId);
  await prisma.certificateTemplate.delete({ where: { id: templateId } });
  await audit({ actorId, orgId, eventId, action: 'certificate_template.deleted', entity: 'certificateTemplate', entityId: templateId, metadata: { name: t.name } });
}

// ---------------------------------------------------------------------------------------------
// Eligible recipients
// ---------------------------------------------------------------------------------------------

export interface EligiblePerson { subjectId: string; name: string; alreadyIssued: boolean }

/** Approved registrants for a form, each flagged with whether this template already has a certificate for them. */
export async function eligibleSubmissions(eventId: string, formId: string, templateId: string): Promise<EligiblePerson[]> {
  const form = await prisma.form.findFirst({ where: { id: formId, eventId } });
  if (!form) throw HttpError.notFound('Form not found');
  const defFields = (Array.isArray((form.publishedDefinition as { fields?: unknown[] } | null)?.fields)
    ? (form.publishedDefinition as { fields: { key: string; label: string; type: string }[] }).fields
    : (form.definition as { fields: { key: string; label: string; type: string }[] }).fields) ?? [];

  const [submissions, issued] = await Promise.all([
    prisma.formSubmission.findMany({ where: { formId, eventId, status: 'APPROVED' }, select: { id: true, data: true } }),
    prisma.certificate.findMany({ where: { eventId, templateId, subjectType: 'SUBMISSION' }, select: { subjectId: true } }),
  ]);
  const have = new Set(issued.map((c) => c.subjectId));
  return submissions.map((s) => ({ subjectId: s.id, name: displayName(s.data as Record<string, unknown>, defFields), alreadyIssued: have.has(s.id) }));
}

export async function eligibleRecords(eventId: string, collectionId: string, templateId: string): Promise<EligiblePerson[]> {
  const collection = await prisma.collection.findFirst({ where: { id: collectionId, eventId } });
  if (!collection) throw HttpError.notFound('Collection not found');
  const fields = (collection.fields as { key: string; label: string; type: string }[]) ?? [];

  const [records, issued] = await Promise.all([
    prisma.dataRecord.findMany({ where: { collectionId, eventId }, select: { id: true, data: true } }),
    prisma.certificate.findMany({ where: { eventId, templateId, subjectType: 'RECORD' }, select: { subjectId: true } }),
  ]);
  const have = new Set(issued.map((c) => c.subjectId));
  return records.map((r) => ({ subjectId: r.id, name: displayName(r.data as Record<string, unknown>, fields), alreadyIssued: have.has(r.id) }));
}

// ---------------------------------------------------------------------------------------------
// Issuing
// ---------------------------------------------------------------------------------------------

async function subjectExistsAndName(subjectType: PassSubject, subjectId: string, eventId: string): Promise<string> {
  if (subjectType === 'SUBMISSION') {
    const s = await prisma.formSubmission.findFirst({ where: { id: subjectId, eventId } });
    if (!s) throw HttpError.notFound('Registration not found');
    const form = await prisma.form.findUnique({ where: { id: s.formId } });
    const fields = ((form?.publishedDefinition ?? form?.definition) as { fields?: { key: string; label: string; type: string }[] } | null)?.fields ?? [];
    return displayName(s.data as Record<string, unknown>, fields);
  }
  const r = await prisma.dataRecord.findFirst({ where: { id: subjectId, eventId }, include: { collection: { select: { fields: true } } } });
  if (!r) throw HttpError.notFound('Record not found');
  return displayName(r.data as Record<string, unknown>, (r.collection.fields as { key: string; label: string; type: string }[]) ?? []);
}

async function makeVerifyCode(): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const code = makePublicRef();
    const clash = await prisma.certificate.findUnique({ where: { verifyCode: code }, select: { id: true } });
    if (!clash) return code;
    if (attempt > 3) throw new HttpError(500, 'Could not generate a unique code', 'INTERNAL');
  }
}

/** Creates (or returns the existing) certificate row for this template+subject. The image is attached separately once rendered client-side. */
export async function issueCertificate(
  actorId: string, orgId: string, eventId: string, input: { templateId: string; subjectType: PassSubject; subjectId: string },
) {
  const [template, event] = await Promise.all([
    getTemplate(eventId, input.templateId),
    prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { name: true } }),
  ]);
  const existing = await prisma.certificate.findUnique({
    where: { templateId_subjectType_subjectId: { templateId: template.id, subjectType: input.subjectType, subjectId: input.subjectId } },
  });
  if (existing) return existing;

  const recipientName = await subjectExistsAndName(input.subjectType, input.subjectId, eventId);
  const cert = await prisma.certificate.create({
    data: {
      orgId, eventId, templateId: template.id, subjectType: input.subjectType, subjectId: input.subjectId,
      recipientName, eventName: event.name, verifyCode: await makeVerifyCode(), issuedAt: new Date(), issuedById: actorId,
    },
  });
  await audit({ actorId, orgId, eventId, action: 'certificate.issued', entity: 'certificate', entityId: cert.id, metadata: { recipientName, subjectType: input.subjectType } });
  return cert;
}

export async function bulkIssue(
  actorId: string, orgId: string, eventId: string, input: { templateId: string; subjects: { subjectType: PassSubject; subjectId: string }[] },
) {
  const results: { subjectId: string; ok: boolean; certificateId?: string; error?: string }[] = [];
  for (const s of input.subjects.slice(0, 500)) {
    try {
      const cert = await issueCertificate(actorId, orgId, eventId, { templateId: input.templateId, subjectType: s.subjectType, subjectId: s.subjectId });
      results.push({ subjectId: s.subjectId, ok: true, certificateId: cert.id });
    } catch (e) {
      results.push({ subjectId: s.subjectId, ok: false, error: e instanceof HttpError ? e.message : 'Could not issue' });
    }
  }
  return results;
}

const cloudinaryUrl = /^https:\/\/res\.cloudinary\.com\//;

async function getCertificate(eventId: string, certificateId: string) {
  const c = await prisma.certificate.findFirst({ where: { id: certificateId, eventId } });
  if (!c) throw HttpError.notFound('Certificate not found');
  return c;
}

/** The rendered PNG is composited and uploaded client-side; this just records where it landed. */
export async function setCertificateImage(actorId: string, orgId: string, eventId: string, certificateId: string, imageUrl: string) {
  if (!cloudinaryUrl.test(imageUrl)) throw HttpError.badRequest('Upload the image instead of linking to it');
  await getCertificate(eventId, certificateId);
  const c = await prisma.certificate.update({ where: { id: certificateId }, data: { imageUrl } });
  await audit({ actorId, orgId, eventId, action: 'certificate.image_attached', entity: 'certificate', entityId: certificateId });
  return c;
}

export async function revokeCertificate(actorId: string, orgId: string, eventId: string, certificateId: string) {
  const c = await getCertificate(eventId, certificateId);
  if (c.revokedAt) return c;
  const updated = await prisma.certificate.update({ where: { id: certificateId }, data: { revokedAt: new Date(), revokedById: actorId } });
  await audit({ actorId, orgId, eventId, action: 'certificate.revoked', entity: 'certificate', entityId: certificateId, metadata: { recipientName: c.recipientName } });
  return updated;
}

export async function listCertificates(eventId: string, q: { templateId?: string; q?: string; page: number; pageSize: number }) {
  const where: Prisma.CertificateWhereInput = {
    eventId, ...(q.templateId ? { templateId: q.templateId } : {}), ...(q.q ? { recipientName: { contains: q.q, mode: 'insensitive' } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.certificate.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
      select: { id: true, recipientName: true, subjectType: true, imageUrl: true, verifyCode: true, issuedAt: true, revokedAt: true, template: { select: { name: true } } },
    }),
    prisma.certificate.count({ where }),
  ]);
  return { items, total, page: q.page, pageSize: q.pageSize };
}
