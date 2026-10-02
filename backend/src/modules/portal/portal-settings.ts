import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';

/** Cards an organizer can switch off for a kind of person. Status and "your registration" are always shown. */
export const PORTAL_CARDS = ['pass', 'tasks', 'shifts', 'todo', 'mySessions', 'schedule', 'updates', 'certificates', 'feedback', 'team', 'results'] as const;
export type PortalCard = (typeof PORTAL_CARDS)[number];
export const PARTICIPANT_TYPES = ['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE'] as const;
export type PType = (typeof PARTICIPANT_TYPES)[number];

const perType = <T extends z.ZodType>(value: T) => z.object(Object.fromEntries(PARTICIPANT_TYPES.map((t) => [t, value.optional()])) as Record<PType, z.ZodOptional<T>>);

export const portalSettingsSchema = z.object({
  /** Cards hidden from each kind of person (everything not listed is shown). */
  hidden: perType(z.array(z.enum(PORTAL_CARDS)).max(PORTAL_CARDS.length)).default({}),
  /** A short note shown at the top of that kind of person's portal (a briefing, dress code, where to report...). */
  welcome: perType(z.string().trim().max(600)).default({}),
  /** Let approved participants form teams themselves from their portal (create, or join with a code). */
  teams: z.object({ enabled: z.boolean().default(false), maxSize: z.number().int().min(1).max(20).default(4) }).default({ enabled: false, maxSize: 4 }),
});
export type PortalSettings = z.infer<typeof portalSettingsSchema>;

/** Stored JSON is untrusted-ish: a malformed value must never break someone's portal. */
export function readPortalSettings(raw: unknown): PortalSettings {
  const r = portalSettingsSchema.safeParse(raw);
  return r.success ? r.data : portalSettingsSchema.parse({});
}

/** A card shows if ANY of the person's types shows it (someone who is attendee and volunteer gets both sets). */
export function visibleCards(settings: PortalSettings, types: readonly PType[]): Record<PortalCard, boolean> {
  return Object.fromEntries(PORTAL_CARDS.map((c) => [c, types.some((t) => !(settings.hidden[t] ?? []).includes(c))])) as Record<PortalCard, boolean>;
}

export function welcomeNotes(settings: PortalSettings, types: readonly PType[]): string[] {
  return [...new Set(types.map((t) => settings.welcome[t]?.trim()).filter((w): w is string => !!w))];
}

export async function getPortalSettings(eventId: string) {
  const e = await prisma.event.findUnique({ where: { id: eventId }, select: { portalSettings: true } });
  if (!e) throw HttpError.notFound('Event not found');
  return readPortalSettings(e.portalSettings);
}

export async function savePortalSettings(actorId: string, orgId: string, eventId: string, input: unknown) {
  const parsed = portalSettingsSchema.parse(input);
  // Keep only what differs from the default, so "show everything" stays an empty object.
  const hidden = Object.fromEntries(Object.entries(parsed.hidden).filter(([, v]) => v && v.length));
  const welcome = Object.fromEntries(Object.entries(parsed.welcome).filter(([, v]) => v && v.length));
  const value = { hidden, welcome, teams: parsed.teams };
  await prisma.event.update({ where: { id: eventId }, data: { portalSettings: value } });
  await audit({ actorId, orgId, eventId, action: 'event.portal_settings_updated', entity: 'event', entityId: eventId, metadata: { types: Object.keys(hidden) } });
  return readPortalSettings(value);
}
