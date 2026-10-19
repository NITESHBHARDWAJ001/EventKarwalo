import { z } from 'zod';
import { CONTACT_MESSAGE, findContactDetails } from '../vendors/contact-guard';
import { quotationInputSchema } from '../requirements/quotation';

const DAY = 86_400_000;
export const OFFER_VALID_DAYS = 7;
export const PAY_WITHIN_HOURS = 48;
/** A paid booking completes by itself this long after the event unless someone raises a dispute. */
export const AUTO_COMPLETE_DAYS = 3;
/** A customer can review a completed booking for this long. */
export const REVIEW_WINDOW_DAYS = 60;
export const VENDOR_STRIKE_LIMIT = 3;
export const VENDOR_STRIKE_WINDOW_DAYS = 90;

const text = (max: number) => z.string().trim().max(max).refine((v) => !findContactDetails(v), CONTACT_MESSAGE);

/**
 * An offer is either a plain price (`amount`) or a full quotation (`items` and the rest). With items the price is worked out from them:
 * whatever `amount` says is ignored.
 */
export const offerSchema = z.object({
  conversationId: z.string().max(40),
  title: text(100).refine((v) => v.length >= 3, 'Give the offer a short title'),
  description: text(1500).nullable().optional(),
  amount: z.number().int().min(1, 'Enter the price').max(100_000_000).optional(),
  eventDate: z.coerce.date().refine((d) => d.getTime() >= Date.now() + DAY, 'The event must be at least a day away'),
  items: quotationInputSchema.shape.items.optional(),
  discount: quotationInputSchema.shape.discount.optional(),
  inclusions: quotationInputSchema.shape.inclusions.optional(),
  exclusions: quotationInputSchema.shape.exclusions.optional(),
  terms: quotationInputSchema.shape.terms.optional(),
  validUntil: quotationInputSchema.shape.validUntil.optional(),
  schedule: quotationInputSchema.shape.schedule.optional(),
}).refine((v) => v.amount != null || (v.items && v.items.length > 0), { message: 'Enter the price', path: ['amount'] });

export const respondSchema = z.object({ accept: z.boolean() });
export const reasonSchema = z.object({ reason: text(500).refine((v) => v.length >= 3, 'Say briefly why') });
export const optionalReasonSchema = z.object({ reason: text(500).nullable().optional() });

export const resolveSchema = z.object({ action: z.enum(['RELEASE', 'REFUND']), note: z.string().trim().max(500).nullable().optional() });
export const payoutPaidSchema = z.object({ reference: z.string().trim().min(2).max(120) });
export const commissionSchema = z.object({ commissionBps: z.number().int().min(0).max(5000).nullable() });
