import type { ParticipantType, SubmissionStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { audienceMatches, isLive } from '../announcements/audience';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import { PUBLIC_REF_PATTERN } from '../submissions/submissions.service';
import { resolveTheme } from '../themes/themes.service';
import { openState, readSharing } from '../forms/form-sharing';
import { shiftsForPortal } from '../shifts/shifts.service';
import { readPortalSettings, visibleCards, welcomeNotes } from './portal-settings';
import { myTeam } from '../teams/teams.service';
import { resultsForTeam } from '../judging/judging.service';

/**
 * The participant portal: what a person sees about an event they registered for.
 * Two ways in, one shape out:
 *   - guest: the registration reference code (the secret) opens ONE registration, read-only;
 *   - account: everything registered under the account's email, plus tasks and assignments.
 */

export const STATUS_LABEL: Record<SubmissionStatus, 'received' | 'in_review' | 'approved' | 'not_approved' | 'closed'> = {
  DRAFT: 'received', SUBMITTED: 'received', UNDER_REVIEW: 'in_review', APPROVED: 'approved', REJECTED: 'not_approved', ARCHIVED: 'closed',
};

/**
 * The email an account is matched to registrations by. Kept in ONE place on purpose: today it is the address typed at
 * sign-up (not verified). When email verification exists, this is the only line that has to start requiring it.
 */
export function linkedEmail(user: { email: string }): string {
  return user.email.trim().toLowerCase();
}

/**
 * What counts as "a way of joining the event": registrations, plus applications whose form says the person becomes a
 * volunteer / performer / speaker / judge. Never feedback, never plain general forms, never half-finished drafts.
 */
const registrationWhere = {
  status: { not: 'DRAFT' as const },
  OR: [
    { form: { purpose: 'REGISTRATION' as const } },
    { participantType: { not: 'ATTENDEE' as const }, form: { purpose: { not: 'FEEDBACK' as const } } },
  ],
};

/** What the person is at the event, as the role keys the announcement audiences already understand. */
const ROLE_KEY: Record<ParticipantType, string[]> = {
  ATTENDEE: ['participant'], VOLUNTEER: ['volunteer', 'participant'], PERFORMER: ['speaker', 'participant'], SPEAKER: ['speaker', 'participant'], JUDGE: ['judge', 'participant'],
};

const RANK: Record<string, number> = { approved: 4, in_review: 3, received: 2, not_approved: 1, closed: 0 };

export async function listParticipations(user: { email: string }) {
  const subs = await prisma.formSubmission.findMany({
    where: { emailNormalized: linkedEmail(user), ...registrationWhere },
    select: { status: true, participantType: true, eventId: true },
  });
  const events = await prisma.event.findMany({
    where: { id: { in: [...new Set(subs.map((s) => s.eventId))] } },
    select: { id: true, name: true, slug: true, startsAt: true, endsAt: true, location: true, coverImageUrl: true, org: { select: { name: true, logoUrl: true } } },
  });
  const byId = new Map(events.map((e) => [e.id, e]));
  const grouped = new Map<string, { types: Set<ParticipantType>; best: string; count: number }>();
  for (const s of subs) {
    const cur = grouped.get(s.eventId) ?? { types: new Set<ParticipantType>(), best: 'closed', count: 0 };
    cur.types.add(s.participantType);
    if (RANK[STATUS_LABEL[s.status]]! > RANK[cur.best]!) cur.best = STATUS_LABEL[s.status];
    cur.count++;
    grouped.set(s.eventId, cur);
  }
  const now = Date.now();
  const rows = [...grouped.entries()].flatMap(([id, v]) => {
    const e = byId.get(id);
    if (!e) return [];
    return [{
      event: { name: e.name, slug: e.slug, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location, coverImageUrl: e.coverImageUrl, organizer: e.org },
      types: [...v.types], status: v.best, registrations: v.count,
      upcoming: !e.endsAt || e.endsAt.getTime() >= now,
    }];
  });
  // Upcoming first (soonest), then past (most recent).
  const t = (r: (typeof rows)[number]) => r.event.startsAt?.getTime() ?? 0;
  return rows.sort((a, b) => (a.upcoming === b.upcoming ? (a.upcoming ? t(a) - t(b) : t(b) - t(a)) : a.upcoming ? -1 : 1));
}

type SubRow = Awaited<ReturnType<typeof loadSubs>>[number];
const loadSubs = (where: object) =>
  prisma.formSubmission.findMany({ where, select: { id: true, eventId: true, publicRef: true, status: true, participantType: true, submittedAt: true, form: { select: { name: true } } }, orderBy: { submittedAt: 'asc' } });

/** Account view: everything under the account's email for one event. */
export async function accountView(user: { id: string; email: string; name: string }, slug: string) {
  const event = await prisma.event.findUnique({ where: { slug }, select: { id: true } });
  if (!event) throw HttpError.notFound('Event not found');
  const subs = await loadSubs({ eventId: event.id, emailNormalized: linkedEmail(user), ...registrationWhere });
  if (!subs.length) throw HttpError.notFound('Event not found'); // same answer as "no such event": nothing to learn about it
  return buildView(event.id, subs, user);
}

/** Guest view: one registration, opened by its reference code. Read-only. */
export async function guestView(ref: string) {
  const normalized = ref.trim().toUpperCase();
  if (!PUBLIC_REF_PATTERN.test(normalized)) throw HttpError.notFound('Registration not found');
  const subs = await loadSubs({ publicRef: normalized, ...registrationWhere });
  if (!subs.length) throw HttpError.notFound('Registration not found');
  return buildView(subs[0]!.eventId, subs, null);
}

async function buildView(eventId: string, subs: SubRow[], user: { id: string; name: string; email: string } | null) {
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: eventId },
    select: { id: true, orgId: true, name: true, slug: true, description: true, startsAt: true, endsAt: true, location: true, coverImageUrl: true, status: true, portalSettings: true, org: { select: { name: true, logoUrl: true } } },
  });
  const flags = await resolveFeatureFlags({ orgId: event.orgId, eventId });
  const types = [...new Set(subs.map((s) => s.participantType))];
  const approved = subs.some((s) => s.status === 'APPROVED');
  const roleKeys = [...new Set(types.flatMap((t) => ROLE_KEY[t]))];
  const submissionIds = subs.map((s) => s.id);

  // Assignments only exist for people with an account: guests get the general, whole-event view.
  const assignments = user
    ? await prisma.assignment.findMany({ where: { eventId, assigneeType: 'USER', assigneeId: user.id, targetType: { in: ['SUB_EVENT', 'TASK'] } } })
    : [];
  const mySubEventIds = assignments.filter((a) => a.targetType === 'SUB_EVENT').map((a) => a.targetId);
  const myTaskIds = assignments.filter((a) => a.targetType === 'TASK').map((a) => a.targetId);

  const [theme, subEvents, announcements, tasks, passes, certs] = await Promise.all([
    resolveTheme({ orgId: event.orgId, eventId }),
    flags.schedule_enabled
      ? prisma.subEvent.findMany({ where: { eventId, startsAt: { not: null }, endsAt: { not: null } }, select: { id: true, name: true, kind: true, startsAt: true, endsAt: true, location: true }, orderBy: { startsAt: 'asc' } })
      : Promise.resolve([]),
    // Non-public announcements are for people who are actually in: approved registrations only.
    flags.announcements_enabled && approved
      ? prisma.announcement.findMany({ where: { eventId, publishedAt: { not: null } }, select: { id: true, title: true, content: true, priority: true, audience: true, subEventId: true, publishedAt: true, expiresAt: true }, orderBy: { publishedAt: 'desc' }, take: 50 })
      : Promise.resolve([]),
    myTaskIds.length && flags.tasks_enabled
      ? prisma.task.findMany({ where: { id: { in: myTaskIds }, eventId }, select: { id: true, title: true, description: true, priority: true, status: true, dueAt: true, subEventId: true }, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }] })
      : Promise.resolve([]),
    prisma.qrPass.findMany({ where: { subjectType: 'SUBMISSION', subjectId: { in: submissionIds }, status: 'ACTIVE' }, select: { subjectId: true, token: true, label: true } }),
    prisma.certificate.findMany({ where: { subjectType: 'SUBMISSION', subjectId: { in: submissionIds }, issuedAt: { not: null }, revokedAt: null }, select: { verifyCode: true, imageUrl: true, recipientName: true } }),
  ]);

  // To-dos: shared forms the organizer pointed at this kind of person (tech rider, availability, slides, ...).
  const todos = approved && flags.forms_enabled ? await buildTodos(eventId, types, user ? linkedEmail(user) : null, submissionIds) : [];

  // Shifts: signed-in, approved volunteers only (guests have no account to put on a roster).
  const shifts = user && approved ? await shiftsForPortal(eventId, event.orgId, user) : [];

  // Team and results: signed-in, approved people, when the organizer switched teams on.
  const team = user && approved ? await myTeam(eventId, event.orgId, user) : null;
  const results = team?.team ? await resultsForTeam(eventId, team.team.id) : [];

  const roleByTarget = new Map(assignments.filter((a) => a.targetType === 'SUB_EVENT').map((a) => [a.targetId, a.role]));
  const view = {
    event: { name: event.name, slug: event.slug, description: event.description, startsAt: event.startsAt, endsAt: event.endsAt, location: event.location, coverImageUrl: event.coverImageUrl, organizer: event.org },
    theme,
    person: user ? { name: user.name } : null,
    types,
    registrations: subs.map((s) => ({ reference: s.publicRef, form: s.form.name, type: s.participantType, status: STATUS_LABEL[s.status], submittedAt: s.submittedAt })),
    passes: passes.map((p) => ({ token: p.token, label: p.label })),
    certificates: certs.filter((c) => c.imageUrl).map((c) => ({ verifyCode: c.verifyCode, imageUrl: c.imageUrl, recipientName: c.recipientName })),
    schedule: subEvents.map((s) => ({ ...s, mine: mySubEventIds.includes(s.id), myRole: roleByTarget.get(s.id) || null })),
    announcements: announcements
      .filter((a) => isLive(a) && audienceMatches({ audience: a.audience, subEventId: a.subEventId }, roleKeys, mySubEventIds))
      .map((a) => ({ id: a.id, title: a.title, content: a.content, priority: a.priority, publishedAt: a.publishedAt })),
    tasks,
    todos,
    shifts,
    team,
    results,
    capabilities: { signedIn: Boolean(user), canUpdateTasks: Boolean(user) && tasks.length > 0 },
  };

  // What this kind of person is allowed to see is decided HERE, not just hidden in the browser.
  const settings = readPortalSettings(event.portalSettings);
  const cards = visibleCards(settings, types);
  return {
    ...view,
    cards,
    welcome: welcomeNotes(settings, types),
    passes: cards.pass ? view.passes : [],
    tasks: cards.tasks ? view.tasks : [],
    shifts: cards.shifts ? view.shifts : [],
    todos: cards.todo ? view.todos : [],
    announcements: cards.updates ? view.announcements : [],
    certificates: cards.certificates ? view.certificates : [],
    schedule: cards.schedule || cards.mySessions ? view.schedule : [],
    team: cards.team ? view.team : null,
    results: cards.results ? view.results : [],
  };
}

const taskStatusSchema = z.object({ status: z.enum(['TODO', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED']) });

/** A person may move THEIR OWN task through its statuses from the portal, and change nothing else about it. */
export async function updateMyTask(user: { id: string; email: string }, taskId: string, body: unknown) {
  const { status } = taskStatusSchema.parse(body);
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { id: true, eventId: true, orgId: true, status: true } });
  const mine = task && await prisma.assignment.findFirst({ where: { eventId: task.eventId, assigneeType: 'USER', assigneeId: user.id, targetType: 'TASK', targetId: task.id } });
  // Must also be registered for the event under this account's email (the portal only serves people who are in).
  const registered = task && await prisma.formSubmission.findFirst({ where: { eventId: task.eventId, emailNormalized: linkedEmail(user), ...registrationWhere }, select: { id: true } });
  if (!task || !mine || !registered) throw HttpError.notFound('Task not found');
  const updated = await prisma.task.update({ where: { id: task.id }, data: { status, completedAt: status === 'COMPLETED' ? new Date() : null }, select: { id: true, status: true } });
  await audit({ actorId: user.id, orgId: task.orgId, eventId: task.eventId, action: 'task.status_changed', entity: 'task', entityId: task.id, metadata: { from: task.status, to: status, via: 'portal' } });
  return updated;
}

/** Organizer sets what a registrant is at the event (drives what their portal shows). */
export async function setParticipantType(actorId: string, orgId: string, eventId: string, formId: string, submissionId: string, type: unknown) {
  const participantType = z.enum(['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE']).parse(type);
  const before = await prisma.formSubmission.findFirst({ where: { id: submissionId, formId, eventId }, select: { participantType: true } });
  if (!before) throw HttpError.notFound('Submission not found');
  if (before.participantType === participantType) return { participantType };
  await prisma.formSubmission.update({ where: { id: submissionId }, data: { participantType } });
  await audit({ actorId, orgId, eventId, action: 'submission.participant_type_changed', entity: 'submission', entityId: submissionId, metadata: { from: before.participantType, to: participantType } });
  return { participantType };
}

/** Shared forms addressed to this person's type that are still open, with "done" when their email already sent it. */
async function buildTodos(eventId: string, types: ParticipantType[], email: string | null, ownSubmissionIds: string[]) {
  const forms = await prisma.form.findMany({
    where: { eventId, status: 'PUBLISHED', purpose: 'GENERAL', publicCode: { not: null } },
    select: { id: true, name: true, description: true, publicCode: true, publicSettings: true },
    orderBy: { createdAt: 'asc' },
  });
  const out: { name: string; description: string | null; code: string; done: boolean | null }[] = [];
  for (const f of forms) {
    const sharing = readSharing(f.publicSettings);
    if (!sharing.enabled || !sharing.portalFor.some((t) => types.includes(t))) continue;
    const done = email ? (await prisma.formSubmission.count({ where: { formId: f.id, emailNormalized: email, status: { not: 'DRAFT' } } })) > 0 : null;
    // A form they applied through is not a to-do for them.
    if (done && (await prisma.formSubmission.count({ where: { id: { in: ownSubmissionIds }, formId: f.id } })) > 0) continue;
    if (!done && !(await openState(f.id, sharing)).open) continue;
    out.push({ name: f.name, description: f.description, code: f.publicCode!, done });
  }
  return out;
}
