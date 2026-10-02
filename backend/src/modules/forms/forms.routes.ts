import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { HttpError, handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { authorize } from '../rbac/rbac.service';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import * as forms from './forms.service';
import { updateSharing } from './form-sharing';
import * as subs from '../submissions/submissions.service';
import * as portal from '../portal/portal.service';

/** Mounted at /organizations/:orgId/events/:eventId/forms */
export const formsRouter = Router({ mergeParams: true });
formsRouter.use(authenticate, requireEventFeature('forms_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  formId: req.params.formId as string,
  submissionId: req.params.submissionId as string,
});

const purposeSchema = z.enum(['GENERAL', 'REGISTRATION', 'FEEDBACK']);
const createFormSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullish(),
  purpose: purposeSchema.optional(),
  definition: z.unknown().optional(),
});
const updateFormSchema = createFormSchema.partial();

// ---- forms ----
formsRouter.get('/', requirePermission(P.FORM_VIEW), eventInOrg, handler(async (req, res) => {
  res.json({ forms: await forms.listForms(ids(req).eventId) });
}));

formsRouter.post('/', requirePermission(P.FORM_CREATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.status(201).json({ form: await forms.createForm(req.user!.id, orgId, eventId, createFormSchema.parse(req.body)) });
}));

formsRouter.get('/:formId', requirePermission(P.FORM_VIEW), eventInOrg, handler(async (req, res) => {
  const { eventId, formId } = ids(req);
  res.json({ form: await forms.getFormInEvent(eventId, formId) });
}));

formsRouter.put('/:formId', requirePermission(P.FORM_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId } = ids(req);
  res.json({ form: await forms.updateForm(req.user!.id, orgId, eventId, formId, updateFormSchema.parse(req.body)) });
}));

formsRouter.delete('/:formId', requirePermission(P.FORM_DELETE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId } = ids(req);
  await forms.deleteForm(req.user!.id, orgId, eventId, formId);
  res.status(204).end();
}));

formsRouter.post('/:formId/publish', requirePermission(P.FORM_PUBLISH), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId } = ids(req);
  res.json({ form: await forms.publishForm(req.user!.id, orgId, eventId, formId) });
}));

formsRouter.post('/:formId/unpublish', requirePermission(P.FORM_PUBLISH), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId } = ids(req);
  res.json({ form: await forms.unpublishForm(req.user!.id, orgId, eventId, formId) });
}));

formsRouter.post('/:formId/duplicate', requirePermission(P.FORM_CREATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId } = ids(req);
  res.status(201).json({ form: await forms.duplicateForm(req.user!.id, orgId, eventId, formId) });
}));

formsRouter.put('/:formId/sharing', requirePermission(P.FORM_PUBLISH), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId } = ids(req);
  const form = await updateSharing(req.user!.id, orgId, eventId, formId, req.body);
  res.json({ form: { id: form.id, publicCode: form.publicCode, publicSettings: form.publicSettings } });
}));

// ---- submissions ----
const listQuerySchema = z.object({
  status: z.enum(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED']).optional(),
  q: z.string().trim().max(100).optional(),
  participantType: z.enum(['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

formsRouter.get('/:formId/submissions', requirePermission(P.SUBMISSION_VIEW), eventInOrg, handler(async (req, res) => {
  const { eventId, formId } = ids(req);
  await forms.getFormInEvent(eventId, formId);
  res.json(await subs.listSubmissions(eventId, formId, listQuerySchema.parse(req.query)));
}));

// Registered before /:submissionId so "export" isn't treated as an id.
formsRouter.get('/:formId/submissions/export', requirePermission(P.SUBMISSION_EXPORT), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId } = ids(req);
  const csv = await subs.exportSubmissionsCsv(eventId, formId);
  const { audit } = await import('../audit/audit.service');
  await audit({ actorId: req.user!.id, orgId, eventId, action: 'submission.exported', entity: 'form', entityId: formId });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="responses-${formId}.csv"`);
  res.send('﻿' + csv); // BOM so Excel reads UTF-8
}));

formsRouter.post('/:formId/submissions', requirePermission(P.SUBMISSION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { eventId, formId } = ids(req);
  const { data } = z.object({ data: z.record(z.string(), z.unknown()) }).parse(req.body);
  const submission = await subs.createSubmission({
    eventId, formId, data, submittedById: null, metadata: { source: 'staff', enteredBy: req.user!.id },
  });
  res.status(201).json({ submission });
}));

formsRouter.get('/:formId/submissions/:submissionId', requirePermission(P.SUBMISSION_VIEW), eventInOrg, handler(async (req, res) => {
  const { eventId, formId, submissionId } = ids(req);
  res.json({ submission: await subs.getSubmission(eventId, formId, submissionId) });
}));

formsRouter.patch('/:formId/submissions/:submissionId/participant-type', requirePermission(P.SUBMISSION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId, submissionId } = ids(req);
  res.json(await portal.setParticipantType(req.user!.id, orgId, eventId, formId, submissionId, (req.body as { participantType?: unknown }).participantType));
}));

formsRouter.patch('/:formId/submissions/:submissionId/status', requirePermission(P.SUBMISSION_UPDATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, formId, submissionId } = ids(req);
  const { status } = z.object({ status: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED', 'SUBMITTED']) }).parse(req.body);

  // Approving / rejecting are separate permissions from generally editing submissions.
  const gate = subs.GATED_STATUSES[status];
  if (gate) {
    const perm = gate === 'approve' ? P.REGISTRATION_APPROVE : P.REGISTRATION_REJECT;
    if (!(await authorize(req.user!.id, perm, { orgId, eventId })).allowed) throw HttpError.forbidden();
  }
  res.json({ submission: await subs.updateSubmissionStatus(req.user!.id, orgId, eventId, formId, submissionId, status) });
}));
