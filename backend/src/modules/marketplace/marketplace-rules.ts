import { z } from 'zod';
import { prisma } from '../../database/prisma';

/**
 * The marketplace's tunable rules, kept in one PlatformSetting row so an admin can change them without a deploy:
 * who may see a quotation, how payments may be phased, what comes back when someone cancels, and whether KYC is required.
 */
const KEY = 'marketplace_rules';

export type BidVisibility = 'off' | 'anonymous' | 'full';

export interface RefundTier { minDaysBefore: number; percent: number }
export interface MarketplaceRules {
  /** off: other vendors only see how many bids and the price range. anonymous: they see the quotations without who sent them. full: names too. */
  bidVisibility: BidVisibility;
  /** The smallest first payment (as a percent of the price) a quotation may ask for. */
  minAdvancePercent: number;
  /** The first payment used when a quotation does not propose its own schedule. 100 means everything up front. */
  defaultAdvancePercent: number;
  maxInstallments: number;
  /** When a quotation proposes no schedule, the balance falls due this many days before the event. */
  balanceDaysBeforeEvent: number;
  /** What a customer gets back when they cancel with this many days to go. Sorted from the earliest threshold down to 0. */
  refundTiers: RefundTier[];
  kycRequired: boolean;
}

export const DEFAULT_RULES: MarketplaceRules = {
  bidVisibility: 'off',
  minAdvancePercent: 10,
  defaultAdvancePercent: 30,
  maxInstallments: 4,
  balanceDaysBeforeEvent: 7,
  refundTiers: [{ minDaysBefore: 14, percent: 100 }, { minDaysBefore: 7, percent: 50 }, { minDaysBefore: 0, percent: 0 }],
  kycRequired: true,
};

export const rulesShape = z.object({
  bidVisibility: z.enum(['off', 'anonymous', 'full']),
  minAdvancePercent: z.number().int().min(0).max(100),
  defaultAdvancePercent: z.number().int().min(1).max(100),
  maxInstallments: z.number().int().min(1).max(6),
  balanceDaysBeforeEvent: z.number().int().min(1).max(60),
  refundTiers: z.array(z.object({ minDaysBefore: z.number().int().min(0).max(365), percent: z.number().int().min(0).max(100) })).min(1).max(6),
  kycRequired: z.boolean(),
});

/** The whole rule set, with the checks that only make sense across fields. */
export const rulesSchema = rulesShape.superRefine((v, ctx) => {
  if (v.defaultAdvancePercent < v.minAdvancePercent) ctx.addIssue({ code: 'custom', path: ['defaultAdvancePercent'], message: 'The default advance cannot be below the minimum advance' });
  const days = v.refundTiers.map((t) => t.minDaysBefore);
  if (new Set(days).size !== days.length) ctx.addIssue({ code: 'custom', path: ['refundTiers'], message: 'Each refund tier needs a different number of days' });
  if (!days.includes(0)) ctx.addIssue({ code: 'custom', path: ['refundTiers'], message: 'Add a tier for 0 days (what is refunded when the event is very close)' });
  const sorted = [...v.refundTiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  for (let i = 1; i < sorted.length; i++) if (sorted[i]!.percent > sorted[i - 1]!.percent) ctx.addIssue({ code: 'custom', path: ['refundTiers'], message: 'Refunds cannot grow as the event gets closer' });
});

export async function getRules(): Promise<MarketplaceRules> {
  const row = await prisma.platformSetting.findUnique({ where: { key: KEY } });
  const parsed = rulesSchema.safeParse({ ...DEFAULT_RULES, ...((row?.value as object | null) ?? {}) });
  const rules = parsed.success ? parsed.data : DEFAULT_RULES;
  return { ...rules, refundTiers: [...rules.refundTiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore) };
}

export async function saveRules(patch: Partial<MarketplaceRules>): Promise<MarketplaceRules> {
  const next = rulesSchema.parse({ ...(await getRules()), ...patch });
  await prisma.platformSetting.upsert({ where: { key: KEY }, update: { value: next }, create: { key: KEY, value: next } });
  return getRules();
}

/** What share of what was paid comes back if the customer cancels with `daysBefore` days to go (0 once the event day has arrived). */
export function refundPercentFor(rules: Pick<MarketplaceRules, 'refundTiers'>, daysBefore: number): number {
  const tiers = [...rules.refundTiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  return (tiers.find((t) => daysBefore >= t.minDaysBefore) ?? tiers[tiers.length - 1])?.percent ?? 0;
}
