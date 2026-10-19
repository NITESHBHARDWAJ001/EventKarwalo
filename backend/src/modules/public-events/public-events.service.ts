import { z } from 'zod';
import type { Event, Prisma, SubmissionStatus } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { assigneesFor } from '../assignments/assignments.service';
import { isLive } from '../announcements/audience';
import { resolveFeatureFlags } from '../feature-flags/feature-flags.service';
import { formDefinitionSchema, type FormDefinition } from '../forms/form-definition';
import { createSubmission, PUBLIC_REF_PATTERN } from '../submissions/submissions.service';
import { resolveTheme } from '../themes/themes.service';
import { STATUS_LABEL } from '../portal/portal.service';
import { readSharing, openState } from '../forms/form-sharing';
import { contentBlockHasData, effectiveSections, isEventBlock, isSectionOn, publicBlockView, readPublicConfig, resolveBlocks, type PublicConfig } from './public-config';
import type { ThemeOverride } from '../themes/theme.schema';

/** Events in these statuses have a public page. Draft and archived events don't exist as far as the public is concerned. */
const PUBLIC_STATUSES = ['PUBLISHED', 'LIVE', 'COMPLETED'] as const;

export type RegistrationState =
  | { available: true; form: { name: string; description: string | null; definition: FormDefinition } }
  | { available: false; reason: 'closed' | 'full' | 'no_form' };

type Registration = { state: RegistrationState; formId: string | null; closesAt: string | null; note: string | null; spotsLeft: number | null };

async function registrationFor(event: Event, config: PublicConfig, flags: { registration_enabled: boolean }): Promise<Registration | null> {
  if (!flags.registration_enabled) return null;
  const reg = config.registration ?? {};
  const form = await prisma.form.findFirst({
    where: {
      eventId: event.id, status: 'PUBLISHED',
      ...(reg.formId ? { id: reg.formId } : { purpose: 'REGISTRATION' }),
    },
    orderBy: { createdAt: 'asc' },
  });
  const base = { closesAt: reg.closesAt ? reg.closesAt.toISOString() : null, note: reg.note ?? null, spotsLeft: null as number | null };
  if (!form?.publishedDefinition) return { ...base, formId: null, state: { available: false, reason: 'no_form' } };

  if (event.status === 'COMPLETED' || reg.open === false || (reg.closesAt && reg.closesAt < new Date())) {
    return { ...base, formId: form.id, state: { available: false, reason: 'closed' } };
  }
  let spotsLeft: number | null = null;
  if (reg.limit) {
    const taken = await prisma.formSubmission.count({ where: { formId: form.id, status: { notIn: ['REJECTED', 'ARCHIVED', 'DRAFT'] } } });
    spotsLeft = Math.max(0, reg.limit - taken);
    if (spotsLeft === 0) return { ...base, formId: form.id, spotsLeft, state: { available: false, reason: 'full' } };
  }
  return {
    ...base, formId: form.id, spotsLeft,
    state: { available: true, form: { name: form.name, description: form.description, definition: formDefinitionSchema.parse(form.publishedDefinition) } },
  };
}

/** Registration rules for an event, or null when the module/section is off. Used by the page and by the register/upload endpoints. */
async function resolveRegistration(event: Event): Promise<Registration | null> {
  const flags = await resolveFeatureFlags({ orgId: event.orgId, eventId: event.id });
  if (!flags.public_page_enabled) throw HttpError.notFound('Event not found');
  const config = readPublicConfig(event.publicConfig);
  if (!isSectionOn(config, 'registration')) return null;
  return registrationFor(event, config, flags);
}

export type FeedbackState =
  | { available: true; form: { name: string; description: string | null; definition: FormDefinition } }
  | { available: false; reason: 'no_form' };
type Feedback = { state: FeedbackState; formId: string | null; note: string | null };

async function feedbackFor(event: Event, config: PublicConfig, flags: { feedback_enabled: boolean }): Promise<Feedback | null> {
  if (!flags.feedback_enabled) return null;
  const fb = config.feedback ?? {};
  const form = await prisma.form.findFirst({
    where: { eventId: event.id, status: 'PUBLISHED', ...(fb.formId ? { id: fb.formId } : { purpose: 'FEEDBACK' }) },
    orderBy: { createdAt: 'asc' },
  });
  const note = fb.note ?? null;
  if (!form?.publishedDefinition) return { formId: null, note, state: { available: false, reason: 'no_form' } };
  return { formId: form.id, note, state: { available: true, form: { name: form.name, description: form.description, definition: formDefinitionSchema.parse(form.publishedDefinition) } } };
}

async function resolveFeedback(event: Event): Promise<Feedback | null> {
  const flags = await resolveFeatureFlags({ orgId: event.orgId, eventId: event.id });
  if (!flags.public_page_enabled) throw HttpError.notFound('Event not found');
  const config = readPublicConfig(event.publicConfig);
  if (!isSectionOn(config, 'feedback')) return null;
  return feedbackFor(event, config, flags);
}

/**
 * Everything the public page shows, built from an explicit whitelist:
 * no user ids, emails, submissions, internal ids of staff, tasks or drafts ever appear here.
 * `preview` skips the "is it published" gate so organizers can see their draft page.
 */
/** Unsaved changes from the editor, rendered exactly as they would look if saved. Never stored. */
export interface PageDraft { config?: PublicConfig; theme?: ThemeOverride; coverImageUrl?: string | null }

export async function buildPublicEvent(event: Event & { org: { name: string; logoUrl: string | null } }, opts: { preview: boolean; draft?: PageDraft }) {
  if (opts.draft?.coverImageUrl !== undefined) event = { ...event, coverImageUrl: opts.draft.coverImageUrl };
  const [flags, resolvedTheme] = await Promise.all([
    resolveFeatureFlags({ orgId: event.orgId, eventId: event.id }),
    resolveTheme({ orgId: event.orgId, eventId: event.id }),
  ]);
  if (!opts.preview && !flags.public_page_enabled) throw HttpError.notFound('Event not found');

  const theme = opts.draft?.theme ? { ...resolvedTheme, ...opts.draft.theme } : resolvedTheme;
  const config = opts.draft?.config ?? readPublicConfig(event.publicConfig);
  const [subEvents, announcements] = await Promise.all([
    prisma.subEvent.findMany({
      where: { eventId: event.id },
      select: { id: true, parentId: true, kind: true, name: true, description: true, startsAt: true, endsAt: true, location: true, position: true },
      orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { position: 'asc' }],
    }),
    flags.announcements_enabled
      ? prisma.announcement.findMany({
          where: { eventId: event.id, isPublic: true, publishedAt: { not: null } },
          select: { id: true, title: true, content: true, priority: true, publishedAt: true, expiresAt: true },
          orderBy: { publishedAt: 'desc' }, take: 20,
        })
      : Promise.resolve([]),
  ]);

  const speakersBySub: Awaited<ReturnType<typeof assigneesFor>> = flags.schedule_enabled
    ? await assigneesFor(event.id, 'SUB_EVENT', subEvents.map((s) => s.id), 'speaker')
    : new Map();
  const speakerNames = (id: string): string[] => (speakersBySub.get(id) ?? []).map((p) => p.name);

  const scheduled = flags.schedule_enabled ? subEvents.filter((s) => s.startsAt && s.endsAt) : [];
  const schedule = scheduled.map((s) => ({
    id: s.id, name: s.name, kind: s.kind, startsAt: s.startsAt, endsAt: s.endsAt, location: s.location, speakers: speakerNames(s.id),
  }));

  const speakerMap = new Map<string, { name: string; sessions: { name: string; startsAt: Date | null }[] }>();
  for (const s of subEvents) {
    for (const p of speakersBySub.get(s.id) ?? []) {
      const entry = speakerMap.get(p.id) ?? { name: p.name, sessions: [] };
      entry.sessions.push({ name: s.name, startsAt: s.startsAt });
      speakerMap.set(p.id, entry);
    }
  }
  const speakers = [...speakerMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  const structure = subEvents
    .filter((s) => !s.parentId)
    .map((s) => ({
      id: s.id, name: s.name, kind: s.kind, description: s.description, location: s.location, startsAt: s.startsAt,
      children: subEvents.filter((c) => c.parentId === s.id).map((c) => ({ id: c.id, name: c.name, kind: c.kind, startsAt: c.startsAt })),
    }));

  const contact = config.contact ?? {};
  const hasContact = Boolean(contact.email || contact.phone || contact.website || Object.values(contact.social ?? {}).some(Boolean));
  const feedbackFormExists = flags.feedback_enabled
    ? Boolean(await prisma.form.findFirst({
        where: { eventId: event.id, status: 'PUBLISHED', ...(config.feedback?.formId ? { id: config.feedback.formId } : { purpose: 'FEEDBACK' }) },
        select: { id: true },
      }))
    : false;
  // Shareable forms that are currently open: listed on the page, opened at /f/:code.
  const sharedForms = flags.forms_enabled
    ? (await Promise.all(
        (await prisma.form.findMany({
          where: { eventId: event.id, status: 'PUBLISHED', purpose: 'GENERAL', publicCode: { not: null } },
          select: { id: true, name: true, description: true, publicCode: true, publicSettings: true }, orderBy: { createdAt: 'asc' },
        })).map(async (f) => {
          const sharing = readSharing(f.publicSettings);
          return sharing.enabled && (await openState(f.id, sharing)).open ? { name: f.name, description: f.description, code: f.publicCode! } : null;
        }),
      )).filter((f): f is { name: string; description: string | null; code: string } => f !== null)
    : [];
  const sections = effectiveSections(config, {
    hasSponsors: (config.sponsors?.length ?? 0) > 0, hasFaqs: (config.faqs?.length ?? 0) > 0, hasContact,
    hasSpeakers: speakers.length > 0, hasSchedule: schedule.length > 0, hasSubEvents: structure.length > 0,
    hasFeedbackForm: feedbackFormExists, hasForms: sharedForms.length > 0,
  });

  const registration = sections.registration ? await registrationFor(event, config, flags) : null;
  if (!registration) sections.registration = false;
  const feedback = sections.feedback ? await feedbackFor(event, config, flags) : null;
  if (!feedback) sections.feedback = false;

  // The blocks the visitor actually sees: the organizer's order, minus hidden ones and ones with nothing to show.
  const blocks = resolveBlocks(config)
    .filter((b) => !b.hidden && (isEventBlock(b.type) ? sections[b.type] : contentBlockHasData(b, event)))
    .map(publicBlockView);

  return {
    event: {
      name: event.name, slug: event.slug, category: event.category, description: event.description,
      startsAt: event.startsAt, endsAt: event.endsAt, location: event.location, coverImageUrl: event.coverImageUrl,
      status: event.status, organizer: { name: event.org.name, logoUrl: event.org.logoUrl },
    },
    theme, sections,
    layout: config.layout ?? 'top',
    blocks,
    /** Kept for older clients: every event section, in page order (as before blocks existed). */
    order: resolveBlocks(config).filter((b) => isEventBlock(b.type)).map((b) => b.type),
    hero: config.hero ?? {},
    venue: config.venue ?? {},
    contact,
    faqs: config.faqs ?? [],
    sponsors: config.sponsors ?? [],
    announcements: announcements.filter((a) => isLive(a)).map(({ expiresAt: _e, ...a }) => a),
    schedule, speakers, structure,
    registration: registration && { ...registration.state, closesAt: registration.closesAt, note: registration.note, spotsLeft: registration.spotsLeft },
    feedback: feedback && { ...feedback.state, note: feedback.note },
    forms: sections.forms ? sharedForms : [],
    preview: opts.preview,
    // Staff previews also learn which sections have content, so the editor can say "nothing to show yet".
    ...(opts.preview ? { presence: { schedule: schedule.length > 0, speakers: speakers.length > 0, subEvents: structure.length > 0, sponsors: (config.sponsors?.length ?? 0) > 0, faqs: (config.faqs?.length ?? 0) > 0, contact: hasContact, forms: sharedForms.length > 0, feedback: feedbackFormExists, announcements: announcements.some((a) => isLive(a)) } } : {}),
  };
}

async function findPublicEvent(slug: string) {
  const event = await prisma.event.findUnique({ where: { slug }, include: { org: { select: { name: true, logoUrl: true } } } });
  if (!event || !(PUBLIC_STATUSES as readonly string[]).includes(event.status)) throw HttpError.notFound('Event not found');
  return event;
}

export async function getPublicEvent(slug: string) {
  return buildPublicEvent(await findPublicEvent(slug), { preview: false });
}

/** For staff previews: the same payload, without the published-only gate. Caller has already authorised + scoped the event. */
export async function previewEvent(orgId: string, eventId: string, draft?: PageDraft) {
  const event = await prisma.event.findFirst({ where: { id: eventId, orgId }, include: { org: { select: { name: true, logoUrl: true } } } });
  if (!event) throw HttpError.notFound('Event not found');
  return buildPublicEvent(event, { preview: true, draft });
}

// ---------------------------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------------------------

export class RegistrationError extends HttpError {}

/** The form's first email question — used to stop the same address registering twice. */
function emailKey(def: FormDefinition): string | null {
  return def.fields.find((f) => f.type === 'email')?.key ?? null;
}

export async function registerPublic(slug: string, body: { data: Record<string, unknown>; website?: string }, ctx: { userAgent?: string }) {
  // Honeypot: real people never see or fill this field. Pretend it worked so bots learn nothing.
  if (body.website) return { reference: 'XXXX-XXXX-XXXX', status: 'received' as const, honeypot: true };

  const event = await findPublicEvent(slug);
  const reg = await resolveRegistration(event);
  if (!reg || !reg.state.available || !reg.formId) {
    throw new RegistrationError(409, reg && !reg.state.available && reg.state.reason === 'full' ? 'Registration is full' : 'Registration is closed', 'REGISTRATION_CLOSED');
  }
  const formId = reg.formId;

  const key = emailKey(reg.state.form.definition);
  const email = key && typeof body.data[key] === 'string' ? (body.data[key] as string).trim().toLowerCase() : null;
  if (key && email) {
    const dup = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "FormSubmission"
      WHERE "formId" = ${formId} AND lower(data ->> ${key}) = ${email} AND status NOT IN ('REJECTED', 'ARCHIVED') LIMIT 1`;
    // Deliberately generic and without the existing reference: the reference is the secret that unlocks status.
    if (dup.length) throw new RegistrationError(409, 'This email address is already registered for the event', 'ALREADY_REGISTERED');
  }

  const submission = await createSubmission({
    eventId: event.id, formId, data: body.data,
    metadata: { source: 'public', userAgent: (ctx.userAgent ?? '').slice(0, 200) } as Prisma.InputJsonValue,
  });
  await audit({ orgId: event.orgId, eventId: event.id, action: 'registration.received', entity: 'submission', entityId: submission.id, metadata: { source: 'public' } });
  return { reference: submission.publicRef!, status: 'received' as const, honeypot: false };
}

export class FeedbackError extends HttpError {}

/** Anonymous, open feedback — no dedup, no capacity, no status to track (feedback isn't approved/rejected). */
export async function submitFeedbackPublic(slug: string, body: { data: Record<string, unknown>; website?: string }, ctx: { userAgent?: string }) {
  if (body.website) return { status: 'received' as const, honeypot: true };

  const event = await findPublicEvent(slug);
  const fb = await resolveFeedback(event);
  if (!fb || !fb.state.available || !fb.formId) throw new FeedbackError(409, 'Feedback is not open for this event', 'FEEDBACK_CLOSED');

  const submission = await createSubmission({
    eventId: event.id, formId: fb.formId, data: body.data,
    metadata: { source: 'public-feedback', userAgent: (ctx.userAgent ?? '').slice(0, 200) } as Prisma.InputJsonValue,
  });
  await audit({ orgId: event.orgId, eventId: event.id, action: 'feedback.received', entity: 'submission', entityId: submission.id, metadata: { source: 'public' } });
  return { status: 'received' as const, honeypot: false };
}



/** Status only. Never returns the registrant's answers, name or email. */
export async function registrationStatus(ref: string) {
  const normalized = ref.trim().toUpperCase();
  if (!PUBLIC_REF_PATTERN.test(normalized)) throw HttpError.notFound('Registration not found');
  const s = await prisma.formSubmission.findUnique({ where: { publicRef: normalized }, select: { id: true, status: true, submittedAt: true, eventId: true } });
  if (!s) throw HttpError.notFound('Registration not found');
  const event = await prisma.event.findUniqueOrThrow({ where: { id: s.eventId }, select: { name: true, slug: true, startsAt: true, location: true } });
  // An approved registrant sees their own QR pass and, once issued, their certificate — the reference code is the
  // secret that proves it's theirs; nothing else about them is ever returned from this lookup.
  const [pass, certificate] = await Promise.all([
    s.status === 'APPROVED' ? prisma.qrPass.findFirst({ where: { subjectType: 'SUBMISSION', subjectId: s.id, status: 'ACTIVE' }, select: { token: true } }) : null,
    prisma.certificate.findFirst({
      where: { subjectType: 'SUBMISSION', subjectId: s.id, issuedAt: { not: null }, revokedAt: null },
      select: { verifyCode: true, imageUrl: true },
    }),
  ]);
  return {
    reference: normalized, status: STATUS_LABEL[s.status], submittedAt: s.submittedAt, event,
    ...(pass ? { pass: { token: pass.token } } : {}),
    ...(certificate?.imageUrl ? { certificate: { verifyCode: certificate.verifyCode, imageUrl: certificate.imageUrl } } : {}),
  };
}

/** Public certificate verification by its own code — never by registration reference. Whitelisted, no other data. */
export async function verifyPublicCertificate(code: string) {
  const normalized = code.trim().toUpperCase();
  if (!PUBLIC_REF_PATTERN.test(normalized)) return { valid: false as const };
  const cert = await prisma.certificate.findUnique({
    where: { verifyCode: normalized },
    select: { recipientName: true, eventName: true, imageUrl: true, issuedAt: true, revokedAt: true, template: { select: { name: true } } },
  });
  if (!cert || !cert.issuedAt || cert.revokedAt) return { valid: false as const };
  return { valid: true as const, recipientName: cert.recipientName, eventName: cert.eventName, templateName: cert.template.name, imageUrl: cert.imageUrl, issuedAt: cert.issuedAt };
}

/** Signed upload for a registrant — only if the live registration form actually has a file/image question. */
export async function publicUploadFolder(slug: string): Promise<string> {
  const event = await findPublicEvent(slug);
  const reg = await resolveRegistration(event);
  if (!reg || !reg.state.available || !reg.state.form.definition.fields.some((f) => f.type === 'file' || f.type === 'image')) {
    throw HttpError.forbidden('Uploads are not available');
  }
  return `event-karwalo/public/${event.id}`;
}

// ---------------------------------------------------------------------------------------------
// Public directory: the events anyone can browse without an account.
// ---------------------------------------------------------------------------------------------

export const directoryQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  when: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
});

type Timing = 'upcoming' | 'past' | 'all';

function timingFilter(when: Timing, now: Date): Prisma.EventWhereInput[] {
  if (when === 'upcoming') return [{ OR: [{ endsAt: { gte: now } }, { endsAt: null, startsAt: { gte: now } }, { endsAt: null, startsAt: null }] }];
  if (when === 'past') return [{ OR: [{ endsAt: { lt: now } }, { endsAt: null, startsAt: { lt: now } }] }];
  return [];
}

const EVENT_CARD = {
  id: true, orgId: true, name: true, slug: true, category: true, startsAt: true, endsAt: true, location: true, coverImageUrl: true, status: true,
  org: { select: { name: true, slug: true, logoUrl: true } },
} satisfies Prisma.EventSelect;

/** Public statuses + not switched off by the organizer. The one place that decides what the public can browse. */
async function visibleEvents(extra: Prisma.EventWhereInput[], order: 'asc' | 'desc', take: number) {
  const candidates = await prisma.event.findMany({
    where: { status: { in: [...PUBLIC_STATUSES] }, org: { isActive: true }, AND: extra }, take, orderBy: { startsAt: order }, select: EVENT_CARD,
  });
  const flags = await Promise.all(candidates.map(async (e) => (await resolveFeatureFlags({ orgId: e.orgId, eventId: e.id })).public_page_enabled));
  return candidates.filter((_, i) => flags[i]);
}

const card = (e: Awaited<ReturnType<typeof visibleEvents>>[number]) => ({
  name: e.name, slug: e.slug, category: e.category, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location,
  coverImageUrl: e.coverImageUrl, status: e.status, organizer: { name: e.org.name, slug: e.org.slug, logoUrl: e.org.logoUrl },
});

export async function listPublicEvents(query: z.infer<typeof directoryQuerySchema>) {
  const search: Prisma.EventWhereInput[] = query.q
    ? [{ OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { location: { contains: query.q, mode: 'insensitive' } }, { category: { contains: query.q, mode: 'insensitive' } }] }]
    : [];
  const events = await visibleEvents([...search, ...timingFilter(query.when, new Date())], query.when === 'past' ? 'desc' : 'asc', 100);
  return { events: events.slice(0, 48).map(card) };
}

export const orgDirectoryQuerySchema = z.object({ q: z.string().trim().max(80).optional() });

const ORG_PROFILE = { name: true, slug: true, type: true, logoUrl: true, description: true, website: true, city: true } satisfies Prisma.OrganizationSelect;

/** Organizations that have at least one publicly listed event. Nothing is listed until an organizer publishes something. */
export async function listPublicOrganizations(query: z.infer<typeof orgDirectoryQuerySchema>) {
  const events = await visibleEvents([], 'desc', 300);
  const now = new Date();
  const byOrg = new Map<string, { total: number; upcoming: number }>();
  for (const e of events) {
    const c = byOrg.get(e.orgId) ?? { total: 0, upcoming: 0 };
    c.total += 1;
    if ((e.endsAt ?? e.startsAt ?? now) >= now) c.upcoming += 1;
    byOrg.set(e.orgId, c);
  }
  if (byOrg.size === 0) return { organizations: [] };
  const orgs = await prisma.organization.findMany({
    where: {
      id: { in: [...byOrg.keys()] },
      ...(query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' as const } }, { city: { contains: query.q, mode: 'insensitive' as const } }, { description: { contains: query.q, mode: 'insensitive' as const } }] } : {}),
    },
    select: { id: true, ...ORG_PROFILE }, orderBy: { name: 'asc' },
  });
  return {
    organizations: orgs.map(({ id, description, ...o }) => ({
      ...o, description: description ? description.slice(0, 200) : null, eventCount: byOrg.get(id)!.total, upcomingCount: byOrg.get(id)!.upcoming,
    })),
  };
}

export async function getPublicOrganization(slug: string) {
  const org = await prisma.organization.findFirst({ where: { slug, isActive: true }, select: { id: true, ...ORG_PROFILE } });
  if (!org) throw HttpError.notFound('Organization not found');
  const events = await visibleEvents([{ orgId: org.id }], 'desc', 100);
  // An organization with nothing public isn't listed, so it doesn't have a public page either.
  if (events.length === 0) throw HttpError.notFound('Organization not found');
  const { id: _id, ...profile } = org;
  return { organization: profile, events: events.map(card) };
}
