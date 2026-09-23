import { Prisma, type PassSubject, type QrPass } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { formDefinitionSchema, type FormDefinition } from '../forms/form-definition';
import { generateToken } from './qr-token';

type Answers = Record<string, unknown>;

/** The name shown to the scanning volunteer. Only a name; nothing else about the person goes on a device. */
export function displayName(data: Answers, fields: { key: string; label: string; type: string }[]): string {
  const pick = (key: string) => (typeof data[key] === 'string' && (data[key] as string).trim() ? (data[key] as string).trim() : null);
  const direct = pick('full_name') ?? pick('name');
  if (direct) return direct.slice(0, 80);
  const textFields = fields.filter((f) => f.type === 'text');
  const byLabel = textFields.find((f) => /name/i.test(f.label) && pick(f.key));
  const any = byLabel ?? textFields.find((f) => pick(f.key));
  return (any ? pick(any.key)! : 'Guest').slice(0, 80);
}

async function submissionLabel(submission: { data: unknown; formId: string }, defs: Map<string, FormDefinition>): Promise<string> {
  let def = defs.get(submission.formId);
  if (!def) {
    const form = await prisma.form.findUnique({ where: { id: submission.formId }, select: { publishedDefinition: true, definition: true } });
    def = formDefinitionSchema.parse(form?.publishedDefinition ?? form?.definition);
    defs.set(submission.formId, def);
  }
  return displayName(submission.data as Answers, def.fields);
}

async function createPass(opts: {
  actorId?: string; orgId: string; eventId: string; subjectType: PassSubject; subjectId: string; label: string;
}): Promise<QrPass> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.qrPass.create({
        data: {
          orgId: opts.orgId, eventId: opts.eventId, subjectType: opts.subjectType, subjectId: opts.subjectId,
          label: opts.label, token: generateToken(), createdById: opts.actorId ?? null,
        },
      });
    } catch (e) {
      // A token collision is astronomically unlikely, but retrying is free.
      if (attempt < 3 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
      throw e;
    }
  }
}

const activePass = (subjectType: PassSubject, subjectId: string) =>
  prisma.qrPass.findFirst({ where: { subjectType, subjectId, status: 'ACTIVE' } });

/** Idempotent: an approved registration has at most one active pass. */
export async function ensurePassForSubmission(actorId: string | undefined, orgId: string, eventId: string, submissionId: string) {
  const sub = await prisma.formSubmission.findFirst({ where: { id: submissionId, eventId } });
  if (!sub) throw HttpError.notFound('Registration not found');
  if (sub.status !== 'APPROVED') throw HttpError.badRequest('Only approved registrations get a pass');
  const existing = await activePass('SUBMISSION', sub.id);
  if (existing) return existing;
  const pass = await createPass({ actorId, orgId, eventId, subjectType: 'SUBMISSION', subjectId: sub.id, label: await submissionLabel(sub, new Map()) });
  await audit({ actorId, orgId, eventId, action: 'qr.generated', entity: 'qrPass', entityId: pass.id, metadata: { subject: 'submission' } });
  return pass;
}

export async function ensurePassForRecord(actorId: string | undefined, orgId: string, eventId: string, recordId: string) {
  const rec = await prisma.dataRecord.findFirst({ where: { id: recordId, eventId }, include: { collection: { select: { fields: true } } } });
  if (!rec) throw HttpError.notFound('Record not found');
  const existing = await activePass('RECORD', rec.id);
  if (existing) return existing;
  const fields = (rec.collection.fields as { key: string; label: string; type: string }[]) ?? [];
  const pass = await createPass({ actorId, orgId, eventId, subjectType: 'RECORD', subjectId: rec.id, label: displayName(rec.data as Answers, fields) });
  await audit({ actorId, orgId, eventId, action: 'qr.generated', entity: 'qrPass', entityId: pass.id, metadata: { subject: 'record' } });
  return pass;
}

/** Called when a registration stops being approved: its pass must stop working immediately. */
export async function revokePassesFor(subjectType: PassSubject, subjectId: string, actorId?: string) {
  const { count } = await prisma.qrPass.updateMany({
    where: { subjectType, subjectId, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date(), revokedById: actorId ?? null },
  });
  return count;
}

async function getPass(eventId: string, passId: string) {
  const p = await prisma.qrPass.findFirst({ where: { id: passId, eventId } });
  if (!p) throw HttpError.notFound('Pass not found');
  return p;
}

export async function revokePass(actorId: string, orgId: string, eventId: string, passId: string) {
  const pass = await getPass(eventId, passId);
  if (pass.status === 'REVOKED') return pass;
  const updated = await prisma.qrPass.update({ where: { id: passId }, data: { status: 'REVOKED', revokedAt: new Date(), revokedById: actorId } });
  await audit({ actorId, orgId, eventId, action: 'qr.revoked', entity: 'qrPass', entityId: passId });
  return updated;
}

/** Lost or leaked pass: revoke it and issue a new token for the same person. */
export async function regeneratePass(actorId: string, orgId: string, eventId: string, passId: string) {
  const old = await getPass(eventId, passId);
  await prisma.qrPass.updateMany({ where: { id: passId, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: new Date(), revokedById: actorId } });
  const fresh = await createPass({ actorId, orgId, eventId, subjectType: old.subjectType, subjectId: old.subjectId, label: old.label });
  await audit({ actorId, orgId, eventId, action: 'qr.regenerated', entity: 'qrPass', entityId: fresh.id, metadata: { replaced: passId } });
  return fresh;
}

/** One-click catch-up for registrations approved before QR was switched on. */
export async function generateForApproved(actorId: string, orgId: string, eventId: string) {
  const approved = await prisma.formSubmission.findMany({ where: { eventId, status: 'APPROVED' }, select: { id: true, data: true, formId: true } });
  // Only people who have NEVER had a pass. Someone whose pass was revoked (on purpose) must not be quietly re-issued one
  // by a bulk action; re-issuing is an explicit per-person choice ("New code" / "Generate pass").
  const have = new Set((await prisma.qrPass.findMany({ where: { eventId, subjectType: 'SUBMISSION' }, select: { subjectId: true } })).map((p) => p.subjectId));
  const missing = approved.filter((s) => !have.has(s.id));
  const defs = new Map<string, FormDefinition>();

  const rows: Prisma.QrPassCreateManyInput[] = [];
  for (const s of missing) {
    rows.push({ orgId, eventId, subjectType: 'SUBMISSION', subjectId: s.id, label: await submissionLabel(s, defs), token: generateToken(), createdById: actorId });
  }
  if (rows.length) await prisma.qrPass.createMany({ data: rows });
  await audit({ actorId, orgId, eventId, action: 'qr.bulk_generated', entity: 'event', entityId: eventId, metadata: { created: rows.length } });
  return { created: rows.length, alreadyHad: approved.length - missing.length };
}

export async function listPasses(eventId: string, q: { q?: string; status?: 'ACTIVE' | 'REVOKED'; page: number; pageSize: number }) {
  const where: Prisma.QrPassWhereInput = {
    eventId, ...(q.status ? { status: q.status } : {}), ...(q.q ? { label: { contains: q.q, mode: 'insensitive' } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.qrPass.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
      select: { id: true, label: true, subjectType: true, subjectId: true, status: true, createdAt: true, attendance: { where: { scope: 'EVENT' }, select: { checkedInAt: true } } },
    }),
    prisma.qrPass.count({ where }),
  ]);
  return {
    items: items.map(({ attendance, ...p }) => ({ ...p, checkedInAt: attendance[0]?.checkedInAt ?? null })),
    total, page: q.page, pageSize: q.pageSize,
  };
}

/** Only staff with qr.generate ever receive raw tokens (to display or print a pass). */
export async function getPassWithToken(eventId: string, passId: string) {
  const p = await getPass(eventId, passId);
  return { id: p.id, label: p.label, token: p.token, status: p.status, subjectType: p.subjectType, subjectId: p.subjectId };
}

/** Pass lookup for a subject, so the Responses / Data screens can show "has pass / no pass". */
export async function passForSubject(eventId: string, subjectType: PassSubject, subjectId: string) {
  const p = await prisma.qrPass.findFirst({ where: { eventId, subjectType, subjectId, status: 'ACTIVE' }, select: { id: true, label: true } });
  return p;
}
