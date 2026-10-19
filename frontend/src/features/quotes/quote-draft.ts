// Pure helpers and types for quotations. No network or React here, so they can be tested on their own.

/*
 * A quotation: what a vendor offers, itemised, with a price and a payment plan. The server works out every total, so the figures here
 * are only a preview while typing. The same shape is used for a bid on a request and for an offer in a chat.
 */

export type ItemUnit = 'EACH' | 'PER_HOUR' | 'PER_DAY' | 'PER_PERSON' | 'PER_PLATE' | 'FIXED';
export const UNIT_LABEL: Record<ItemUnit, string> = { EACH: 'each', PER_HOUR: 'per hour', PER_DAY: 'per day', PER_PERSON: 'per person', PER_PLATE: 'per plate', FIXED: 'fixed price' };
export const UNIT_OPTIONS = Object.entries(UNIT_LABEL) as [ItemUnit, string][];

export interface QuoteItem { name: string; description: string | null; quantity: number; unit: ItemUnit; unitPrice: number; lineTotal: number }
export interface ScheduleStep { label: string; percent: number; daysBeforeEvent: number | null }
export interface QuoteDetails {
  items: QuoteItem[]; subtotal: number; discount: number; inclusions: string[]; exclusions: string[]; terms: string | null; validUntil: string | null; schedule: ScheduleStep[];
}

/** What a vendor types. Lines are strings so a field can be empty while editing. */
export interface QuoteDraft {
  items: { name: string; description: string; quantity: string; unit: ItemUnit; unitPrice: string }[];
  discount: string;
  inclusions: string[];
  exclusions: string[];
  terms: string;
  /** Days from now the quotation stays valid. Empty means no limit. */
  validDays: string;
  schedule: { label: string; percent: string; daysBeforeEvent: string }[];
}

/** What is sent to the server. */
export interface QuotePayload {
  items: { name: string; description: string | null; quantity: number; unit: ItemUnit; unitPrice: number }[];
  discount: number; inclusions: string[]; exclusions: string[]; terms: string | null; validUntil: string | null;
  schedule: { label: string; percent: number; daysBeforeEvent: number | null }[];
}

export interface RefundTier { minDaysBefore: number; percent: number }
export interface QuoteRules {
  minAdvancePercent: number; defaultAdvancePercent: number; maxInstallments: number; balanceDaysBeforeEvent: number; refundTiers: RefundTier[];
  bidVisibility: 'off' | 'anonymous' | 'full'; kycRequired: boolean; kycApproved: boolean;
}

// ------------------------------------------------------------------ small helpers shared by the builder and the views

const int = (s: string) => (s.trim() === '' ? NaN : Number(s));
export const lineTotal = (i: QuoteDraft['items'][number]) => { const q = int(i.quantity), p = int(i.unitPrice); return Number.isFinite(q) && Number.isFinite(p) ? q * p : 0; };
export const draftSubtotal = (d: QuoteDraft) => d.items.reduce((n, i) => n + lineTotal(i), 0);
export const draftTotal = (d: QuoteDraft) => draftSubtotal(d) - (Number.isFinite(int(d.discount)) ? int(d.discount) : 0);

/** The plain plan used when a quotation does not propose one. */
export function defaultPlan(rules: Pick<QuoteRules, 'defaultAdvancePercent' | 'balanceDaysBeforeEvent'>): QuoteDraft['schedule'] {
  return rules.defaultAdvancePercent >= 100
    ? [{ label: 'Full payment', percent: '100', daysBeforeEvent: '' }]
    : [{ label: 'Advance', percent: String(rules.defaultAdvancePercent), daysBeforeEvent: '' }, { label: 'Balance', percent: String(100 - rules.defaultAdvancePercent), daysBeforeEvent: String(rules.balanceDaysBeforeEvent) }];
}

export const emptyDraft = (rules?: QuoteRules): QuoteDraft => ({
  items: [{ name: '', description: '', quantity: '1', unit: 'FIXED', unitPrice: '' }], discount: '', inclusions: [], exclusions: [], terms: '', validDays: '7',
  schedule: rules ? defaultPlan(rules) : [],
});

/** Opens an existing quotation for editing. */
export function draftFrom(d: QuoteDetails, validDaysLeft?: number): QuoteDraft {
  return {
    items: d.items.map((i) => ({ name: i.name, description: i.description ?? '', quantity: String(i.quantity), unit: i.unit, unitPrice: String(i.unitPrice) })),
    discount: d.discount ? String(d.discount) : '', inclusions: [...d.inclusions], exclusions: [...d.exclusions], terms: d.terms ?? '',
    validDays: d.validUntil ? String(Math.max(1, validDaysLeft ?? Math.ceil((new Date(d.validUntil).getTime() - Date.now()) / 86_400_000))) : '',
    schedule: d.schedule.map((s) => ({ label: s.label, percent: String(s.percent), daysBeforeEvent: s.daysBeforeEvent == null ? '' : String(s.daysBeforeEvent) })),
  };
}

/** The first thing wrong with a draft, in words a vendor can act on, or null when it can be sent. */
export function checkDraft(d: QuoteDraft, rules: QuoteRules | undefined): string | null {
  if (d.items.length === 0) return 'Add at least one item.';
  for (const [n, i] of d.items.entries()) {
    if (i.name.trim().length < 2) return `Name item ${n + 1}.`;
    const q = int(i.quantity), p = int(i.unitPrice);
    if (!Number.isInteger(q) || q < 1) return `Item ${n + 1} needs a quantity of at least 1.`;
    if (!Number.isInteger(p) || p < 0) return `Enter a price for "${i.name.trim() || `item ${n + 1}`}" in whole rupees.`;
  }
  const disc = d.discount.trim() === '' ? 0 : int(d.discount);
  if (!Number.isInteger(disc) || disc < 0) return 'The discount must be in whole rupees.';
  if (disc > draftSubtotal(d)) return 'The discount cannot be more than the items add up to.';
  if (draftTotal(d) < 1) return 'The total must be at least ₹1.';
  if (d.validDays.trim() !== '') { const v = int(d.validDays); if (!Number.isInteger(v) || v < 1 || v > 90) return 'A quotation can stay valid for 1 to 90 days.'; }
  if (d.schedule.length > 0 && rules) {
    if (d.schedule.length > rules.maxInstallments) return `At most ${rules.maxInstallments} payments are allowed.`;
    let total = 0, prev = Infinity;
    for (const [n, s] of d.schedule.entries()) {
      const pct = int(s.percent);
      if (s.label.trim().length < 2) return `Name payment ${n + 1}.`;
      if (!Number.isInteger(pct) || pct < 1) return `Payment ${n + 1} needs a percentage.`;
      total += pct;
      if (n === 0) { if (pct < rules.minAdvancePercent) return `The first payment must be at least ${rules.minAdvancePercent}%.`; continue; }
      const days = int(s.daysBeforeEvent);
      if (!Number.isInteger(days) || days < 1) return `Say how many days before the event "${s.label.trim()}" is due.`;
      if (days >= prev) return 'Each later payment must fall due closer to the event than the one before.';
      prev = days;
    }
    if (total !== 100) return `The payments add up to ${total}%. They must add up to 100%.`;
  }
  return null;
}

export function toPayload(d: QuoteDraft): QuotePayload {
  const list = (a: string[]) => a.map((x) => x.trim()).filter(Boolean);
  return {
    items: d.items.map((i) => ({ name: i.name.trim(), description: i.description.trim() || null, quantity: int(i.quantity), unit: i.unit, unitPrice: int(i.unitPrice) })),
    discount: d.discount.trim() === '' ? 0 : int(d.discount),
    inclusions: list(d.inclusions), exclusions: list(d.exclusions), terms: d.terms.trim() || null,
    validUntil: d.validDays.trim() === '' ? null : new Date(Date.now() + int(d.validDays) * 86_400_000).toISOString(),
    schedule: d.schedule.map((s, n) => ({ label: s.label.trim(), percent: int(s.percent), daysBeforeEvent: n === 0 || s.daysBeforeEvent.trim() === '' ? null : int(s.daysBeforeEvent) })),
  };
}

/** What each payment of a plan comes to, for a given total. The last one takes any rounding, like the server. */
export function planAmounts(total: number, percents: number[]): number[] {
  let left = total;
  return percents.map((p, i) => { const a = i === percents.length - 1 ? left : Math.round((total * p) / 100); left -= a; return a; });
}

export const fmtDue = (daysBeforeEvent: number | null) => (daysBeforeEvent == null ? 'when you accept' : `${daysBeforeEvent} day${daysBeforeEvent === 1 ? '' : 's'} before the event`);

export function refundText(t: RefundTier[]): string[] {
  const sorted = [...t].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  return sorted.map((x, i) => {
    const upper = i === 0 ? null : sorted[i - 1]!.minDaysBefore;
    const when = i === 0 ? `${x.minDaysBefore} or more days before the event` : x.minDaysBefore === 0 ? `Less than ${upper} days before the event` : `${x.minDaysBefore} to ${upper! - 1} days before the event`;
    return `${when}: ${x.percent}% back`;
  });
}
