import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formDefinitionSchema, type FormDefinition } from '../src/modules/forms/form-definition';
import { validateSubmission } from '../src/modules/forms/form-engine';
import { evaluate, FormulaError, parseFormula } from '../src/modules/forms/formula';

const calc = (src: string, values: Record<string, number> = {}) => evaluate(parseFormula(src).ast, (k) => values[k] ?? 0);

test('arithmetic follows normal precedence and parentheses', () => {
  assert.equal(calc('2 + 3 * 4'), 14);
  assert.equal(calc('(2 + 3) * 4'), 20);
  assert.equal(calc('-{a} + 10', { a: 3 }), 7);
  assert.equal(calc('10 % 4'), 2);
});

test('references, functions and if()', () => {
  assert.equal(calc('{qty} * {price}', { qty: 3, price: 250 }), 750);
  assert.equal(calc('round(10 / 3, 2)'), 3.33);
  assert.equal(calc('max({a}, {b}, 7)', { a: 2, b: 9 }), 9);
  assert.equal(calc('sum(1, 2, 3)'), 6);
  assert.equal(calc('if({age} >= 18, 500, 250)', { age: 20 }), 500);
  assert.equal(calc('if({age} >= 18, 500, 250)', { age: 12 }), 250);
  assert.equal(calc('{a} > 1 && {b} < 5', { a: 2, b: 3 }), 1);
});

test('division by zero yields null, not Infinity or a crash', () => {
  assert.equal(calc('5 / {x}', { x: 0 }), null);
  assert.equal(calc('5 % 0'), null);
});

test('malformed and hostile formulas are rejected, never executed', () => {
  for (const bad of ['', '2 +', '(2', '2 $ 3', 'process.exit(1)', 'constructor', 'alert(1)', '{Bad Key}', '{a', 'if(1,2)', 'round()', '1 2']) {
    assert.throws(() => parseFormula(bad), FormulaError, bad);
  }
  assert.throws(() => parseFormula('x'.repeat(301)), FormulaError);
});

test('nesting is allowed to a sensible depth and no further', () => {
  assert.equal(calc('((((1 + 2))))'), 3);
  assert.throws(() => parseFormula(`${'('.repeat(40)}1${')'.repeat(40)}`), FormulaError);
});

const def = (fields: unknown[]): FormDefinition =>
  formDefinitionSchema.parse({ steps: [{ id: 's', title: 'Details' }], fields });

const base = [
  { id: 'a', type: 'number', key: 'qty', label: 'Tickets', required: true, stepId: 's' },
  { id: 'b', type: 'dropdown', key: 'tier', label: 'Tier', required: true, stepId: 's', options: [{ label: 'Standard', value: 'std', amount: 100 }, { label: 'VIP', value: 'vip', amount: 400 }] },
  { id: 'c', type: 'calculated', key: 'total', label: 'Total', stepId: 's', formula: '{qty} * {tier}', decimals: 2, prefix: '₹' },
];

test('the server computes calculated fields from option amounts and ignores a value sent by the client', () => {
  const d = def(base);
  const { data, errors } = validateSubmission(d, { qty: 3, tier: 'vip', total: 1 });
  assert.deepEqual(errors, {});
  assert.equal(data.total, 1200);
});

test('a calculation can use another calculation', () => {
  const d = def([...base, { id: 'd', type: 'calculated', key: 'with_tax', label: 'With tax', stepId: 's', formula: 'round({total} * 1.18, 2)' }]);
  const { data } = validateSubmission(d, { qty: 2, tier: 'std' });
  assert.equal(data.total, 200);
  assert.equal(data.with_tax, 236);
});

test('a calculated field that is hidden is not stored, and hidden inputs count as zero', () => {
  const d = def([
    { id: 'a', type: 'number', key: 'qty', label: 'Tickets', stepId: 's', visibleWhen: { combinator: 'all', rules: [{ field: 'want', op: 'eq', value: 'yes' }] } },
    { id: 'w', type: 'radio', key: 'want', label: 'Want tickets?', stepId: 's', options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] },
    { id: 'c', type: 'calculated', key: 'total', label: 'Total', stepId: 's', formula: '{qty} * 10 + 5' },
  ]);
  assert.equal(validateSubmission(d, { want: 'no', qty: 9 }).data.total, 5);
});

test('unknown references, self references and circles are rejected when the form is saved', () => {
  assert.throws(() => def([{ id: 'c', type: 'calculated', key: 'total', label: 'T', stepId: 's', formula: '{nope} + 1' }]), /unknown question/);
  assert.throws(() => def([{ id: 'c', type: 'calculated', key: 'total', label: 'T', stepId: 's', formula: '{total} + 1' }]), /own result/);
  assert.throws(() => def([
    { id: 'x', type: 'calculated', key: 'x', label: 'X', stepId: 's', formula: '{y} + 1' },
    { id: 'y', type: 'calculated', key: 'y', label: 'Y', stepId: 's', formula: '{x} + 1' },
  ]), /circle/);
  assert.throws(() => def([{ id: 'c', type: 'calculated', key: 'total', label: 'T', stepId: 's' }]), /formula/i);
});
