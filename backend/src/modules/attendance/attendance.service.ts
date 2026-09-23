import { Prisma, type CheckInMethod } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { isLive } from '../announcements/audience';
import { hashToken, normalizeToken } from '../qr/qr-token';

export type ScanResult = 'checked_in' | 'already_checked_in' | 'invalid' | 'revoked' | 'not_approved';

export interface ScanOutcome {
  operationId: string;
  result: ScanResult;
  scope: string;
  label?: string;
  /** When the person was (first) checked in for this scope. */
  checkedInAt?: string;
}

export const scanSchema = z.object({
  token: z.string().min(1).max(100),
  /** Omit for the event entrance; otherwise check in to this sub-event / session. */
  subEventId: z.string().max(40).nullish(),
  /** Client-generated. Replaying the same id never creates a second check-in. */
  operationId: z.string().min(8).max(64),
  /** When the scan physically happened (may be earlier than now if it was recorded offline). */
  scannedAt: z.coerce.date().optional(),
  deviceId: z.string().max(64).optional(),
});
export type ScanInput = z.infer<typeof scanSchema>;

const MAX_PAST_MS = 7 * 86_400_000;
const MAX_FUTURE_MS = 5 * 60_000;

/** Device clocks drift. Never trust a time in the future, and don't let an ancient one rewrite history. */
function sanitizeTime(t: Date | undefined, now = new Date()): Date {
  if (!t || Number.isNaN(t.getTime())) return now;
  if (t.getTime() > now.getTime() + MAX_FUTURE_MS) return now;
  if (t.getTime() < now.getTime() - MAX_PAST_MS) return now;
  return t;
}

async function assertScope(eventId: string, subEventId: string | null | undefined): Promise<string> {
  if (!subEventId) return 'EVENT';
  const s = await prisma.subEvent.findFirst({ where: { id: subEventId, eventId }, select: { id: true } });
  if (!s) throw HttpError.badRequest('Session not found in this event');
  return subEventId;
}

interface Ctx { orgId: string; eventId: string; actorId: string; late: boolean }

/** Is the person behind this pass still allowed in? (A registration that is no longer approved must not get in.) */
async function passStillValid(pass: { subjectType: string; subjectId: string }): Promise<boolean> {
  if (pass.subjectType === 'SUBMISSION') {
    const s = await prisma.formSubmission.findUnique({ where: { id: pass.subjectId }, select: { status: true } });
    return s?.status === 'APPROVED';
  }
  return (await prisma.dataRecord.count({ where: { id: pass.subjectId } })) > 0;
}

/**
 * Record one check-in. Safe to call any number of times with the same operationId, and safe when two devices
 * scan the same person: the (pass, scope) unique constraint decides, and the EARLIEST scan time wins.
 */
async function recordCheckIn(
  ctx: Ctx, input: { operationId: string; passId: string; label: string; scope: string; at: Date; deviceId?: string; method: CheckInMethod },
): Promise<ScanOutcome> {
  const base = { operationId: input.operationId, scope: input.scope, label: input.label };
  try {
    const row = await prisma.attendance.create({
      data: {
        orgId: ctx.orgId, eventId: ctx.eventId, passId: input.passId, scope: input.scope, checkedInAt: input.at,
        // "Late" = recorded earlier and uploaded later (offline). A scan that reaches us within seconds is just a normal one.
        checkedInById: ctx.actorId, deviceId: input.deviceId, operationId: input.operationId, method: input.method,
        syncedLate: ctx.late && Date.now() - input.at.getTime() > 30_000,
      },
    });
    return { ...base, result: 'checked_in', checkedInAt: row.checkedInAt.toISOString() };
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    const target = String((e.meta as { target?: unknown } | undefined)?.target ?? '');
    // Same operation replayed (e.g. a retry after a dropped response) -> same answer as the first time.
    if (target.includes('operationId')) {
      const prior = await prisma.attendance.findUnique({ where: { operationId: input.operationId } });
      if (prior) return { ...base, result: 'checked_in', checkedInAt: prior.checkedInAt.toISOString() };
    }
    // Someone else already checked this person in for this scope.
    const existing = await prisma.attendance.findUniqueOrThrow({ where: { passId_scope: { passId: input.passId, scope: input.scope } } });
    let firstAt = existing.checkedInAt;
    if (input.at < existing.checkedInAt) {
      // Conflict policy: an offline scan that physically happened earlier is the real check-in time.
      await prisma.attendance.update({ where: { id: existing.id }, data: { checkedInAt: input.at } });
      firstAt = input.at;
    }
    return { ...base, result: 'already_checked_in', checkedInAt: firstAt.toISOString() };
  }
}

export async function processScan(ctx: Ctx, input: ScanInput, method: CheckInMethod = 'QR'): Promise<ScanOutcome> {
  const scope = await assertScope(ctx.eventId, input.subEventId);
  const bad = (result: ScanResult, label?: string): ScanOutcome => ({ operationId: input.operationId, result, scope, label });

  // A replay of an already-recorded operation short-circuits to the same answer.
  const prior = await prisma.attendance.findUnique({ where: { operationId: input.operationId }, include: { pass: { select: { label: true, eventId: true } } } });
  if (prior && prior.pass.eventId === ctx.eventId) {
    return { operationId: input.operationId, result: 'checked_in', scope: prior.scope, label: prior.pass.label, checkedInAt: prior.checkedInAt.toISOString() };
  }

  const pass = await prisma.qrPass.findUnique({ where: { token: normalizeToken(input.token) } });
  // Wrong event and unknown token look identical, so a scanner can't probe other events.
  if (!pass || pass.eventId !== ctx.eventId) return bad('invalid');
  if (pass.status === 'REVOKED') return bad('revoked', pass.label);
  if (!(await passStillValid(pass))) return bad('not_approved', pass.label);

  return recordCheckIn(ctx, {
    operationId: input.operationId, passId: pass.id, label: pass.label, scope, at: sanitizeTime(input.scannedAt), deviceId: input.deviceId, method,
  });
}

/** Batch upload from an offline device. Results come back one per operation, in order. */
export async function syncScans(ctx: Omit<Ctx, 'late'>, operations: ScanInput[]): Promise<ScanOutcome[]> {
  const results: ScanOutcome[] = [];
  for (const op of operations) {
    try {
      results.push(await processScan({ ...ctx, late: true }, op));
    } catch (e) {
      // One bad operation must not sink the whole batch (and the device must be told which one failed).
      results.push({ operationId: op.operationId, result: 'invalid', scope: op.subEventId ?? 'EVENT' });
      if (!(e instanceof HttpError)) console.error('sync scan failed', e);
    }
  }
  const counts = results.reduce<Record<string, number>>((m, r) => ({ ...m, [r.result]: (m[r.result] ?? 0) + 1 }), {});
  await audit({ actorId: ctx.actorId, orgId: ctx.orgId, eventId: ctx.eventId, action: 'attendance.synced', entity: 'event', entityId: ctx.eventId, metadata: counts });
  return results;
}

export async function manualCheckIn(ctx: Omit<Ctx, 'late'>, opts: { passId: string; subEventId?: string | null; operationId: string }) {
  const pass = await prisma.qrPass.findFirst({ where: { id: opts.passId, eventId: ctx.eventId } });
  if (!pass) throw HttpError.notFound('Pass not found');
  if (pass.status === 'REVOKED') throw HttpError.badRequest('This pass has been revoked');
  if (!(await passStillValid(pass))) throw HttpError.badRequest('This registration is no longer approved');
  const scope = await assertScope(ctx.eventId, opts.subEventId);
  const out = await recordCheckIn({ ...ctx, late: false }, { operationId: opts.operationId, passId: pass.id, label: pass.label, scope, at: new Date(), method: 'MANUAL' });
  if (out.result === 'checked_in') await audit({ actorId: ctx.actorId, orgId: ctx.orgId, eventId: ctx.eventId, action: 'attendance.manual_checkin', entity: 'attendance', entityId: pass.id, metadata: { scope } });
  return out;
}

export async function undoCheckIn(actorId: string, orgId: string, eventId: string, attendanceId: string) {
  const row = await prisma.attendance.findFirst({ where: { id: attendanceId, eventId }, include: { pass: { select: { label: true } } } });
  if (!row) throw HttpError.notFound('Check-in not found');
  await prisma.attendance.delete({ where: { id: attendanceId } });
  await audit({ actorId, orgId, eventId, action: 'attendance.undone', entity: 'attendance', entityId: attendanceId, metadata: { scope: row.scope, label: row.pass.label } });
}

/** What a scanner device caches to validate passes offline. Hashes only: raw tokens never leave the server here. */
export async function buildRoster(eventId: string) {
  const [passes, sessions] = await Promise.all([
    prisma.qrPass.findMany({ where: { eventId, status: 'ACTIVE' }, include: { attendance: { select: { scope: true, checkedInAt: true } } } }),
    prisma.subEvent.findMany({ where: { eventId, startsAt: { not: null } }, select: { id: true, name: true, startsAt: true, endsAt: true }, orderBy: { startsAt: 'asc' } }),
  ]);
  const subjectIds = passes.filter((p) => p.subjectType === 'SUBMISSION').map((p) => p.subjectId);
  const approved = new Set(
    (await prisma.formSubmission.findMany({ where: { id: { in: subjectIds }, status: 'APPROVED' }, select: { id: true } })).map((s) => s.id),
  );
  return {
    eventId,
    version: new Date().toISOString(),
    sessions,
    passes: passes
      .filter((p) => p.subjectType !== 'SUBMISSION' || approved.has(p.subjectId))
      .map((p) => ({
        id: p.id, h: hashToken(p.token), label: p.label,
        checkedIn: Object.fromEntries(p.attendance.map((a) => [a.scope, a.checkedInAt.toISOString()])),
      })),
  };
}

export async function listAttendance(eventId: string, q: { scope?: string; q?: string; page: number; pageSize: number }) {
  const where: Prisma.AttendanceWhereInput = {
    eventId, ...(q.scope ? { scope: q.scope } : {}), ...(q.q ? { pass: { label: { contains: q.q, mode: 'insensitive' } } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.attendance.findMany({
      where, orderBy: { checkedInAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
      include: { pass: { select: { label: true } } },
    }),
    prisma.attendance.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({ id: r.id, label: r.pass.label, scope: r.scope, checkedInAt: r.checkedInAt, method: r.method, syncedLate: r.syncedLate })),
    total, page: q.page, pageSize: q.pageSize,
  };
}

/** Everything the event-day command centre shows, in one round trip. */
export async function liveSummary(orgId: string, eventId: string) {
  const now = new Date();
  const [event, approved, activePasses, entrance, perScope, sessions, volunteers, tasks, announcements, recent] = await Promise.all([
    prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { status: true, name: true } }),
    prisma.formSubmission.count({ where: { eventId, status: 'APPROVED' } }),
    prisma.qrPass.count({ where: { eventId, status: 'ACTIVE' } }),
    prisma.attendance.count({ where: { eventId, scope: 'EVENT' } }),
    prisma.attendance.groupBy({ by: ['scope'], where: { eventId }, _count: { _all: true } }),
    prisma.subEvent.findMany({ where: { eventId, startsAt: { not: null }, endsAt: { not: null } }, select: { id: true, name: true, location: true, startsAt: true, endsAt: true }, orderBy: { startsAt: 'asc' } }),
    prisma.userRoleAssignment.count({ where: { orgId, OR: [{ eventId }, { eventId: null }], role: { key: 'volunteer' } } }),
    prisma.task.findMany({ where: { eventId, status: { not: 'COMPLETED' } }, select: { status: true, dueAt: true } }),
    prisma.announcement.findMany({ where: { eventId, publishedAt: { not: null } }, orderBy: { publishedAt: 'desc' }, take: 10, select: { id: true, title: true, priority: true, publishedAt: true, expiresAt: true } }),
    prisma.attendance.findMany({ where: { eventId }, orderBy: { checkedInAt: 'desc' }, take: 8, include: { pass: { select: { label: true } } } }),
  ]);
  const counts = new Map(perScope.map((s) => [s.scope, s._count._all]));
  const withCounts = sessions.map((s) => ({ ...s, checkedIn: counts.get(s.id) ?? 0, active: s.startsAt! <= now && s.endsAt! > now }));

  return {
    event, now,
    registrations: { approved, passes: activePasses },
    checkedIn: entrance,
    attendanceRate: approved > 0 ? Math.round((entrance / approved) * 1000) / 10 : null,
    activeSessions: withCounts.filter((s) => s.active),
    upcoming: withCounts.filter((s) => s.startsAt! > now).slice(0, 4),
    volunteers,
    openIssues: {
      blockedTasks: tasks.filter((t) => t.status === 'BLOCKED').length,
      overdueTasks: tasks.filter((t) => t.dueAt && t.dueAt < now).length,
    },
    announcements: announcements.filter((a) => isLive(a, now)).slice(0, 3).map(({ expiresAt: _e, ...a }) => a),
    recent: recent.map((r) => ({ id: r.id, label: r.pass.label, scope: r.scope, checkedInAt: r.checkedInAt })),
  };
}
