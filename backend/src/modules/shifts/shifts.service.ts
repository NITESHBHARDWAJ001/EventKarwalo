import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';

/**
 * Volunteer shifts. Organizers create time slots with a capacity; approved volunteers pick them from their portal
 * (or an organizer assigns them). Rules enforced here, in one place, for both paths:
 *   - only people with an APPROVED volunteer registration/application for the event can hold a shift;
 *   - a shift can't exceed its capacity, and one person can't hold two overlapping shifts;
 *   - picking is closed once a shift has started.
 */

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);

const shiftFields = {
  title: z.string().trim().min(2).max(120),
  description: optionalText(1000),
  location: optionalText(200),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  capacity: z.number().int().min(1).max(500),
};
export const shiftInputSchema = z.object(shiftFields).refine((v) => v.endsAt > v.startsAt, { message: 'A shift must end after it starts', path: ['endsAt'] });
export const shiftPatchSchema = z.object(shiftFields).partial();

const overlap = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) => a.startsAt < b.endsAt && a.endsAt > b.startsAt;

async function getShift(eventId: string, shiftId: string) {
  const s = await prisma.shift.findFirst({ where: { id: shiftId, eventId } });
  if (!s) throw HttpError.notFound('Shift not found');
  return s;
}

/** Is this email an approved volunteer of the event? (registration form or application form, whichever they used.) */
async function isApprovedVolunteer(eventId: string, email: string) {
  const n = await prisma.formSubmission.count({
    where: { eventId, emailNormalized: email.trim().toLowerCase(), participantType: 'VOLUNTEER', status: 'APPROVED', form: { purpose: { not: 'FEEDBACK' } } },
  });
  return n > 0;
}

// ---------------------------------------------------------------- organizer side

export async function listShifts(eventId: string) {
  const shifts = await prisma.shift.findMany({
    where: { eventId }, orderBy: [{ startsAt: 'asc' }, { title: 'asc' }],
    include: { signups: { orderBy: { createdAt: 'asc' }, include: { user: { select: { id: true, name: true, email: true } } } } },
  });
  return shifts.map((s) => ({
    id: s.id, title: s.title, description: s.description, location: s.location, startsAt: s.startsAt, endsAt: s.endsAt, capacity: s.capacity,
    people: s.signups.map((g) => ({ userId: g.user.id, name: g.user.name, email: g.user.email, assignedByOrganizer: g.addedById !== null })),
  }));
}

export async function createShift(actorId: string, orgId: string, eventId: string, input: z.infer<typeof shiftInputSchema>) {
  const shift = await prisma.shift.create({ data: { orgId, eventId, createdById: actorId, ...input } });
  await audit({ actorId, orgId, eventId, action: 'shift.created', entity: 'shift', entityId: shift.id, metadata: { title: shift.title } });
  return shift;
}

export async function updateShift(actorId: string, orgId: string, eventId: string, shiftId: string, patch: z.infer<typeof shiftPatchSchema>) {
  const before = await prisma.shift.findFirst({ where: { id: shiftId, eventId }, include: { signups: { include: { user: { select: { email: true } } } } } });
  if (!before) throw HttpError.notFound('Shift not found');
  const next = { startsAt: patch.startsAt ?? before.startsAt, endsAt: patch.endsAt ?? before.endsAt };
  if (next.endsAt <= next.startsAt) throw HttpError.badRequest('A shift must end after it starts');
  if (patch.capacity !== undefined && patch.capacity < before.signups.length) {
    throw HttpError.conflict(`${before.signups.length} people already hold this shift: remove some before lowering the capacity`);
  }
  // Moving a shift must not put anyone into a clash with another of their shifts.
  if (patch.startsAt || patch.endsAt) {
    for (const g of before.signups) {
      const others = await prisma.shift.findMany({ where: { eventId, id: { not: shiftId }, signups: { some: { userId: g.userId } } }, select: { startsAt: true, endsAt: true } });
      if (others.some((o) => overlap(next, o))) throw HttpError.conflict(`That time clashes with another shift held by ${g.user.email}`);
    }
  }
  const shift = await prisma.shift.update({ where: { id: shiftId }, data: patch });
  await audit({ actorId, orgId, eventId, action: 'shift.updated', entity: 'shift', entityId: shiftId, metadata: { fields: Object.keys(patch) } });
  return shift;
}

export async function deleteShift(actorId: string, orgId: string, eventId: string, shiftId: string) {
  const s = await getShift(eventId, shiftId);
  await prisma.shift.delete({ where: { id: s.id } });
  await audit({ actorId, orgId, eventId, action: 'shift.deleted', entity: 'shift', entityId: shiftId, metadata: { title: s.title } });
}

/** Approved volunteers with an account: the people an organizer can put on a shift. */
export async function eligibleVolunteers(eventId: string) {
  const subs = await prisma.formSubmission.findMany({
    where: { eventId, participantType: 'VOLUNTEER', status: 'APPROVED', emailNormalized: { not: null }, form: { purpose: { not: 'FEEDBACK' } } },
    select: { emailNormalized: true },
  });
  const emails = [...new Set(subs.map((s) => s.emailNormalized!))];
  if (!emails.length) return [];
  const users = await prisma.user.findMany({ where: { email: { in: emails, mode: 'insensitive' }, isActive: true }, select: { id: true, name: true, email: true }, orderBy: { name: 'asc' } });
  return users;
}

export async function assignVolunteer(actorId: string, orgId: string, eventId: string, shiftId: string, userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, isActive: true } });
  if (!user || !user.isActive || !(await isApprovedVolunteer(eventId, user.email))) throw HttpError.badRequest('Only approved volunteers with an account can be put on a shift');
  await signUp(eventId, shiftId, user.id, { by: actorId, ignoreStart: true });
  await audit({ actorId, orgId, eventId, action: 'shift.volunteer_assigned', entity: 'shift', entityId: shiftId, metadata: { userId } });
}

export async function removeVolunteer(actorId: string, orgId: string, eventId: string, shiftId: string, userId: string) {
  await getShift(eventId, shiftId);
  const r = await prisma.shiftSignup.deleteMany({ where: { shiftId, userId } });
  if (!r.count) throw HttpError.notFound('That person is not on this shift');
  await audit({ actorId, orgId, eventId, action: 'shift.volunteer_removed', entity: 'shift', entityId: shiftId, metadata: { userId } });
}

// ---------------------------------------------------------------- the one place a signup is decided

async function signUp(eventId: string, shiftId: string, userId: string, opts: { by: string | null; ignoreStart?: boolean }) {
  await prisma.$transaction(async (tx) => {
    // Lock the shift row so two people taking the last place at the same moment can't both succeed.
    await tx.$queryRaw`SELECT id FROM "Shift" WHERE id = ${shiftId} FOR UPDATE`;
    const shift = await tx.shift.findFirst({ where: { id: shiftId, eventId }, include: { _count: { select: { signups: true } } } });
    if (!shift) throw HttpError.notFound('Shift not found');
    if (!opts.ignoreStart && shift.startsAt <= new Date()) throw HttpError.conflict('This shift has already started');
    if (await tx.shiftSignup.findUnique({ where: { shiftId_userId: { shiftId, userId } } })) throw HttpError.conflict('You already have this shift');
    if (shift._count.signups >= shift.capacity) throw new HttpError(409, 'This shift is full', 'SHIFT_FULL');
    const mine = await tx.shift.findMany({ where: { eventId, signups: { some: { userId } } }, select: { title: true, startsAt: true, endsAt: true } });
    const clash = mine.find((m) => overlap(shift, m));
    if (clash) throw new HttpError(409, `This overlaps with your shift "${clash.title}"`, 'SHIFT_CLASH');
    await tx.shiftSignup.create({ data: { shiftId, userId, addedById: opts.by } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

// ---------------------------------------------------------------- the volunteer's own side (portal)

/** Shifts a signed-in, approved volunteer can see. Empty for everyone else, and when the tasks module is off. */
export async function shiftsForPortal(eventId: string, orgId: string, user: { id: string; email: string }) {
  if (!(await resolveFeatureFlags({ orgId, eventId })).tasks_enabled) return [];
  if (!(await isApprovedVolunteer(eventId, user.email))) return [];
  const shifts = await prisma.shift.findMany({
    where: { eventId }, orderBy: [{ startsAt: 'asc' }],
    include: { signups: { select: { userId: true } } },
  });
  const now = new Date();
  const mine = shifts.filter((s) => s.signups.some((g) => g.userId === user.id));
  return shifts.map((s) => {
    const isMine = s.signups.some((g) => g.userId === user.id);
    const full = s.signups.length >= s.capacity;
    const clash = !isMine && mine.some((m) => overlap(s, m));
    return {
      id: s.id, title: s.title, description: s.description, location: s.location, startsAt: s.startsAt, endsAt: s.endsAt,
      capacity: s.capacity, taken: s.signups.length, mine: isMine, full,
      // Volunteers can leave until it starts; they can take it only if there's room, no clash, and it hasn't started.
      canJoin: !isMine && !full && !clash && s.startsAt > now,
      canLeave: isMine && s.startsAt > now,
      note: isMine ? null : s.startsAt <= now ? 'Already started' : full ? 'Full' : clash ? 'Clashes with your shifts' : null,
    };
  });
}

/** Resolves the shift's event, and checks the caller is an approved volunteer THERE (never trusts the id alone). */
async function ownShiftContext(user: { id: string; email: string }, shiftId: string) {
  const shift = await prisma.shift.findUnique({ where: { id: shiftId }, select: { id: true, eventId: true, orgId: true, title: true } });
  const flagsOn = shift ? (await resolveFeatureFlags({ orgId: shift.orgId, eventId: shift.eventId })).tasks_enabled : false;
  if (!shift || !flagsOn || !(await isApprovedVolunteer(shift.eventId, user.email))) throw HttpError.notFound('Shift not found');
  return shift;
}

export async function joinMyShift(user: { id: string; email: string }, shiftId: string) {
  const shift = await ownShiftContext(user, shiftId);
  await signUp(shift.eventId, shift.id, user.id, { by: null });
  await audit({ actorId: user.id, orgId: shift.orgId, eventId: shift.eventId, action: 'shift.joined', entity: 'shift', entityId: shift.id, metadata: { title: shift.title } });
}

export async function leaveMyShift(user: { id: string; email: string }, shiftId: string) {
  const shift = await ownShiftContext(user, shiftId);
  const full = await prisma.shift.findUniqueOrThrow({ where: { id: shift.id }, select: { startsAt: true } });
  if (full.startsAt <= new Date()) throw HttpError.conflict('This shift has already started: ask an organizer to change it');
  const r = await prisma.shiftSignup.deleteMany({ where: { shiftId, userId: user.id } });
  if (!r.count) throw HttpError.notFound('You are not on this shift');
  await audit({ actorId: user.id, orgId: shift.orgId, eventId: shift.eventId, action: 'shift.left', entity: 'shift', entityId: shift.id, metadata: { title: shift.title } });
}
