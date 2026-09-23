import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { HttpError, handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import { templateInputSchema } from './certificate-fields';
import * as certs from './certificates.service';

/** Mounted at /organizations/:orgId/events/:eventId/certificates */
export const certificatesRouter = Router({ mergeParams: true });
certificatesRouter.use(authenticate, requireEventFeature('certificates_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
});

// ---- templates ----
certificatesRouter.get('/templates', requirePermission(P.CERTIFICATE_GENERATE), eventInOrg, handler(async (req, res) => {
  res.json({ templates: await certs.listTemplates(ids(req).eventId) });
}));

certificatesRouter.post('/templates', requirePermission(P.CERTIFICATE_GENERATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const template = await certs.createTemplate(req.user!.id, orgId, eventId, templateInputSchema.parse(req.body));
  res.status(201).json({ template });
}));

certificatesRouter.get('/templates/:templateId', requirePermission(P.CERTIFICATE_GENERATE), eventInOrg, handler(async (req, res) => {
  const { eventId } = ids(req);
  res.json({ template: await certs.getTemplate(eventId, req.params.templateId as string) });
}));

certificatesRouter.put('/templates/:templateId', requirePermission(P.CERTIFICATE_GENERATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const template = await certs.updateTemplate(req.user!.id, orgId, eventId, req.params.templateId as string, templateInputSchema.partial().parse(req.body));
  res.json({ template });
}));

certificatesRouter.delete('/templates/:templateId', requirePermission(P.CERTIFICATE_GENERATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  await certs.deleteTemplate(req.user!.id, orgId, eventId, req.params.templateId as string);
  res.status(204).end();
}));

// ---- eligible recipients ----
const eligibleQuery = z.object({
  templateId: z.string().max(40),
  subjectType: z.enum(['SUBMISSION', 'RECORD']),
  formId: z.string().max(40).optional(),
  collectionId: z.string().max(40).optional(),
});

certificatesRouter.get('/eligible', requirePermission(P.CERTIFICATE_ISSUE), eventInOrg, handler(async (req, res) => {
  const { eventId } = ids(req);
  const q = eligibleQuery.parse(req.query);
  if (q.subjectType === 'SUBMISSION') {
    if (!q.formId) throw HttpError.badRequest('formId is required');
    res.json({ people: await certs.eligibleSubmissions(eventId, q.formId, q.templateId) });
  } else {
    if (!q.collectionId) throw HttpError.badRequest('collectionId is required');
    res.json({ people: await certs.eligibleRecords(eventId, q.collectionId, q.templateId) });
  }
}));

// ---- issuing ----
const issueSchema = z.object({ templateId: z.string().max(40), subjectType: z.enum(['SUBMISSION', 'RECORD']), subjectId: z.string().max(40) });

certificatesRouter.post('/', requirePermission(P.CERTIFICATE_ISSUE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const certificate = await certs.issueCertificate(req.user!.id, orgId, eventId, issueSchema.parse(req.body));
  res.status(201).json({ certificate });
}));

certificatesRouter.post('/bulk', requirePermission(P.CERTIFICATE_ISSUE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const body = z.object({ templateId: z.string().max(40), subjects: z.array(z.object({ subjectType: z.enum(['SUBMISSION', 'RECORD']), subjectId: z.string().max(40) })).min(1).max(500) }).parse(req.body);
  res.json({ results: await certs.bulkIssue(req.user!.id, orgId, eventId, body) });
}));

certificatesRouter.get('/', requirePermission(P.CERTIFICATE_ISSUE), eventInOrg, handler(async (req, res) => {
  const q = z.object({
    templateId: z.string().max(40).optional(), q: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  }).parse(req.query);
  res.json(await certs.listCertificates(ids(req).eventId, q));
}));

certificatesRouter.put('/:certificateId/image', requirePermission(P.CERTIFICATE_ISSUE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const { imageUrl } = z.object({ imageUrl: z.string().max(500) }).parse(req.body);
  const certificate = await certs.setCertificateImage(req.user!.id, orgId, eventId, req.params.certificateId as string, imageUrl);
  res.json({ certificate });
}));

certificatesRouter.post('/:certificateId/revoke', requirePermission(P.CERTIFICATE_ISSUE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  await certs.revokeCertificate(req.user!.id, orgId, eventId, req.params.certificateId as string);
  res.status(204).end();
}));
