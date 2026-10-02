/**
 * CLIENT COPY of backend/src/modules/forms/form-engine.ts (the apps share no code).
 * Used for rendering, instant validation and conditional visibility only.
 * The backend re-validates every submission and is authoritative - keep both in sync.
 */
import { isLayoutType, type Condition, type FormDefinition, type FormField, type Rule } from './form-definition';
import { evaluate, parseFormula } from './formula';

export type AnswerMap = Record<string, unknown>;

const isFilled = (v: unknown): boolean =>
  !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0));

const asNumber = (v: unknown): number => (typeof v === 'number' ? v : Number(v));

function evalRule(rule: Rule, answers: AnswerMap): boolean {
  const actual = answers[rule.field];
  const expected = rule.value;
  switch (rule.op) {
    case 'filled': return isFilled(actual);
    case 'empty': return !isFilled(actual);
    case 'eq':
      return Array.isArray(actual) ? actual.map(String).includes(String(expected)) : String(actual ?? '') === String(expected ?? '');
    case 'neq':
      return Array.isArray(actual) ? !actual.map(String).includes(String(expected)) : String(actual ?? '') !== String(expected ?? '');
    case 'in': {
      const set = Array.isArray(expected) ? expected.map(String) : [String(expected)];
      return Array.isArray(actual) ? actual.some((a) => set.includes(String(a))) : set.includes(String(actual ?? ''));
    }
    case 'notIn': {
      const set = Array.isArray(expected) ? expected.map(String) : [String(expected)];
      return Array.isArray(actual) ? !actual.some((a) => set.includes(String(a))) : !set.includes(String(actual ?? ''));
    }
    case 'contains':
      return Array.isArray(actual)
        ? actual.map(String).includes(String(expected))
        : String(actual ?? '').toLowerCase().includes(String(expected ?? '').toLowerCase());
    case 'gt': return asNumber(actual) > asNumber(expected);
    case 'gte': return asNumber(actual) >= asNumber(expected);
    case 'lt': return asNumber(actual) < asNumber(expected);
    case 'lte': return asNumber(actual) <= asNumber(expected);
  }
}

/** Generic rule evaluation — every form's conditional logic goes through here, none is hand-coded. */
export function evaluateCondition(cond: Condition | undefined, answers: AnswerMap): boolean {
  if (!cond) return true;
  return cond.combinator === 'any' ? cond.rules.some((r) => evalRule(r, answers)) : cond.rules.every((r) => evalRule(r, answers));
}

/**
 * Which fields are visible for the given answers. Rules may depend on fields that are themselves
 * conditional, so iterate to a fixed point (answers of hidden fields count as absent).
 */
export function visibleFieldIds(def: FormDefinition, answers: AnswerMap): Set<string> {
  let visible = new Set(def.fields.map((f) => f.id));
  for (let i = 0; i < 6; i++) {
    const effective: AnswerMap = {};
    for (const f of def.fields) if (visible.has(f.id) && f.key in answers) effective[f.key] = answers[f.key];
    const next = new Set(def.fields.filter((f) => evaluateCondition(f.visibleWhen, effective)).map((f) => f.id));
    if (next.size === visible.size && [...next].every((id) => visible.has(id))) return next;
    visible = next;
  }
  return visible;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[\d\s().-]{7,20}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const CLOUDINARY_URL = /^https:\/\/res\.cloudinary\.com\//;
const MAX_SIGNATURE_LENGTH = 300_000;

export type ValueResult = { ok: true; value: unknown } | { ok: false; error: string } | { ok: 'empty' };

const validDate = (s: string) => DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** Validates and normalises one answer according to its field definition. */
export function validateValue(field: FormField, raw: unknown): ValueResult {
  if (!isFilled(raw) || (typeof raw === 'string' && raw.trim() === '')) return { ok: 'empty' };
  const v = field.validation ?? {};
  const fail = (error: string): ValueResult => ({ ok: false, error });

  const text = (): ValueResult => {
    if (typeof raw !== 'string') return fail('Enter text');
    const s = raw.trim();
    if (s.length > 10_000) return fail('Too long');
    if (v.minLength !== undefined && s.length < v.minLength) return fail(`Must be at least ${v.minLength} characters`);
    if (v.maxLength !== undefined && s.length > v.maxLength) return fail(`Must be at most ${v.maxLength} characters`);
    return { ok: true, value: s };
  };

  switch (field.type) {
    case 'text':
    case 'textarea':
    case 'password':
      return text();
    case 'email':
      return typeof raw === 'string' && EMAIL.test(raw.trim()) ? { ok: true, value: raw.trim().toLowerCase() } : fail('Enter a valid email address');
    case 'phone':
      return typeof raw === 'string' && PHONE.test(raw.trim()) ? { ok: true, value: raw.trim() } : fail('Enter a valid phone number');
    case 'url': {
      try {
        const u = new URL(String(raw).trim());
        return u.protocol === 'http:' || u.protocol === 'https:' ? { ok: true, value: u.toString() } : fail('Enter a valid web address');
      } catch {
        return fail('Enter a valid web address');
      }
    }
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(n)) return fail('Enter a number');
      if (v.min !== undefined && n < v.min) return fail(`Must be at least ${v.min}`);
      if (v.max !== undefined && n > v.max) return fail(`Must be at most ${v.max}`);
      return { ok: true, value: n };
    }
    case 'rating': {
      const n = typeof raw === 'number' ? raw : Number(raw);
      const max = v.max ?? 5;
      return Number.isInteger(n) && n >= 1 && n <= max ? { ok: true, value: n } : fail(`Choose a rating from 1 to ${max}`);
    }
    case 'date':
      return typeof raw === 'string' && validDate(raw) ? { ok: true, value: raw } : fail('Enter a valid date');
    case 'time':
      return typeof raw === 'string' && TIME.test(raw) ? { ok: true, value: raw } : fail('Enter a valid time');
    case 'datetime': {
      const ok = typeof raw === 'string' && !Number.isNaN(Date.parse(raw));
      return ok ? { ok: true, value: new Date(raw as string).toISOString() } : fail('Enter a valid date and time');
    }
    case 'dropdown':
    case 'radio':
      return typeof raw === 'string' && field.options?.some((o) => o.value === raw) ? { ok: true, value: raw } : fail('Choose one of the options');
    case 'multiselect': {
      if (!Array.isArray(raw) || !raw.every((x) => typeof x === 'string' && field.options?.some((o) => o.value === x))) return fail('Choose from the options');
      const uniq = [...new Set(raw as string[])];
      if (v.min !== undefined && uniq.length < v.min) return fail(`Choose at least ${v.min}`);
      if (v.max !== undefined && uniq.length > v.max) return fail(`Choose at most ${v.max}`);
      return { ok: true, value: uniq };
    }
    case 'checkbox':
      return typeof raw === 'boolean' ? (raw || !field.required ? { ok: true, value: raw } : fail('This must be checked')) : fail('Invalid value');
    case 'file':
    case 'image':
      return typeof raw === 'string' && CLOUDINARY_URL.test(raw) ? { ok: true, value: raw } : fail('Upload a file');
    case 'signature':
      return typeof raw === 'string' && raw.startsWith('data:image/png;base64,') && raw.length <= MAX_SIGNATURE_LENGTH
        ? { ok: true, value: raw } : fail('Add your signature');
    case 'address': {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('Enter an address');
      const a = raw as Record<string, unknown>;
      const part = (k: string) => (typeof a[k] === 'string' ? (a[k] as string).trim().slice(0, 200) : '');
      const value = { line1: part('line1'), line2: part('line2'), city: part('city'), state: part('state'), postalCode: part('postalCode'), country: part('country') };
      return value.line1 && value.city ? { ok: true, value } : fail('Address needs a street and a city');
    }
    default:
      return { ok: 'empty' };
  }
}

/** How much one answer is worth inside a formula. Missing or non-numeric answers count as 0. */
function numericValue(field: FormField | undefined, raw: unknown): number {
  if (!field || raw === undefined || raw === null || raw === '') return 0;
  if (field.type === 'checkbox') return raw === true ? 1 : 0;
  if (field.type === 'dropdown' || field.type === 'radio') {
    const opt = field.options?.find((o) => o.value === raw);
    return opt?.amount ?? (Number.isFinite(Number(raw)) ? Number(raw) : 0);
  }
  if (field.type === 'multiselect') {
    return Array.isArray(raw) ? raw.reduce<number>((sum, v) => sum + (field.options?.find((o) => o.value === v)?.amount ?? 0), 0) : 0;
  }
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Computes every visible calculated field from the (already validated) answers. Order follows the dependencies,
 * so a calculation may use another calculation. Result is rounded to `decimals` (default 2); null when undefined.
 */
export function computeCalculated(def: FormDefinition, answers: AnswerMap, visible: Set<string>): Record<string, number | null> {
  const byKey = new Map(def.fields.map((f) => [f.key, f]));
  const out: Record<string, number | null> = {};
  const compute = (f: FormField, stack: string[] = []): number | null => {
    if (f.key in out) return out[f.key]!;
    if (stack.includes(f.key) || !f.formula) return (out[f.key] = null);
    const { ast } = parseFormula(f.formula);
    const r = evaluate(ast, (key) => {
      const target = byKey.get(key);
      if (!target || !visible.has(target.id)) return 0;
      if (target.type === 'calculated') return compute(target, [...stack, f.key]) ?? 0;
      return numericValue(target, answers[key]);
    });
    const d = f.decimals ?? 2;
    return (out[f.key] = r === null ? null : Math.round(r * 10 ** d) / 10 ** d);
  };
  for (const f of def.fields) if (f.type === 'calculated' && visible.has(f.id)) compute(f);
  return out;
}

export interface ValidationOutcome {
  data: AnswerMap;
  errors: Record<string, string>;
}

/**
 * Server-side validation of a submission against a form definition.
 * Hidden fields are dropped (never stored, never required); unknown keys are ignored.
 */
export function validateSubmission(def: FormDefinition, raw: AnswerMap): ValidationOutcome {
  const visible = visibleFieldIds(def, raw);
  const data: AnswerMap = {};
  const errors: Record<string, string> = {};

  for (const field of def.fields) {
    if (isLayoutType(field.type) || field.type === 'calculated' || !visible.has(field.id)) continue;
    const result = validateValue(field, raw[field.key]);
    if (result.ok === 'empty') {
      if (field.required) errors[field.key] = 'This field is required';
    } else if (result.ok) {
      data[field.key] = result.value;
    } else {
      errors[field.key] = result.error;
    }
  }
  if (Object.keys(errors).length === 0) {
    for (const [key, value] of Object.entries(computeCalculated(def, data, visible))) if (value !== null) data[key] = value;
  }
  return { data, errors };
}

/** How a calculated value is shown (and exported): prefix/suffix and the field's decimals. */
export function formatCalculated(field: FormField, value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const d = field.decimals ?? 2;
  return `${field.prefix ?? ''}${value.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })}${field.suffix ?? ''}`;
}
