import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { readPortalSettings } from '../portal/portal-settings';

/**
 * Teams: people entering together. Rules, in one place, for both the participant's own portal and the organizer:
 *  - only people with an APPROVED registration/application for the event can be on a team;
 *  - one team per person per event (also a database unique index);
 *  - a team never exceeds its capacity, and team names are unique per event (ignoring case);
 *  - once a team is in a judging round that has opened, its members are locked (organizers can still change them).
 */

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const makeJoinCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');

export const teamNameSchema = z.string().trim().min(2, 'Give the team a name').max(60);
export const teamInputSchema = z.object({
  name: teamNameSchema,
  capacity: z.number().int().min(1).max(20).optional(),
  subEventId: z.string().nullish(),
  memberUserIds: z.array(z.string()).max(20).default([]),
});
export const teamPatchSchema = z.object({ name: teamNameSchema, capacity: z.number().int().min(1).max(20), subEventId: z.string().nullable() }).partial();

export async function isApprovedParticipant(eventId: string, email: string) {
  const n = await prisma.formSubmission.count({
    where: { eventId, emailNormalized: email.trim().toLowerCase(), status: 'APPROVED', form: { purpose: { not: 'FEEDBACK' } } },
  });
  return n > 0;
}

const nameTaken = async (eventId: string, name: string, exceptTeamId?: string) =>
  (await prisma.team.count({ where: { eventId, name: { equals: name, mode: 'insensitive' }, ...(exceptTeamId ? { id: { not: exceptTeamId } } : {}) } })) > 0;

/** A team whose round has opened is "locked": judging is under way, so people can't drift in and out. */
async function isLocked(teamId: string) {
  return (await prisma.roundEntry.count({ where: { teamId, round: { status: { not: 'DRAFT' } } } })) > 0;
}

const teamView = (t: { id: string; name: string; joinCode: string; capacity: number; subEventId: string | null; members: { userId: string; isLeader: boolean; user: { name: string; email: string } }[] }) => ({
  id: t.id, name: t.name, joinCode: t.joinCode, capacity: t.capacity, subEventId: t.subEventId,
  members: t.members.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email, isLeader: m.isLeader })),
});
const teamInclude = { members: { orderBy: [{ isLeader: 'desc' as const }, { joinedAt: 'asc' as const }], include: { user: { select: { name: true, email: true } } } } };

// ---------------------------------------------------------------- organizer side

export async function listTeams(eventId: string) {
  const teams = await prisma.team.findMany({ where: { eventId }, orderBy: { createdAt: 'asc' }, include: teamInclude });
  const locked = new Set((await prisma.roundEntry.findMany({ where: { round: { eventId, status: { not: 'DRAFT' } } }, select: { teamId: true } })).map((e) => e.teamId));
  return teams.map((t) => ({ ...teamView(t), locked: locked.has(t.id) }));
}

async function checkSubEvent(eventId: string, subEventId: string | null | undefined) {
  if (subEventId && !(await prisma.subEvent.count({ where: { id: subEventId, eventId } }))) throw HttpError.badRequest('That competition does not belong to this event');
}

async function joinCodeUnique() {
  for (let i = 0; i < 8; i++) {
    const c = makeJoinCode();
    if (!(await prisma.team.findUnique({ where: { joinCode: c }, select: { id: true } }))) return c;
  }
  throw HttpError.conflict('Could not create a team code, try again');
}

export async function createTeamAsOrganizer(actorId: string, orgId: string, eventId: string, input: z.infer<typeof teamInputSchema>) {
  await checkSubEvent(eventId, input.subEventId);
  if (await nameTaken(eventId, input.name)) throw HttpError.conflict('A team with that name already exists');
  const capacity = input.capacity ?? Math.max(4, input.memberUserIds.length);
  if (input.memberUserIds.length > capacity) throw HttpError.badRequest('More people than the team can hold');
  const users = await prisma.user.findMany({ where: { id: { in: input.memberUserIds }, isActive: true }, select: { id: true, email: true } });
  if (users.length !== new Set(input.memberUserIds).size) throw HttpError.badRequest('Some of those people do not exist');
  for (const u of users) if (!(await isApprovedParticipant(eventId, u.email))) throw HttpError.badRequest(`${u.email} is not an approved participant of this event`);
  if (await prisma.teamMember.count({ where: { eventId, userId: { in: users.map((u) => u.id) } } })) throw HttpError.conflict('Someone in the list is already on a team');
  const team = await prisma.team.create({
    data: {
      orgId, eventId, name: input.name, capacity, subEventId: input.subEventId ?? null, createdById: actorId, joinCode: await joinCodeUnique(),
      members: { create: users.map((u, i) => ({ userId: u.id, eventId, isLeader: i === 0 })) },
    },
    include: teamInclude,
  });
  await audit({ actorId, orgId, eventId, action: 'team.created', entity: 'team', entityId: team.id, metadata: { name: team.name, by: 'organizer' } });
  return teamView(team);
}

export async function updateTeamAsOrganizer(actorId: string, orgId: string, eventId: string, teamId: string, patch: z.infer<typeof teamPatchSchema>) {
  const team = await prisma.team.findFirst({ where: { id: teamId, eventId }, include: { _count: { select: { members: true } } } });
  if (!team) throw HttpError.notFound('Team not found');
  if (patch.name && (await nameTaken(eventId, patch.name, teamId))) throw HttpError.conflict('A team with that name already exists');
  if (patch.capacity !== undefined && patch.capacity < team._count.members) throw HttpError.conflict(`The team already has ${team._count.members} people`);
  if (patch.subEventId !== undefined) await checkSubEvent(eventId, patch.subEventId);
  await prisma.team.update({ where: { id: teamId }, data: patch });
  await audit({ actorId, orgId, eventId, action: 'team.updated', entity: 'team', entityId: teamId, metadata: { fields: Object.keys(patch) } });
}

export async function deleteTeamAsOrganizer(actorId: string, orgId: string, eventId: string, teamId: string) {
  const team = await prisma.team.findFirst({ where: { id: teamId, eventId } });
  if (!team) throw HttpError.notFound('Team not found');
  await prisma.team.delete({ where: { id: teamId } }); // its round entries and scores go with it
  await audit({ actorId, orgId, eventId, action: 'team.deleted', entity: 'team', entityId: teamId, metadata: { name: team.name } });
}

export async function addMemberAsOrganizer(actorId: string, orgId: string, eventId: string, teamId: string, userId: string) {
  await addMember(eventId, teamId, userId, { organizer: true });
  await audit({ actorId, orgId, eventId, action: 'team.member_added', entity: 'team', entityId: teamId, metadata: { userId } });
}

export async function removeMemberAsOrganizer(actorId: string, orgId: string, eventId: string, teamId: string, userId: string) {
  await removeMember(eventId, teamId, userId);
  await audit({ actorId, orgId, eventId, action: 'team.member_removed', entity: 'team', entityId: teamId, metadata: { userId } });
}

/** Approved participants who have an account and are not on a team: who an organizer can add. */
export async function unassignedParticipants(eventId: string) {
  const subs = await prisma.formSubmission.findMany({ where: { eventId, status: 'APPROVED', emailNormalized: { not: null }, form: { purpose: { not: 'FEEDBACK' } } }, select: { emailNormalized: true } });
  const emails = [...new Set(subs.map((s) => s.emailNormalized!))];
  if (!emails.length) return [];
  const users = await prisma.user.findMany({ where: { email: { in: emails, mode: 'insensitive' }, isActive: true, teamMemberships: { none: { eventId } } }, select: { id: true, name: true, email: true }, orderBy: { name: 'asc' } });
  return users;
}

// ---------------------------------------------------------------- the one place membership changes

async function addMember(eventId: string, teamId: string, userId: string, opts: { organizer?: boolean; requireOpenCode?: boolean }) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId} FOR UPDATE`; // two people taking the last place at once
    const team = await tx.team.findFirst({ where: { id: teamId, eventId }, include: { _count: { select: { members: true } } } });
    if (!team) throw HttpError.notFound('Team not found');
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, isActive: true } });
    if (!user?.isActive || !(await isApprovedParticipant(eventId, user.email))) throw HttpError.badRequest('Only approved participants can join a team');
    if (await tx.teamMember.findFirst({ where: { eventId, userId } })) throw new HttpError(409, 'This person is already on a team', 'ALREADY_ON_TEAM');
    if (!opts.organizer && (await tx.roundEntry.count({ where: { teamId, round: { status: { not: 'DRAFT' } } } }))) throw new HttpError(409, 'This team is locked: judging has started', 'TEAM_LOCKED');
    if (team._count.members >= team.capacity) throw new HttpError(409, 'This team is full', 'TEAM_FULL');
    await tx.teamMember.create({ data: { teamId, eventId, userId, isLeader: team._count.members === 0 } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

/** Removes someone; if they led the team the next person takes over, and an empty team disappears. */
async function removeMember(eventId: string, teamId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Team" WHERE id = ${teamId} FOR UPDATE`;
    const member = await tx.teamMember.findFirst({ where: { teamId, userId, eventId } });
    if (!member) throw HttpError.notFound('That person is not on this team');
    await tx.teamMember.delete({ where: { id: member.id } });
    const rest = await tx.teamMember.findMany({ where: { teamId }, orderBy: { joinedAt: 'asc' } });
    if (rest.length === 0) await tx.team.delete({ where: { id: teamId } });
    else if (member.isLeader) await tx.teamMember.update({ where: { id: rest[0]!.id }, data: { isLeader: true } });
  });
}

// ---------------------------------------------------------------- the participant's own side (portal)

export async function myTeam(eventId: string, orgId: string, user: { id: string; email: string }) {
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { portalSettings: true } });
  const { teams } = readPortalSettings(event?.portalSettings);
  if (!teams.enabled) return null;
  if (!(await isApprovedParticipant(eventId, user.email))) return null;
  const membership = await prisma.teamMember.findFirst({ where: { eventId, userId: user.id }, include: { team: { include: teamInclude } } });
  if (!membership) return { enabled: true as const, maxSize: teams.maxSize, team: null };
  const t = membership.team;
  return { enabled: true as const, maxSize: teams.maxSize, team: { ...teamView(t), isLeader: membership.isLeader, locked: await isLocked(t.id) } };
}

async function ownContext(user: { id: string; email: string }, eventId: string) {
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { id: true, orgId: true, portalSettings: true } });
  const { teams } = readPortalSettings(event?.portalSettings);
  if (!event || !teams.enabled || !(await isApprovedParticipant(eventId, user.email))) throw HttpError.notFound('Teams are not available');
  return { event, maxSize: teams.maxSize };
}

export async function createMyTeam(user: { id: string; email: string }, eventId: string, name: unknown) {
  const { event, maxSize } = await ownContext(user, eventId);
  const teamName = teamNameSchema.parse(name);
  if (await prisma.teamMember.findFirst({ where: { eventId, userId: user.id } })) throw new HttpError(409, 'You are already on a team', 'ALREADY_ON_TEAM');
  if (await nameTaken(eventId, teamName)) throw HttpError.conflict('A team with that name already exists');
  const team = await prisma.team.create({
    data: { orgId: event.orgId, eventId, name: teamName, capacity: maxSize, createdById: user.id, joinCode: await joinCodeUnique(), members: { create: { userId: user.id, eventId, isLeader: true } } },
  });
  await audit({ actorId: user.id, orgId: event.orgId, eventId, action: 'team.created', entity: 'team', entityId: team.id, metadata: { name: team.name, by: 'participant' } });
}

export async function joinMyTeam(user: { id: string; email: string }, eventId: string, code: unknown) {
  const { event } = await ownContext(user, eventId);
  const joinCode = z.string().trim().min(4).max(20).transform((c) => c.toUpperCase()).parse(code);
  const team = await prisma.team.findFirst({ where: { joinCode, eventId }, select: { id: true } });
  if (!team) throw HttpError.notFound('No team has that code');
  await addMember(eventId, team.id, user.id, {});
  await audit({ actorId: user.id, orgId: event.orgId, eventId, action: 'team.joined', entity: 'team', entityId: team.id });
}

export async function leaveMyTeam(user: { id: string; email: string }, eventId: string) {
  const { event } = await ownContext(user, eventId);
  const m = await prisma.teamMember.findFirst({ where: { eventId, userId: user.id } });
  if (!m) throw HttpError.notFound('You are not on a team');
  if (await isLocked(m.teamId)) throw new HttpError(409, 'Your team is locked: judging has started. Ask an organizer to make changes.', 'TEAM_LOCKED');
  await removeMember(eventId, m.teamId, user.id);
  await audit({ actorId: user.id, orgId: event.orgId, eventId, action: 'team.left', entity: 'team', entityId: m.teamId });
}

/** Leader-only actions: rename, and remove a teammate. */
async function leaderOf(user: { id: string; email: string }, eventId: string) {
  const { event } = await ownContext(user, eventId);
  const m = await prisma.teamMember.findFirst({ where: { eventId, userId: user.id } });
  if (!m || !m.isLeader) throw HttpError.forbidden('Only the team leader can do that');
  if (await isLocked(m.teamId)) throw new HttpError(409, 'Your team is locked: judging has started.', 'TEAM_LOCKED');
  return { event, teamId: m.teamId };
}

export async function renameMyTeam(user: { id: string; email: string }, eventId: string, name: unknown) {
  const { event, teamId } = await leaderOf(user, eventId);
  const teamName = teamNameSchema.parse(name);
  if (await nameTaken(eventId, teamName, teamId)) throw HttpError.conflict('A team with that name already exists');
  await prisma.team.update({ where: { id: teamId }, data: { name: teamName } });
  await audit({ actorId: user.id, orgId: event.orgId, eventId, action: 'team.updated', entity: 'team', entityId: teamId, metadata: { fields: ['name'], by: 'leader' } });
}

export async function removeTeammate(user: { id: string; email: string }, eventId: string, userId: string) {
  const { event, teamId } = await leaderOf(user, eventId);
  if (userId === user.id) throw HttpError.badRequest('Use "Leave team" to leave');
  await removeMember(eventId, teamId, userId);
  await audit({ actorId: user.id, orgId: event.orgId, eventId, action: 'team.member_removed', entity: 'team', entityId: teamId, metadata: { userId, by: 'leader' } });
}
