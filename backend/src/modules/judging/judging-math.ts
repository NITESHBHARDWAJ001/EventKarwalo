import { z } from 'zod';

/**
 * Scoring maths, kept pure so it is easy to test. A round has 1-10 criteria; each is scored 0..maxScore and carries a weight.
 * A judge's total for a team is a percentage (0-100) so rounds with different maximums are comparable; a team's score is
 * the average of its judges' totals. Ranks use competition ranking (1, 2, 2, 4): equal scores share a place.
 */

export const criterionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(80),
  maxScore: z.number().int().min(1).max(100),
  weight: z.number().min(0.1).max(10).default(1),
});
export type Criterion = z.infer<typeof criterionSchema>;

export const criteriaSchema = z.array(criterionSchema).max(10).superRefine((list, ctx) => {
  const seen = new Set<string>();
  list.forEach((c, i) => {
    if (seen.has(c.id)) ctx.addIssue({ code: 'custom', message: 'Each criterion needs its own id', path: [i, 'id'] });
    seen.add(c.id);
  });
});

export type ScoreValues = Record<string, number>;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Every criterion must be present, numeric, in range, with at most 2 decimals. Returns per-criterion errors. */
export function validateValues(criteria: Criterion[], values: unknown): { ok: true; values: ScoreValues } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const out: ScoreValues = {};
  const raw = values && typeof values === 'object' && !Array.isArray(values) ? (values as Record<string, unknown>) : {};
  for (const c of criteria) {
    const v = raw[c.id];
    if (typeof v !== 'number' || !Number.isFinite(v)) errors[c.id] = 'Enter a score';
    else if (v < 0 || v > c.maxScore) errors[c.id] = `Must be between 0 and ${c.maxScore}`;
    else if (Math.abs(v * 100 - Math.round(v * 100)) > 1e-9) errors[c.id] = 'At most 2 decimal places';
    else out[c.id] = v;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values: out };
}

/** One judge's total for one team, as a percentage. Criteria the judge did not fill count as 0. */
export function judgeTotal(criteria: Criterion[], values: ScoreValues): number {
  const totalWeight = criteria.reduce((n, c) => n + c.weight, 0);
  if (totalWeight === 0) return 0;
  const got = criteria.reduce((n, c) => n + c.weight * ((values[c.id] ?? 0) / c.maxScore), 0);
  return round2((got / totalWeight) * 100);
}

export interface TeamScoreInput { teamId: string; scores: { judgeId: string; values: ScoreValues; comment?: string | null }[] }
export interface LeaderboardRow {
  teamId: string;
  /** Average of the judges' totals, 0-100; null when nobody has scored the team yet. */
  total: number | null;
  judges: number;
  /** Per-criterion average as a percentage of that criterion's maximum. */
  criteria: Record<string, number>;
  rank: number | null;
}

export function leaderboard(criteria: Criterion[], teams: TeamScoreInput[]): LeaderboardRow[] {
  const rows: LeaderboardRow[] = teams.map((t) => {
    if (t.scores.length === 0) return { teamId: t.teamId, total: null, judges: 0, criteria: {}, rank: null };
    const total = round2(t.scores.reduce((n, s) => n + judgeTotal(criteria, s.values), 0) / t.scores.length);
    const per: Record<string, number> = {};
    for (const c of criteria) per[c.id] = round2((t.scores.reduce((n, s) => n + (s.values[c.id] ?? 0), 0) / t.scores.length / c.maxScore) * 100);
    return { teamId: t.teamId, total, judges: t.scores.length, criteria: per, rank: null };
  });
  const ranked = rows.filter((r) => r.total !== null).sort((a, b) => b.total! - a.total!);
  ranked.forEach((r, i) => { r.rank = i > 0 && r.total === ranked[i - 1]!.total ? ranked[i - 1]!.rank : i + 1; });
  return [...ranked, ...rows.filter((r) => r.total === null)];
}
