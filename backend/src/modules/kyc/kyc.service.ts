import type { KycDocKind, KycEntity, KycStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { decryptBytes, decryptText, encryptBytes, encryptText, encryptionReady } from '../../common/utils/crypto';
import { audit } from '../audit/audit.service';
import { notify, notifyMany, platformAdminIds } from '../notifications/notifications.service';
import { hasPayoutAccount } from '../vendors/payout-account.service';
import { getRules } from '../marketplace/marketplace-rules';

/*
 * Vendor KYC: who is behind a business. A vendor fills in their details, uploads proof, and an admin approves, rejects or asks for changes.
 * The PAN is encrypted; documents are encrypted in the database and only ever served to the vendor and to platform admins.
 */

export const MAX_DOC_BYTES = 3 * 1024 * 1024;
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

export const ENTITY_LABEL: Record<KycEntity, string> = { INDIVIDUAL: 'Individual', PROPRIETORSHIP: 'Proprietorship', PARTNERSHIP: 'Partnership firm', COMPANY: 'Company or LLP' };
export const DOC_LABEL: Record<KycDocKind, string> = {
  PAN_CARD: 'PAN card', ADDRESS_PROOF: 'Address proof', BUSINESS_PROOF: 'Business registration', GST_CERTIFICATE: 'GST certificate', BANK_PROOF: 'Cancelled cheque or bank proof',
};

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The proof each kind of business has to upload. GST is asked for only if they give a GSTIN. */
export function requiredDocs(entity: KycEntity | null, hasGstin: boolean): KycDocKind[] {
  const base: KycDocKind[] = entity === 'PARTNERSHIP' || entity === 'COMPANY' ? ['PAN_CARD', 'BUSINESS_PROOF', 'ADDRESS_PROOF'] : ['PAN_CARD', 'ADDRESS_PROOF'];
  return hasGstin ? [...base, 'GST_CERTIFICATE'] : base;
}

const clean = (max: number) => z.string().trim().max(max);
export const kycInputSchema = z.object({
  entityType: z.enum(['INDIVIDUAL', 'PROPRIETORSHIP', 'PARTNERSHIP', 'COMPANY']).nullable().optional(),
  legalName: clean(120).nullable().optional(),
  pan: z.string().trim().toUpperCase().max(10).nullable().optional(),
  gstin: z.string().trim().toUpperCase().max(15).nullable().optional(),
  addressLine: clean(200).nullable().optional(),
  city: clean(60).nullable().optional(),
  state: clean(60).nullable().optional(),
  pinCode: z.string().trim().max(6).nullable().optional(),
  contactName: clean(80).nullable().optional(),
  contactPhone: z.string().trim().max(15).nullable().optional(),
  contactEmail: z.string().trim().toLowerCase().max(120).nullable().optional(),
});

const mask = (pan: string) => `${pan.slice(0, 2)}${'X'.repeat(6)}${pan.slice(-2)}`;
const EDITABLE: KycStatus[] = ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'];

async function vendorOf(userId: string) {
  const v = await prisma.vendorProfile.findUnique({ where: { ownerId: userId }, select: { id: true, businessName: true } });
  if (!v) throw HttpError.notFound('You do not have a vendor profile yet');
  return v;
}

const DOC_SELECT = { id: true, kind: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true } satisfies Prisma.VendorKycDocumentSelect;

type KycRow = Prisma.VendorKycGetPayload<{ include: { documents: { select: typeof DOC_SELECT } } }>;

/** What is still missing before this can be submitted. Empty means ready. */
async function missingFor(k: KycRow, vendorId: string): Promise<string[]> {
  const out: string[] = [];
  if (!k.entityType) out.push('Choose the type of business');
  if (!k.legalName || k.legalName.length < 2) out.push('Enter the legal name');
  if (!k.panHint) out.push('Enter the PAN');
  if (!k.addressLine || !k.city || !k.state || !/^\d{6}$/.test(k.pinCode ?? '')) out.push('Complete the registered address');
  if (!k.contactName) out.push('Enter a contact person');
  if (!/^[6-9]\d{9}$/.test(k.contactPhone ?? '')) out.push('Enter a valid 10-digit mobile number');
  if (!k.contactEmail || !z.string().email().safeParse(k.contactEmail).success) out.push('Enter a valid email');
  const have = new Set(k.documents.map((d) => d.kind));
  for (const kind of requiredDocs(k.entityType, Boolean(k.gstin))) if (!have.has(kind)) out.push(`Upload: ${DOC_LABEL[kind]}`);
  if (!(await hasPayoutAccount(vendorId))) out.push('Add where we should send your money (UPI or bank), under Earnings');
  return out;
}

async function view(vendorId: string) {
  const k = await prisma.vendorKyc.findUnique({ where: { vendorId }, include: { documents: { select: DOC_SELECT, orderBy: { createdAt: 'asc' } } } });
  const rules = await getRules();
  if (!k) return { required: rules.kycRequired, status: 'NOT_STARTED' as const, editable: true, kyc: null, missing: ['Choose the type of business'], requiredDocs: requiredDocs(null, false) };
  return {
    required: rules.kycRequired, status: k.status, editable: EDITABLE.includes(k.status), missing: await missingFor(k, vendorId),
    requiredDocs: requiredDocs(k.entityType, Boolean(k.gstin)),
    kyc: {
      entityType: k.entityType, legalName: k.legalName, panHint: k.panHint, gstin: k.gstin, addressLine: k.addressLine, city: k.city, state: k.state, pinCode: k.pinCode,
      contactName: k.contactName, contactPhone: k.contactPhone, contactEmail: k.contactEmail, submittedAt: k.submittedAt, reviewedAt: k.reviewedAt, reviewNote: k.reviewNote, documents: k.documents,
    },
  };
}

export async function getMine(userId: string) {
  return view((await vendorOf(userId)).id);
}

export async function saveMine(userId: string, input: z.infer<typeof kycInputSchema>) {
  if (!encryptionReady()) throw new HttpError(503, 'Verification cannot be saved right now. Please try again later.', 'UNAVAILABLE');
  const v = await vendorOf(userId);
  const existing = await prisma.vendorKyc.findUnique({ where: { vendorId: v.id }, select: { status: true } });
  if (existing && !EDITABLE.includes(existing.status)) throw HttpError.conflict(existing.status === 'APPROVED' ? 'Your verification is approved. Contact the platform to change it.' : 'Your verification is being reviewed. You can edit it again if changes are requested.');
  const issues: Record<string, string[]> = {};
  const data: Prisma.VendorKycUncheckedCreateInput = { vendorId: v.id };
  const set = <K extends keyof typeof input>(k: K) => input[k] !== undefined;
  if (set('entityType')) data.entityType = input.entityType ?? null;
  if (set('legalName')) data.legalName = input.legalName || null;
  if (set('pan')) {
    if (input.pan && !PAN.test(input.pan)) issues.pan = ['Enter a valid PAN, like ABCDE1234F'];
    else { data.panEnc = input.pan ? encryptText('kyc', input.pan) : null; data.panHint = input.pan ? mask(input.pan) : null; }
  }
  if (set('gstin')) {
    if (input.gstin && !GSTIN.test(input.gstin)) issues.gstin = ['Enter a valid 15-character GSTIN, or leave it empty'];
    else data.gstin = input.gstin || null;
  }
  if (set('pinCode')) {
    if (input.pinCode && !/^\d{6}$/.test(input.pinCode)) issues.pinCode = ['Enter a 6-digit pin code'];
    else data.pinCode = input.pinCode || null;
  }
  if (set('contactPhone')) {
    if (input.contactPhone && !/^[6-9]\d{9}$/.test(input.contactPhone)) issues.contactPhone = ['Enter a 10-digit mobile number'];
    else data.contactPhone = input.contactPhone || null;
  }
  if (set('contactEmail')) {
    if (input.contactEmail && !z.string().email().safeParse(input.contactEmail).success) issues.contactEmail = ['Enter a valid email address'];
    else data.contactEmail = input.contactEmail || null;
  }
  for (const f of ['addressLine', 'city', 'state', 'contactName'] as const) if (set(f)) data[f] = input[f] || null;
  if (Object.keys(issues).length) throw new HttpError(400, 'Please check the highlighted details', 'VALIDATION_ERROR', issues);
  const { vendorId: _v, ...update } = data;
  await prisma.vendorKyc.upsert({ where: { vendorId: v.id }, update: { ...update, ...(existing && existing.status !== 'DRAFT' ? { status: 'DRAFT' as const } : {}) }, create: data });
  await audit({ actorId: userId, action: 'kyc.saved', entity: 'VendorKyc', entityId: v.id });
  return view(v.id);
}

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'application/pdf': (b) => b.subarray(0, 4).toString() === '%PDF',
};

export async function addDocument(userId: string, kind: KycDocKind, file: { originalname: string; mimetype: string; buffer: Buffer; size: number }) {
  if (!encryptionReady()) throw new HttpError(503, 'Documents cannot be saved right now. Please try again later.', 'UNAVAILABLE');
  const v = await vendorOf(userId);
  if (!(Object.keys(DOC_LABEL) as string[]).includes(kind)) throw HttpError.badRequest('Unknown document type');
  if (!(ALLOWED_TYPES as readonly string[]).includes(file.mimetype) || !SIGNATURES[file.mimetype]?.(file.buffer)) throw HttpError.badRequest('Upload a JPG, PNG or PDF file');
  if (file.size > MAX_DOC_BYTES) throw HttpError.badRequest('The file is too large. The limit is 3 MB');
  const k = await prisma.vendorKyc.upsert({ where: { vendorId: v.id }, update: {}, create: { vendorId: v.id } });
  if (!EDITABLE.includes(k.status)) throw HttpError.conflict('Your verification cannot be changed right now');
  await prisma.vendorKycDocument.deleteMany({ where: { kycId: k.id, kind } }); // one file per kind: a new upload replaces the old
  const doc = await prisma.vendorKycDocument.create({
    data: { kycId: k.id, kind, fileName: file.originalname.replace(/[^\w.\- ]/g, '_').slice(0, 120), mimeType: file.mimetype, sizeBytes: file.size, data: new Uint8Array(encryptBytes('kyc-doc', file.buffer)) },
    select: DOC_SELECT,
  });
  await audit({ actorId: userId, action: 'kyc.document_added', entity: 'VendorKyc', entityId: k.id, metadata: { kind } });
  return doc;
}

export async function removeDocument(userId: string, docId: string) {
  const v = await vendorOf(userId);
  const doc = await prisma.vendorKycDocument.findFirst({ where: { id: docId, kyc: { vendorId: v.id } }, select: { id: true, kind: true, kyc: { select: { id: true, status: true } } } });
  if (!doc) throw HttpError.notFound();
  if (!EDITABLE.includes(doc.kyc.status)) throw HttpError.conflict('Your verification cannot be changed right now');
  await prisma.vendorKycDocument.delete({ where: { id: docId } });
  await audit({ actorId: userId, action: 'kyc.document_removed', entity: 'VendorKyc', entityId: doc.kyc.id, metadata: { kind: doc.kind } });
}

/** The file itself, decrypted, for the vendor who uploaded it. */
export async function ownDocument(userId: string, docId: string) {
  const v = await vendorOf(userId);
  const doc = await prisma.vendorKycDocument.findFirst({ where: { id: docId, kyc: { vendorId: v.id } } });
  if (!doc) throw HttpError.notFound();
  return { fileName: doc.fileName, mimeType: doc.mimeType, bytes: decryptBytes('kyc-doc', Buffer.from(doc.data)) };
}

export async function submit(userId: string) {
  const v = await vendorOf(userId);
  const k = await prisma.vendorKyc.findUnique({ where: { vendorId: v.id }, include: { documents: { select: DOC_SELECT } } });
  if (!k) throw HttpError.badRequest('Fill in your details first');
  if (!EDITABLE.includes(k.status)) throw HttpError.conflict('This has already been submitted');
  const missing = await missingFor(k, v.id);
  if (missing.length) throw new HttpError(400, `Some details are still missing: ${missing[0]}`, 'KYC_INCOMPLETE', { missing });
  await prisma.vendorKyc.update({ where: { vendorId: v.id }, data: { status: 'SUBMITTED', submittedAt: new Date(), reviewNote: null } });
  await audit({ actorId: userId, action: 'kyc.submitted', entity: 'VendorKyc', entityId: v.id });
  await notifyMany(await platformAdminIds(), { type: 'ADMIN_KYC', title: `Verification to review: ${v.businessName}`, body: 'A vendor has submitted their identity details. Open Marketplace, Verification.', email: true });
  return view(v.id);
}

// ------------------------------------------------------------------ the gate

/** Whether this vendor may send quotations. Always true while the platform has KYC switched off. */
export async function kycApproved(vendorId: string): Promise<boolean> {
  if (!(await getRules()).kycRequired) return true;
  return (await prisma.vendorKyc.count({ where: { vendorId, status: 'APPROVED' } })) > 0;
}

export async function assertKycApproved(vendorId: string) {
  if (await kycApproved(vendorId)) return;
  throw new HttpError(403, 'Complete your verification to send quotations. It takes a few minutes, and an admin reviews it.', 'KYC_REQUIRED');
}

// ------------------------------------------------------------------ platform admin

export async function adminList(status?: KycStatus) {
  const rows = await prisma.vendorKyc.findMany({
    where: status ? { status } : {}, orderBy: [{ status: 'asc' }, { submittedAt: 'asc' }], take: 200,
    select: { vendorId: true, status: true, entityType: true, legalName: true, submittedAt: true, reviewedAt: true, vendor: { select: { businessName: true, slug: true, owner: { select: { name: true } } } }, _count: { select: { documents: true } } },
  });
  return { items: rows.map(({ vendor, _count, ...r }) => ({ ...r, businessName: vendor.businessName, slug: vendor.slug, owner: vendor.owner.name, documents: _count.documents })) };
}

/** Everything about one submission, including the full PAN. Looking at it is written to the audit log. */
export async function adminDetail(adminId: string, vendorId: string) {
  const k = await prisma.vendorKyc.findUnique({ where: { vendorId }, include: { documents: { select: DOC_SELECT, orderBy: { createdAt: 'asc' } }, vendor: { select: { businessName: true, slug: true, owner: { select: { name: true, email: true } } } } } });
  if (!k) throw HttpError.notFound();
  await audit({ actorId: adminId, action: 'kyc.viewed', entity: 'VendorKyc', entityId: vendorId });
  const payout = await prisma.vendorPayoutAccount.findUnique({ where: { vendorId }, select: { method: true, holderName: true, hint: true } });
  return {
    vendorId, status: k.status, businessName: k.vendor.businessName, slug: k.vendor.slug, owner: k.vendor.owner,
    entityType: k.entityType, legalName: k.legalName, pan: k.panEnc ? decryptText('kyc', k.panEnc) : null, gstin: k.gstin, addressLine: k.addressLine, city: k.city, state: k.state, pinCode: k.pinCode,
    contactName: k.contactName, contactPhone: k.contactPhone, contactEmail: k.contactEmail, submittedAt: k.submittedAt, reviewedAt: k.reviewedAt, reviewNote: k.reviewNote, documents: k.documents, payout,
    requiredDocs: requiredDocs(k.entityType, Boolean(k.gstin)),
  };
}

export async function adminDocument(adminId: string, vendorId: string, docId: string) {
  const doc = await prisma.vendorKycDocument.findFirst({ where: { id: docId, kyc: { vendorId } } });
  if (!doc) throw HttpError.notFound();
  await audit({ actorId: adminId, action: 'kyc.document_viewed', entity: 'VendorKyc', entityId: vendorId, metadata: { kind: doc.kind } });
  return { fileName: doc.fileName, mimeType: doc.mimeType, bytes: decryptBytes('kyc-doc', Buffer.from(doc.data)) };
}

export const decisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_CHANGES']),
  note: z.string().trim().max(500).nullable().optional(),
}).refine((v) => v.decision === 'APPROVE' || (v.note && v.note.length >= 3), { message: 'Say what is wrong so the vendor can fix it', path: ['note'] });

export async function adminDecide(adminId: string, vendorId: string, input: z.infer<typeof decisionSchema>) {
  const k = await prisma.vendorKyc.findUnique({ where: { vendorId }, select: { status: true, vendor: { select: { ownerId: true, businessName: true } } } });
  if (!k) throw HttpError.notFound();
  if (k.status !== 'SUBMITTED') throw HttpError.conflict('Only a submitted verification can be decided');
  const status: KycStatus = input.decision === 'APPROVE' ? 'APPROVED' : input.decision === 'REJECT' ? 'REJECTED' : 'CHANGES_REQUESTED';
  const claimed = await prisma.vendorKyc.updateMany({ where: { vendorId, status: 'SUBMITTED' }, data: { status, reviewedAt: new Date(), reviewedById: adminId, reviewNote: input.note ?? null } });
  if (claimed.count === 0) throw HttpError.conflict('This was just decided');
  await audit({ actorId: adminId, action: `kyc.${status.toLowerCase()}`, entity: 'VendorKyc', entityId: vendorId, metadata: { note: input.note ?? null } });
  const text = status === 'APPROVED' ? 'You are verified. You can now send quotations.' : status === 'REJECTED' ? `Your verification was not approved: ${input.note}` : `Changes are needed: ${input.note}`;
  await notify(k.vendor.ownerId, { type: 'KYC_DECISION', title: status === 'APPROVED' ? 'You are verified' : status === 'REJECTED' ? 'Verification not approved' : 'Verification needs changes', body: text, url: '/vendor/verification', email: true });
}
