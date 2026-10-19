import { z } from 'zod';
import { CONTACT_MESSAGE, findContactDetails } from '../vendors/contact-guard';
import { pinCode } from '../vendors/vendor.schemas';
import { quotationInputSchema } from './quotation';

const DAY = 86_400_000;
/** Bidding can run for at most this long, and must end before the event. */
export const MAX_BIDDING_DAYS = 30;
/** After bidding closes the poster still has this long to choose before the request expires (and counts as ignored). */
export const GRACE_DAYS = 3;
export const MAX_OPEN_REQUESTS = 5;
export const MAX_REVISIONS = 10;
/** This many strikes in STRIKE_WINDOW_DAYS pauses a person's right to post new requests. */
export const STRIKE_LIMIT = 3;
export const STRIKE_WINDOW_DAYS = 90;
export const POSTING_PAUSE_DAYS = 14;

const text = (max: number) => z.string().trim().max(max).refine((v) => !findContactDetails(v), CONTACT_MESSAGE);
const money = z.number().int().min(0).max(100_000_000);
const when = z.coerce.date();

export const createRequirementSchema = z.object({
  categoryId: z.string().max(40),
  title: text(100).refine((v) => v.length >= 5, 'Give it a short title (at least 5 characters)'),
  details: text(2000).nullable().optional(),
  eventDate: when,
  pinCode,
  city: text(60).nullable().optional(),
  guestCount: z.number().int().min(1).max(100_000).nullable().optional(),
  budgetMin: money.nullable().optional(),
  budgetMax: money.nullable().optional(),
  biddingEndsAt: when,
}).superRefine((v, ctx) => {
  const now = Date.now();
  if (v.eventDate.getTime() < now + DAY) ctx.addIssue({ code: 'custom', path: ['eventDate'], message: 'The event must be at least a day away' });
  if (v.biddingEndsAt.getTime() < now + 60 * 60_000) ctx.addIssue({ code: 'custom', path: ['biddingEndsAt'], message: 'Give vendors at least an hour to bid' });
  if (v.biddingEndsAt.getTime() > now + MAX_BIDDING_DAYS * DAY) ctx.addIssue({ code: 'custom', path: ['biddingEndsAt'], message: `Bidding can run for at most ${MAX_BIDDING_DAYS} days` });
  if (v.biddingEndsAt.getTime() > v.eventDate.getTime()) ctx.addIssue({ code: 'custom', path: ['biddingEndsAt'], message: 'Bidding must end before the event' });
  if (v.budgetMin != null && v.budgetMax != null && v.budgetMax < v.budgetMin) ctx.addIssue({ code: 'custom', path: ['budgetMax'], message: 'The top of the budget must not be below the start' });
});

/** What a poster can change after posting. The service, pin code and event date are fixed: they decide which vendors were told. */
export const updateRequirementSchema = z.object({
  title: text(100).refine((v) => v.length >= 5, 'Give it a short title (at least 5 characters)'),
  details: text(2000).nullable(),
  guestCount: z.number().int().min(1).max(100_000).nullable(),
  budgetMin: money.nullable(),
  budgetMax: money.nullable(),
  /** Only ever later than the current deadline. */
  biddingEndsAt: when,
}).partial().superRefine((v, ctx) => {
  if (v.budgetMin != null && v.budgetMax != null && v.budgetMax < v.budgetMin) ctx.addIssue({ code: 'custom', path: ['budgetMax'], message: 'The top of the budget must not be below the start' });
});

export const coverageSchema = z.object({ categoryId: z.string().max(40), pin: z.string().regex(/^\d{6}$/), date: z.coerce.date().optional() });

/**
 * A bid is either a plain price (`amount`) or a full quotation (`items` and the rest). With items, the price is worked out from them
 * and whatever `amount` says is ignored.
 */
export const bidSchema = z.object({
  amount: z.number().int().min(1, 'Enter your price').max(100_000_000).optional(),
  note: text(1000).nullable().optional(),
  items: quotationInputSchema.shape.items.optional(),
  discount: quotationInputSchema.shape.discount.optional(),
  inclusions: quotationInputSchema.shape.inclusions.optional(),
  exclusions: quotationInputSchema.shape.exclusions.optional(),
  terms: quotationInputSchema.shape.terms.optional(),
  validUntil: quotationInputSchema.shape.validUntil.optional(),
  schedule: quotationInputSchema.shape.schedule.optional(),
}).refine((v) => v.amount != null || (v.items && v.items.length > 0), { message: 'Enter your price', path: ['amount'] });

export const acceptSchema = z.object({ bidId: z.string().max(40) });
