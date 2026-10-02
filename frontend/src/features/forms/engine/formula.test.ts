import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formDefinitionSchema } from './form-definition';
import { computeCalculated, formatCalculated, validateSubmission, visibleFieldIds } from './form-engine';
import { evaluate, FormulaError, parseFormula } from './formula';

const calc = (src: string, values: Record<string, number> = {}) => evaluate(parseFormula(src).ast, (k) => values[k] ?? 0);

test('precedence, references, functions and if()', () => {
  assert.equal(calc('2 + 3 * 4'), 14);
  assert.equal(calc('{qty} * {price}', { qty: 3, price: 250 }), 750);
  assert.equal(calc('round(10 / 3, 2)'), 3.33);
  assert.equal(calc('if({age} >= 18, 500, 250)', { age: 20 }), 500);
});

test('division by zero is null; hostile input is rejected, never run', () => {
  assert.equal(calc('5 / {x}', { x: 0 }), null);
  for (const bad of ['', '2 +', 'process.exit(1)', 'constructor', '{Bad Key}', 'x'.repeat(301)]) assert.throws(() => parseFormula(bad), FormulaError);
});

const def = formDefinitionSchema.parse({
  steps: [{ id: 's', title: 'A' }],
  fields: [
    { id: 'a', type: 'number', key: 'qty', label: 'Qty', stepId: 's' },
    { id: 'b', type: 'dropdown', key: 'tier', label: 'Tier', stepId: 's', options: [{ label: 'Std', value: 'std', amount: 100 }, { label: 'VIP', value: 'vip', amount: 400 }] },
    { id: 'c', type: 'calculated', key: 'total', label: 'Total', stepId: 's', formula: '{qty} * {tier}', prefix: '₹', decimals: 0 },
  ],
});

test('the live total uses option amounts and formats with the prefix', () => {
  const answers = { qty: 3, tier: 'vip' };
  const computed = computeCalculated(def, answers, visibleFieldIds(def, answers));
  assert.equal(computed.total, 1200);
  assert.equal(formatCalculated(def.fields[2]!, computed.total), '₹1,200');
  assert.equal(formatCalculated(def.fields[2]!, null), '—');
});

test('submission data carries the computed value, not a client-sent one', () => {
  assert.equal(validateSubmission(def, { qty: 2, tier: 'std', total: 1 }).data.total, 200);
});

test('a circular calculation is rejected when the form is built', () => {
  assert.throws(() => formDefinitionSchema.parse({
    steps: [{ id: 's', title: 'A' }],
    fields: [
      { id: 'x', type: 'calculated', key: 'x', label: 'X', stepId: 's', formula: '{y}' },
      { id: 'y', type: 'calculated', key: 'y', label: 'Y', stepId: 's', formula: '{x}' },
    ],
  }), /circle/);
});
