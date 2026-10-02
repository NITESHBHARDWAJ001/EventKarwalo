import { prisma } from '../../database/prisma';
import { formDefinitionSchema } from '../forms/form-definition';

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Registrations grouped by status, plus a day-by-day trend for the last 30 days of activity.
 * Scoped to REGISTRATION-purpose forms only — a feedback or general-purpose form's submissions are not
 * "registrations" and must not inflate (or worse, misleadingly pad) the approved/pending/rejected counts.
 */
async function registrationStats(eventId: string) {
  const [byStatus, submissions] = await Promise.all([
    prisma.formSubmission.groupBy({ by: ['status'], where: { eventId, form: { purpose: 'REGISTRATION' } }, _count: { _all: true } }),
    prisma.formSubmission.findMany({ where: { eventId, form: { purpose: 'REGISTRATION' } }, select: { submittedAt: true }, orderBy: { submittedAt: 'asc' } }),
  ]);
  const counts = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const trendMap = new Map<string, number>();
  for (const s of submissions) trendMap.set(dayKey(s.submittedAt), (trendMap.get(dayKey(s.submittedAt)) ?? 0) + 1);
  const trend = [...trendMap.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-30).map(([date, count]) => ({ date, count }));

  return {
    total,
    approved: counts.APPROVED ?? 0,
    rejected: counts.REJECTED ?? 0,
    pending: (counts.SUBMITTED ?? 0) + (counts.UNDER_REVIEW ?? 0),
    archived: counts.ARCHIVED ?? 0,
    trend,
  };
}

/** Per-form submission counts, so "form submissions" isn't just one undifferentiated number. */
async function formStats(eventId: string) {
  const forms = await prisma.form.findMany({
    where: { eventId }, select: { id: true, name: true, purpose: true, status: true, _count: { select: { submissions: true } } }, orderBy: { createdAt: 'asc' },
  });
  return forms.map((f) => ({ id: f.id, name: f.name, purpose: f.purpose, status: f.status, submissions: f._count.submissions }));
}

/** Attendance per scope (entrance + each scheduled session), so "sub-event participation" is visible per session. */
async function attendanceStats(eventId: string) {
  const [approved, entrance, perScope, sessions] = await Promise.all([
    prisma.formSubmission.count({ where: { eventId, status: 'APPROVED' } }),
    prisma.attendance.count({ where: { eventId, scope: 'EVENT' } }),
    prisma.attendance.groupBy({ by: ['scope'], where: { eventId }, _count: { _all: true } }),
    prisma.subEvent.findMany({ where: { eventId }, select: { id: true, name: true } }),
  ]);
  const nameOf = new Map(sessions.map((s) => [s.id, s.name]));
  const bySession = perScope.filter((s) => s.scope !== 'EVENT').map((s) => ({ id: s.scope, name: nameOf.get(s.scope) ?? 'Unknown session', checkedIn: s._count._all }));
  return {
    approved, checkedIn: entrance, rate: approved > 0 ? Math.round((entrance / approved) * 1000) / 10 : null,
    bySession: bySession.sort((a, b) => b.checkedIn - a.checkedIn),
  };
}

/** Task completion by status, split from "everything else" because it answers its own question ("is the event ready?"). */
async function taskStats(eventId: string) {
  const rows = await prisma.task.groupBy({ by: ['status'], where: { eventId }, _count: { _all: true } });
  const counts = Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  const total = Object.values(counts).reduce((a: number, b) => a + (b as number), 0);
  const completed = (counts.COMPLETED as number) ?? 0;
  return {
    total, todo: (counts.TODO as number) ?? 0, inProgress: (counts.IN_PROGRESS as number) ?? 0,
    blocked: (counts.BLOCKED as number) ?? 0, completed, completionRate: total > 0 ? Math.round((completed / total) * 1000) / 10 : null,
  };
}

/** Average + distribution for every rating-type question on published feedback forms. Nothing meaningless: only real numbers from real responses. */
async function feedbackStats(eventId: string) {
  const allFeedbackForms = await prisma.form.findMany({ where: { eventId, purpose: 'FEEDBACK' } });
  const forms = allFeedbackForms.filter((f) => f.publishedDefinition !== null);
  const out: { formId: string; formName: string; responses: number; questions: { key: string; label: string; average: number; max: number; distribution: number[] }[] }[] = [];

  for (const form of forms) {
    const def = formDefinitionSchema.safeParse(form.publishedDefinition);
    if (!def.success) continue;
    const ratingFields = def.data.fields.filter((f) => f.type === 'rating');
    if (ratingFields.length === 0) continue;
    const submissions = await prisma.formSubmission.findMany({ where: { formId: form.id, status: { notIn: ['ARCHIVED', 'DRAFT'] } }, select: { data: true } });
    if (submissions.length === 0) { out.push({ formId: form.id, formName: form.name, responses: 0, questions: [] }); continue; }

    const questions = ratingFields.map((f) => {
      const max = f.validation?.max ?? 5;
      const values = submissions.map((s) => (s.data as Record<string, unknown>)[f.key]).filter((v): v is number => typeof v === 'number');
      const distribution = Array.from({ length: max }, (_, i) => values.filter((v) => v === i + 1).length);
      const average = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : 0;
      return { key: f.key, label: f.label, average, max, distribution };
    });
    out.push({ formId: form.id, formName: form.name, responses: submissions.length, questions });
  }
  return out;
}

export async function eventAnalytics(eventId: string) {
  const [registrations, forms, attendance, tasks, feedback] = await Promise.all([
    registrationStats(eventId), formStats(eventId), attendanceStats(eventId), taskStats(eventId), feedbackStats(eventId),
  ]);
  return { registrations, forms, attendance, tasks, feedback };
}
