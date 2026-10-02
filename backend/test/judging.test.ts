import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criteriaSchema, judgeTotal, leaderboard, validateValues, type Criterion } from '../src/modules/judging/judging-math';

const criteria: Criterion[] = [
  { id: 'idea', label: 'Idea', maxScore: 10, weight: 1 },
  { id: 'build', label: 'Build', maxScore: 10, weight: 3 },
];

test('a judge total is a weighted percentage, so different maximums are comparable', () => {
  assert.equal(judgeTotal(criteria, { idea: 10, build: 10 }), 100);
  assert.equal(judgeTotal(criteria, { idea: 0, build: 0 }), 0);
  // idea 10/10 (weight 1) and build 5/10 (weight 3): (1*1 + 3*0.5) / 4 = 62.5%
  assert.equal(judgeTotal(criteria, { idea: 10, build: 5 }), 62.5);
  const mixed: Criterion[] = [{ id: 'a', label: 'A', maxScore: 5, weight: 1 }, { id: 'b', label: 'B', maxScore: 100, weight: 1 }];
  assert.equal(judgeTotal(mixed, { a: 5, b: 50 }), 75);
});

test('scores must be present, numeric, in range and at most 2 decimals', () => {
  assert.equal(validateValues(criteria, { idea: 7, build: 8.5 }).ok, true);
  const bad = validateValues(criteria, { idea: 11, build: 'x' });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.deepEqual(Object.keys(bad.errors).sort(), ['build', 'idea']);
  assert.equal(validateValues(criteria, { idea: 7 }).ok, false);
  assert.equal(validateValues(criteria, { idea: -1, build: 5 }).ok, false);
  assert.equal(validateValues(criteria, { idea: 7.123, build: 5 }).ok, false);
  assert.equal(validateValues(criteria, null).ok, false);
  assert.equal(validateValues(criteria, [1, 2]).ok, false);
  assert.equal(validateValues(criteria, { idea: NaN, build: 5 }).ok, false);
});

test('criteria: 1-10 of them, unique ids, sane maximums and weights', () => {
  assert.equal(criteriaSchema.safeParse(criteria).success, true);
  assert.equal(criteriaSchema.safeParse([...criteria, { id: 'idea', label: 'Dup', maxScore: 5, weight: 1 }]).success, false);
  assert.equal(criteriaSchema.safeParse([{ id: 'a', label: 'A', maxScore: 0, weight: 1 }]).success, false);
  assert.equal(criteriaSchema.safeParse([{ id: 'a', label: 'A', maxScore: 5, weight: 0 }]).success, false);
  assert.equal(criteriaSchema.safeParse(Array.from({ length: 11 }, (_, i) => ({ id: `c${i}`, label: 'C', maxScore: 5, weight: 1 }))).success, false);
  assert.equal(criteriaSchema.parse([{ id: 'a', label: 'A', maxScore: 5 }])[0]!.weight, 1);
});

test('a team score is the average of its judges; ranks share places on ties; unscored teams go last', () => {
  const rows = leaderboard(criteria, [
    { teamId: 'A', scores: [{ judgeId: 'j1', values: { idea: 10, build: 10 } }, { judgeId: 'j2', values: { idea: 6, build: 6 } }] }, // 100 and 60 -> 80
    { teamId: 'B', scores: [{ judgeId: 'j1', values: { idea: 8, build: 8 } }] },                                                     // 80
    { teamId: 'C', scores: [{ judgeId: 'j1', values: { idea: 5, build: 5 } }] },                                                     // 50
    { teamId: 'D', scores: [] },
  ]);
  assert.deepEqual(rows.map((r) => [r.teamId, r.total, r.rank]), [['A', 80, 1], ['B', 80, 1], ['C', 50, 3], ['D', null, null]]);
  assert.equal(rows[0]!.judges, 2);
  assert.equal(rows[0]!.criteria.build, 80);
});

test('rounding does not make near-equal teams look different', () => {
  const rows = leaderboard([{ id: 'a', label: 'A', maxScore: 3, weight: 1 }], [
    { teamId: 'X', scores: [{ judgeId: 'j', values: { a: 1 } }] },
    { teamId: 'Y', scores: [{ judgeId: 'j', values: { a: 1 } }] },
  ]);
  assert.deepEqual(rows.map((r) => r.rank), [1, 1]);
});
