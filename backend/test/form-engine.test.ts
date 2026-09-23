import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formDefinitionSchema, type FormDefinition } from '../src/modules/forms/form-definition';
import { evaluateCondition, validateSubmission, visibleFieldIds } from '../src/modules/forms/form-engine';

const def = (fields: unknown[]): FormDefinition =>
  formDefinitionSchema.parse({ steps: [{ id: 's1', title: 'Step' }], fields });

const f = (over: Record<string, unknown>) => ({ id: over.key, label: String(over.key), required: false, ...over });

test('definition rejects duplicate keys, unknown rule targets and self-reference', () => {
  assert.equal(formDefinitionSchema.safeParse({ steps: [{ id: 's', title: 'x' }], fields: [f({ key: 'a', type: 'text' }), f({ id: 'b', key: 'a', type: 'text' })] }).success, false);
  assert.equal(formDefinitionSchema.safeParse({ steps: [{ id: 's', title: 'x' }], fields: [f({ key: 'a', type: 'text', visibleWhen: { combinator: 'all', rules: [{ field: 'nope', op: 'filled' }] } })] }).success, false);
  assert.equal(formDefinitionSchema.safeParse({ steps: [{ id: 's', title: 'x' }], fields: [f({ key: 'a', type: 'text', visibleWhen: { combinator: 'all', rules: [{ field: 'a', op: 'filled' }] } })] }).success, false);
  assert.equal(formDefinitionSchema.safeParse({ steps: [{ id: 's', title: 'x' }], fields: [f({ key: 'a', type: 'dropdown' })] }).success, false, 'dropdown needs options');
});

test('required fields and per-type validation', () => {
  const d = def([
    f({ key: 'name', type: 'text', required: true, validation: { minLength: 3 } }),
    f({ key: 'email', type: 'email', required: true }),
    f({ key: 'age', type: 'number', validation: { min: 16, max: 60 } }),
    f({ key: 'branch', type: 'dropdown', options: [{ label: 'CSE', value: 'cse' }, { label: 'ECE', value: 'ece' }] }),
    f({ key: 'skills', type: 'multiselect', options: [{ label: 'JS', value: 'js' }, { label: 'Py', value: 'py' }], validation: { max: 1 } }),
    f({ key: 'consent', type: 'checkbox', required: true }),
  ]);
  const bad = validateSubmission(d, { name: 'Al', email: 'nope', age: 10, branch: 'mech', skills: ['js', 'py'], consent: false });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['age', 'branch', 'consent', 'email', 'name', 'skills']);

  const good = validateSubmission(d, { name: '  Aarav Singh ', email: 'AARAV@SIET.EDU', age: '21', branch: 'cse', skills: ['js', 'js'], consent: true, extra: 'ignored' });
  assert.deepEqual(good.errors, {});
  assert.deepEqual(good.data, { name: 'Aarav Singh', email: 'aarav@siet.edu', age: 21, branch: 'cse', skills: ['js'], consent: true });
});

test('conditional visibility: hidden fields are dropped and never required', () => {
  const d = def([
    f({ key: 'type', type: 'radio', required: true, options: [{ label: 'Participant', value: 'participant' }, { label: 'Volunteer', value: 'volunteer' }] }),
    f({ key: 'availability', type: 'text', required: true, visibleWhen: { combinator: 'all', rules: [{ field: 'type', op: 'eq', value: 'volunteer' }] } }),
  ]);
  const p = validateSubmission(d, { type: 'participant', availability: 'weekends' });
  assert.deepEqual(p.errors, {});
  assert.deepEqual(p.data, { type: 'participant' }, 'hidden answer is not stored');

  const v = validateSubmission(d, { type: 'volunteer' });
  assert.deepEqual(Object.keys(v.errors), ['availability']);
});

test('chained conditions resolve to a fixed point', () => {
  const d = def([
    f({ key: 'a', type: 'checkbox' }),
    f({ key: 'b', type: 'text', visibleWhen: { combinator: 'all', rules: [{ field: 'a', op: 'eq', value: true }] } }),
    f({ key: 'c', type: 'text', visibleWhen: { combinator: 'all', rules: [{ field: 'b', op: 'filled' }] } }),
  ]);
  // b's answer counts only if b itself is visible
  assert.equal(visibleFieldIds(d, { a: false, b: 'x' }).has('c'), false);
  assert.equal(visibleFieldIds(d, { a: true, b: 'x' }).has('c'), true);
});

test('rule operators', () => {
  const ans = { n: 5, tags: ['x', 'y'], s: 'Hello World' };
  const c = (op: string, field: string, value?: unknown) =>
    evaluateCondition({ combinator: 'all', rules: [{ field, op: op as never, value: value as never }] }, ans);
  assert.equal(c('gt', 'n', 3), true);
  assert.equal(c('lt', 'n', 3), false);
  assert.equal(c('contains', 'tags', 'y'), true);
  assert.equal(c('contains', 's', 'world'), true);
  assert.equal(c('in', 's', ['Hello World', 'z']), true);
  assert.equal(c('notIn', 'tags', ['q']), true);
  assert.equal(c('empty', 'missing'), true);
  assert.equal(evaluateCondition({ combinator: 'any', rules: [{ field: 'n', op: 'eq', value: 9 }, { field: 's', op: 'filled' }] }, ans), true);
});

test('files must be Cloudinary URLs; signatures must be PNG data URLs', () => {
  const d = def([f({ key: 'cv', type: 'file' }), f({ key: 'sig', type: 'signature' })]);
  assert.ok(validateSubmission(d, { cv: 'https://evil.example.com/x.pdf' }).errors.cv);
  assert.deepEqual(validateSubmission(d, { cv: 'https://res.cloudinary.com/w9uxk7zv/raw/upload/x.pdf', sig: 'data:image/png;base64,AAAA' }).errors, {});
  assert.ok(validateSubmission(d, { sig: 'javascript:alert(1)' }).errors.sig);
});
