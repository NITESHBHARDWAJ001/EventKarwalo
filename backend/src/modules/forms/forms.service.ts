import type { FormPurpose, Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { emptyDefinition, formDefinitionSchema, type FormDefinition } from './form-definition';

export async function getFormInEvent(eventId: string, formId: string) {
  const form = await prisma.form.findFirst({ where: { id: formId, eventId } });
  if (!form) throw HttpError.notFound('Form not found');
  return form;
}

export const listForms = (eventId: string) =>
  prisma.form.findMany({
    where: { eventId },
    select: {
      id: true, name: true, description: true, purpose: true, status: true, version: true, publishedAt: true, updatedAt: true,
      publicCode: true, publicSettings: true,
      _count: { select: { submissions: { where: { status: { not: 'DRAFT' } } } } },
    },
    orderBy: { createdAt: 'asc' },
  });

interface CreateFormInput {
  name: string;
  description?: string | null;
  purpose?: FormPurpose;
  definition?: unknown;
}

export async function createForm(actorId: string, orgId: string, eventId: string, input: CreateFormInput) {
  const definition = input.definition ? formDefinitionSchema.parse(input.definition) : emptyDefinition();
  const form = await prisma.form.create({
    data: {
      orgId, eventId, name: input.name, description: input.description ?? null, purpose: input.purpose ?? 'GENERAL',
      definition: definition as Prisma.InputJsonValue, createdById: actorId,
    },
  });
  await audit({ actorId, orgId, eventId, action: 'form.created', entity: 'form', entityId: form.id, metadata: { name: form.name } });
  return form;
}

export async function updateForm(
  actorId: string, orgId: string, eventId: string, formId: string,
  input: { name?: string; description?: string | null; purpose?: FormPurpose; definition?: unknown },
) {
  await getFormInEvent(eventId, formId);
  const { definition, ...rest } = input;
  const form = await prisma.form.update({
    where: { id: formId },
    data: { ...rest, ...(definition !== undefined ? { definition: formDefinitionSchema.parse(definition) as Prisma.InputJsonValue } : {}) },
  });
  await audit({ actorId, orgId, eventId, action: 'form.updated', entity: 'form', entityId: formId, metadata: { fields: Object.keys(input) } });
  return form;
}

export async function publishForm(actorId: string, orgId: string, eventId: string, formId: string) {
  const form = await getFormInEvent(eventId, formId);
  const definition = formDefinitionSchema.parse(form.definition);
  if (!definition.fields.some((f) => f.type !== 'section' && f.type !== 'info')) {
    throw HttpError.badRequest('Add at least one question before publishing');
  }
  const updated = await prisma.form.update({
    where: { id: formId },
    data: { status: 'PUBLISHED', publishedDefinition: definition as Prisma.InputJsonValue, version: { increment: 1 }, publishedAt: new Date() },
  });
  await audit({ actorId, orgId, eventId, action: 'form.published', entity: 'form', entityId: formId, metadata: { version: updated.version } });
  return updated;
}

export async function unpublishForm(actorId: string, orgId: string, eventId: string, formId: string) {
  await getFormInEvent(eventId, formId);
  const form = await prisma.form.update({ where: { id: formId }, data: { status: 'DRAFT' } });
  await audit({ actorId, orgId, eventId, action: 'form.unpublished', entity: 'form', entityId: formId });
  return form;
}

export async function duplicateForm(actorId: string, orgId: string, eventId: string, formId: string) {
  const src = await getFormInEvent(eventId, formId);
  const copy = await prisma.form.create({
    data: {
      orgId, eventId, name: `${src.name} (copy)`, description: src.description, purpose: src.purpose,
      definition: src.definition as Prisma.InputJsonValue, createdById: actorId,
    },
  });
  await audit({ actorId, orgId, eventId, action: 'form.created', entity: 'form', entityId: copy.id, metadata: { duplicatedFrom: formId } });
  return copy;
}

export async function deleteForm(actorId: string, orgId: string, eventId: string, formId: string) {
  const form = await getFormInEvent(eventId, formId);
  await prisma.form.delete({ where: { id: formId } });
  await audit({ actorId, orgId, eventId, action: 'form.deleted', entity: 'form', entityId: formId, metadata: { name: form.name } });
}

export type { FormDefinition };
