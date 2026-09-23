import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../common/middleware/authenticate';
import { requirePermission } from '../../common/guards/require-permission';
import { HttpError, handler } from '../../common/utils/http-error';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { eventInOrg, requireEventFeature } from '../events/event-access';
import * as passes from './passes.service';

/** Mounted at /organizations/:orgId/events/:eventId/qr */
export const qrRouter = Router({ mergeParams: true });
qrRouter.use(authenticate, requireEventFeature('qr_enabled'));

const ids = (req: { params: Record<string, string | string[] | undefined> }) => ({
  orgId: req.params.orgId as string,
  eventId: req.params.eventId as string,
  passId: req.params.passId as string,
});

qrRouter.get('/passes', requirePermission(P.QR_GENERATE), eventInOrg, handler(async (req, res) => {
  const q = z.object({
    q: z.string().trim().max(100).optional(),
    status: z.enum(['ACTIVE', 'REVOKED']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  }).parse(req.query);
  res.json(await passes.listPasses(ids(req).eventId, q));
}));

// Registered before /passes/:passId so "generate-approved" isn't read as an id.
qrRouter.post('/passes/generate-approved', requirePermission(P.QR_GENERATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  res.json(await passes.generateForApproved(req.user!.id, orgId, eventId));
}));

qrRouter.post('/passes', requirePermission(P.QR_GENERATE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId } = ids(req);
  const { subjectType, subjectId } = z.object({ subjectType: z.enum(['SUBMISSION', 'RECORD']), subjectId: z.string().max(40) }).parse(req.body);
  const pass = subjectType === 'SUBMISSION'
    ? await passes.ensurePassForSubmission(req.user!.id, orgId, eventId, subjectId)
    : await passes.ensurePassForRecord(req.user!.id, orgId, eventId, subjectId);
  res.status(201).json({ pass: await passes.getPassWithToken(eventId, pass.id) });
}));

// Which pass (if any) a registration / record has, without exposing the token.
qrRouter.get('/subjects/:subjectType/:subjectId', requirePermission(P.QR_GENERATE), eventInOrg, handler(async (req, res) => {
  const { eventId } = ids(req);
  const type = z.enum(['SUBMISSION', 'RECORD']).parse(String(req.params.subjectType).toUpperCase());
  res.json({ pass: await passes.passForSubject(eventId, type, req.params.subjectId as string) });
}));

qrRouter.get('/passes/:passId', requirePermission(P.QR_GENERATE), eventInOrg, handler(async (req, res) => {
  const { eventId, passId } = ids(req);
  res.json({ pass: await passes.getPassWithToken(eventId, passId) });
}));

qrRouter.post('/passes/:passId/revoke', requirePermission(P.QR_REVOKE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, passId } = ids(req);
  await passes.revokePass(req.user!.id, orgId, eventId, passId);
  res.status(204).end();
}));

qrRouter.post('/passes/:passId/regenerate', requirePermission(P.QR_REVOKE), eventInOrg, handler(async (req, res) => {
  const { orgId, eventId, passId } = ids(req);
  const fresh = await passes.regeneratePass(req.user!.id, orgId, eventId, passId);
  if (!fresh) throw HttpError.notFound('Pass not found');
  res.status(201).json({ pass: await passes.getPassWithToken(eventId, fresh.id) });
}));
