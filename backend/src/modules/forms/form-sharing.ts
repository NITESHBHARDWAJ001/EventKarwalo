import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { HttpError } from '../../common/utils/http-error';
import { audit } from '../audit/audit.service';
import { themeOverrideSchema } from '../themes/theme.schema';
import { makePublicRef } from '../submissions/submissions.service';
import { getFormInEvent } from './forms.service';

/** Only colours, fonts and shape — never images or free CSS — so a shared form can't be turned into anything else. */
const formThemeSchema = themeOverrideSchema.pick({ primary: true, secondary: true, accent: true, fontHeading: true, fontBody: true, radius: true, mode: true });

export const sharingSchema = z.object({
  enabled: z.boolean().default(false),
  closesAt: z.coerce.date().nullable().default(null),
  limit: z.number().int().min(1).max(1_000_000).nullable().default(null),
  /** One response per email address (uses the form's first email question). */
  uniqueEmail: z.boolean().default(false),
  /** Let people save a half-finished response and continue later with a code. */
  allowDrafts: z.boolean().default(true),
  note: z.string().trim().max(300).default(''),
  /**
   * Show this form as a to-do in the portal of these kinds of people (once approved), e.g. a performer's tech rider
   * or a volunteer's availability sheet. The portal marks it done when their email has already submitted it.
   */
  portalFor: z.array(z.enum(['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE'])).max(5).default([]),
  theme: formThemeSchema.default({}),
});
export type Sharing = z.infer<typeof sharingSchema>;

/** Stored JSON is untrusted-ish: a malformed value must never 500 a public page. */
export function readSharing(raw: unknown): Sharing {
  const r = sharingSchema.safeParse(raw);
  return r.success ? r.data : sharingSchema.parse({});
}

const CODE_ALPHABET = 'abcdefghjkmnpqrstvwxyz23456789';
const makeCode = () => Array.from({ length: 10 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');

/**
 * Turns the public link on/off and saves its settings. The code is created once, the first time the link is enabled,
 * and never changes afterwards (so links people already shared keep working, and a switched-off link stays dead).
 */
export async function updateSharing(actorId: string, orgId: string, eventId: string, formId: string, input: unknown) {
  const form = await getFormInEvent(eventId, formId);
  if (form.purpose !== 'GENERAL') throw HttpError.badRequest('Registration and feedback forms are shared from the event page, not with a separate link');
  const sharing = sharingSchema.parse(input);

  let publicCode = form.publicCode;
  for (let attempt = 0; sharing.enabled && !publicCode; attempt++) {
    const candidate = makeCode();
    if (!(await prisma.form.findUnique({ where: { publicCode: candidate }, select: { id: true } }))) publicCode = candidate;
    else if (attempt > 5) throw HttpError.conflict('Could not create a link, try again');
  }
  const updated = await prisma.form.update({ where: { id: formId }, data: { publicCode, publicSettings: sharing as unknown as Prisma.InputJsonValue } });
  await audit({ actorId, orgId, eventId, action: 'form.sharing_updated', entity: 'form', entityId: formId, metadata: { enabled: sharing.enabled } });
  return updated;
}

/** Everything the public needs to know about a shared form's availability, in one place. */
export async function openState(formId: string, s: Sharing) {
  if (s.closesAt && s.closesAt < new Date()) return { open: false as const, reason: 'closed' as const };
  if (s.limit !== null) {
    const taken = await prisma.formSubmission.count({ where: { formId, status: { notIn: ['REJECTED', 'ARCHIVED', 'DRAFT'] } } });
    if (taken >= s.limit) return { open: false as const, reason: 'full' as const };
  }
  return { open: true as const };
}

export { makePublicRef };
