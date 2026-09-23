import type { AnnouncementAudience } from '@prisma/client';

/** System role key -> the audience it belongs to. Custom org roles fall under EVERYONE only. */
const ROLE_AUDIENCE: Record<string, AnnouncementAudience> = {
  participant: 'PARTICIPANTS',
  volunteer: 'VOLUNTEERS',
  judge: 'JUDGES',
  speaker: 'SPEAKERS',
};

export interface AudienceInput {
  audience: AnnouncementAudience;
  subEventId: string | null;
}

/**
 * Does an announcement addressed to `a` reach this person?
 * `roleKeys` are the person's role keys for the event; `subEventIds` are sub-events they're assigned to.
 */
export function audienceMatches(a: AudienceInput, roleKeys: string[], subEventIds: string[]): boolean {
  switch (a.audience) {
    case 'EVERYONE': return true;
    case 'SUB_EVENT': return a.subEventId !== null && subEventIds.includes(a.subEventId);
    default: return roleKeys.some((k) => ROLE_AUDIENCE[k] === a.audience);
  }
}

/** Live = published, publish time reached, not expired. */
export function isLive(a: { publishedAt: Date | null; expiresAt: Date | null }, now = new Date()): boolean {
  return a.publishedAt !== null && a.publishedAt <= now && (a.expiresAt === null || a.expiresAt > now);
}
