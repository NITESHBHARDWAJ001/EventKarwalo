import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../common/guards/require-permission';
import { HttpError, handler } from '../../common/utils/http-error';
import { prisma } from '../../database/prisma';
import { PERMISSIONS as P } from '../permissions/permission-keys';
import { closeRequestAsAdmin, adminContext, adminList, adminResolve, resolveSchema } from '../reports/reports.service';
import { loadVendor } from '../vendors/public-vendors.service';
import { revealForPayout } from '../vendors/payout-account.service';
import * as kyc from '../kyc/kyc.service';
import { sendFile } from '../kyc/kyc.routes';

/** More platform-admin tools for the marketplace. Mounted inside the admin router, which already requires a signed-in person. */
export const adminExtrasRouter = Router();
const manage = requirePermission(P.PLATFORM_MANAGE);

// See a vendor's page exactly as the public would, before deciding to approve it.
adminExtrasRouter.get('/vendors/:vendorId/preview', manage, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await loadVendor({ id: req.params.vendorId as string }));
}));

// The full payout details for one payout, only when about to send it. Each look is audited.
adminExtrasRouter.get('/payouts/:payoutId/account', manage, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await revealForPayout(req.user!.id, req.params.payoutId as string));
}));

// Requests: oversight, and removing ones that break the rules.
adminExtrasRouter.get('/requests', manage, handler(async (req, res) => {
  const q = z.object({ status: z.enum(['OPEN', 'AWARDED', 'CLOSED', 'EXPIRED']).optional(), q: z.string().trim().max(80).optional() }).parse(req.query);
  const rows = await prisma.serviceRequirement.findMany({
    where: { ...(q.status ? { status: q.status } : {}), ...(q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { poster: { name: { contains: q.q, mode: 'insensitive' } } }] } : {}) },
    orderBy: { createdAt: 'desc' }, take: 200,
    select: { id: true, title: true, status: true, pinCode: true, city: true, eventDate: true, biddingEndsAt: true, createdAt: true, budgetMin: true, budgetMax: true, category: { select: { name: true } }, poster: { select: { name: true } }, _count: { select: { bids: true } } },
  });
  res.json({ requests: rows.map(({ _count, poster, category, ...r }) => ({ ...r, category: category.name, poster: poster.name, bids: _count.bids })) });
}));
adminExtrasRouter.post('/requests/:id/close', manage, handler(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3, 'Say why, so the poster can be told').max(500) }).parse(req.body);
  await closeRequestAsAdmin(req.user!.id, req.params.id as string, reason);
  res.status(204).end();
}));

// Reports.
adminExtrasRouter.get('/reports', manage, handler(async (req, res) => { res.json(await adminList(z.enum(['OPEN', 'RESOLVED', 'DISMISSED']).optional().parse(req.query.status))); }));
adminExtrasRouter.get('/reports/:id/context', manage, handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await adminContext(req.params.id as string)); }));
adminExtrasRouter.post('/reports/:id/resolve', manage, handler(async (req, res) => { await adminResolve(req.user!.id, req.params.id as string, resolveSchema.parse(req.body)); res.status(204).end(); }));

// Vendor verification (KYC): the queue, one submission in full, its documents, and the decision.
adminExtrasRouter.get('/kyc', manage, handler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await kyc.adminList(z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED']).optional().parse(req.query.status)));
}));
adminExtrasRouter.get('/kyc/:vendorId', manage, handler(async (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(await kyc.adminDetail(req.user!.id, req.params.vendorId as string)); }));
adminExtrasRouter.get('/kyc/:vendorId/documents/:docId', manage, handler(async (req, res) => { sendFile(res, await kyc.adminDocument(req.user!.id, req.params.vendorId as string, req.params.docId as string)); }));
adminExtrasRouter.post('/kyc/:vendorId/decision', manage, handler(async (req, res) => { await kyc.adminDecide(req.user!.id, req.params.vendorId as string, kyc.decisionSchema.parse(req.body)); res.status(204).end(); }));

export const notFound = () => HttpError.notFound();
