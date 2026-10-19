import { z } from 'zod';
import { CONTACT_MESSAGE, findContactDetails } from '../vendors/contact-guard';
import type { MarketplaceRules } from '../marketplace/marketplace-rules';

/*
 * A quotation: everything a vendor puts in front of a customer. The same shape is used for a bid on a request and for a
 * direct offer in a chat. It is stored as JSON on the bid (and each revision of it) and copied onto the booking it becomes.
 */

const DAY = 86_400_000;
const text = (max: number) => z.string().trim().max(max).refine((v) => !findContactDetails(v), CONTACT_MESSAGE);
const rupees = z.number().int().min(0).max(100_000_000);

export const ITEM_UNITS = ['EACH', 'PER_HOUR', 'PER_DAY', 'PER_PERSON', 'PER_PLATE', 'FIXED'] as const;
export type ItemUnit = (typeof ITEM_UNITS)[number];

export const itemSchema = z.object({
  name: text(80).refine((v) => v.length >= 2, 'Name each item'),
  description: text(200).nullable().optional(),
  quantity: z.number().int().min(1, 'Quantity must be at least 1').max(100_000),
  unit: z.enum(ITEM_UNITS).default('EACH'),
  unitPrice: rupees,
});

export const scheduleStepSchema = z.object({
  label: text(40).refine((v) => v.length >= 2, 'Name each payment'),
  percent: z.number().int().min(1).max(100),
  /** How many days before the event this is due. Not used for the first payment, which is due when the price is agreed. */
  daysBeforeEvent: z.number().int().min(1).max(180).nullable().optional(),
});

/** The quotation as sent. `amount` is never trusted: it is always worked out from the items. */
export const quotationInputSchema = z.object({
  items: z.array(itemSchema).min(1, 'Add at least one item').max(15, 'A quotation can have up to 15 items'),
  discount: rupees.default(0),
  inclusions: z.array(text(80).refine((v) => v.length > 0, 'Empty item')).max(12).default([]),
  exclusions: z.array(text(80).refine((v) => v.length > 0, 'Empty item')).max(8).default([]),
  terms: text(800).nullable().optional(),
  validUntil: z.coerce.date().nullable().optional(),
  schedule: z.array(scheduleStepSchema).min(1).max(6).nullable().optional(),
});
export type QuotationInput = z.infer<typeof quotationInputSchema>;

export interface ScheduleStep { label: string; percent: number; daysBeforeEvent: number | null }
export interface QuotationDetails {
  items: { name: string; description: string | null; quantity: number; unit: ItemUnit; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  discount: number;
  inclusions: string[];
  exclusions: string[];
  terms: string | null;
  validUntil: string | null;
  schedule: ScheduleStep[];
}

export function totalOf(items: { quantity: number; unitPrice: number }[], discount: number): number {
  return items.reduce((n, i) => n + i.quantity * i.unitPrice, 0) - discount;
}

/** A plain schedule used when a quotation does not propose one: the platform's default advance, then the balance shortly before the event. */
export function defaultSchedule(rules: Pick<MarketplaceRules, 'defaultAdvancePercent' | 'balanceDaysBeforeEvent'>): ScheduleStep[] {
  return rules.defaultAdvancePercent >= 100
    ? [{ label: 'Full payment', percent: 100, daysBeforeEvent: null }]
    : [{ label: 'Advance', percent: rules.defaultAdvancePercent, daysBeforeEvent: null }, { label: 'Balance', percent: 100 - rules.defaultAdvancePercent, daysBeforeEvent: rules.balanceDaysBeforeEvent }];
}

/** Checks a proposed schedule against the platform's limits and returns it in a tidy form. Throws a message a vendor can act on. */
export function normalizeSchedule(schedule: z.infer<typeof scheduleStepSchema>[] | null | undefined, rules: MarketplaceRules): ScheduleStep[] {
  if (!schedule || schedule.length === 0) return defaultSchedule(rules);
  if (schedule.length > rules.maxInstallments) throw new Error(`A quotation can have at most ${rules.maxInstallments} payments`);
  const total = schedule.reduce((n, s) => n + s.percent, 0);
  if (total !== 100) throw new Error(`The payments add up to ${total}%. They must add up to 100%`);
  if (schedule[0]!.percent < rules.minAdvancePercent) throw new Error(`The first payment must be at least ${rules.minAdvancePercent}%`);
  let prev = Infinity;
  return schedule.map((s, i) => {
    if (i === 0) return { label: s.label, percent: s.percent, daysBeforeEvent: null };
    if (s.daysBeforeEvent == null) throw new Error(`Say how many days before the event "${s.label}" is due`);
    if (s.daysBeforeEvent >= prev) throw new Error('Each later payment must fall due closer to the event than the one before');
    prev = s.daysBeforeEvent;
    return { label: s.label, percent: s.percent, daysBeforeEvent: s.daysBeforeEvent };
  });
}

/** Turns what a vendor typed into what is stored, and the total price. */
export function buildDetails(input: QuotationInput, rules: MarketplaceRules, now = new Date()): { details: QuotationDetails; amount: number } {
  const items = input.items.map((i) => ({ name: i.name, description: i.description ?? null, quantity: i.quantity, unit: i.unit, unitPrice: i.unitPrice, lineTotal: i.quantity * i.unitPrice }));
  const subtotal = items.reduce((n, i) => n + i.lineTotal, 0);
  if (input.discount > subtotal) throw new Error('The discount cannot be more than the items add up to');
  const amount = subtotal - input.discount;
  if (amount < 1) throw new Error('The total must be at least ₹1');
  if (amount > 100_000_000) throw new Error('The total is too large');
  const validUntil = input.validUntil ?? null;
  if (validUntil && validUntil.getTime() < now.getTime() + 60 * 60_000) throw new Error('"Valid until" must be at least an hour from now');
  if (validUntil && validUntil.getTime() > now.getTime() + 90 * DAY) throw new Error('A quotation can stay valid for at most 90 days');
  return {
    amount,
    details: {
      items, subtotal, discount: input.discount, inclusions: input.inclusions, exclusions: input.exclusions, terms: input.terms ?? null,
      // to the minute, so sending the same quotation twice is recognised as the same quotation
      validUntil: validUntil ? new Date(Math.floor(validUntil.getTime() / 60_000) * 60_000).toISOString() : null, schedule: normalizeSchedule(input.schedule, rules),
    },
  };
}

/** The payment phases of a booking, with amounts that add up exactly and due dates worked out from the event date. */
export function buildInstallments(amount: number, schedule: ScheduleStep[], eventDate: Date, firstDueAt: Date) {
  const rows: { seq: number; label: string; percent: number; amount: number; daysBeforeEvent: number | null; dueAt: Date }[] = [];
  for (const [i, s] of schedule.entries()) {
    const dueAt = i === 0 ? firstDueAt : new Date(eventDate.getTime() - (s.daysBeforeEvent ?? 0) * DAY);
    const prev = rows[rows.length - 1];
    // A later payment that would already be due when the first one is, is simply folded into the one before it.
    if (prev && dueAt.getTime() <= prev.dueAt.getTime()) { prev.percent += s.percent; continue; }
    rows.push({ seq: rows.length + 1, label: s.label, percent: s.percent, amount: 0, daysBeforeEvent: i === 0 ? null : s.daysBeforeEvent, dueAt });
  }
  let left = amount;
  for (const [i, r] of rows.entries()) {
    r.amount = i === rows.length - 1 ? left : Math.round((amount * r.percent) / 100);
    left -= r.amount;
  }
  if (rows.length === 1) rows[0]!.label = rows[0]!.percent === 100 ? 'Full payment' : rows[0]!.label;
  return rows;
}

/** The same text for the same content, whatever order the keys came back in (the database reorders JSON keys). Used to tell whether a quotation really changed. */
export function stable(value: unknown): string {
  const walk = (v: unknown): unknown => Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, walk(x)])) : v;
  return JSON.stringify(walk(value));
}

/** One-line summary of what a quotation includes, for lists and for other vendors when the platform allows them to see quotations. */
export function summarize(details: QuotationDetails | null) {
  if (!details) return null;
  return { items: details.items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ''}${i.name}`), inclusions: details.inclusions.length, exclusions: details.exclusions.length, payments: details.schedule.length, validUntil: details.validUntil };
}
