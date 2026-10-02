/**
 * Safe formula language for calculated form fields. A hand-written parser and evaluator: nothing here ever
 * reaches eval() or Function(), and evaluation is bounded by the source length, so hostile formulas can't hang the server.
 *
 * Grammar (numbers only; comparisons give 1 or 0):
 *   {key}                     the numeric value of another question
 *   + - * / %  ( )           arithmetic
 *   < <= > >= == !=  && ||   comparison and logic
 *   round(x, d) floor ceil abs min(a,b,…) max(a,b,…) sum(a,b,…) if(cond, a, b)
 *
 * CLIENT COPY of backend/src/modules/forms/formula.ts (the apps share no code). Drives the live total shown while
 * someone fills the form; the backend recomputes every calculated field on submit and is authoritative — keep both in sync.
 */

export const MAX_FORMULA_LENGTH = 300;
const MAX_DEPTH = 20;

export class FormulaError extends Error {}

export type Node =
  | { t: 'num'; v: number }
  | { t: 'ref'; key: string }
  | { t: 'un'; op: '-' | '!'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'fn'; name: string; args: Node[] };

interface Token { k: 'num' | 'ref' | 'id' | 'op' | 'end'; v: string }

const FUNCTIONS: Record<string, { min: number; max: number }> = {
  round: { min: 1, max: 2 }, floor: { min: 1, max: 1 }, ceil: { min: 1, max: 1 }, abs: { min: 1, max: 1 },
  min: { min: 1, max: 20 }, max: { min: 1, max: 20 }, sum: { min: 1, max: 20 }, if: { min: 3, max: 3 },
};

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\.?/i.exec(src.slice(i));
      if (!m) throw new FormulaError(`Unexpected "${c}"`);
      out.push({ k: 'num', v: m[0] }); i += m[0].length; continue;
    }
    if (c === '{') {
      const end = src.indexOf('}', i);
      if (end < 0) throw new FormulaError('Missing "}"');
      const key = src.slice(i + 1, end).trim();
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) throw new FormulaError(`"${key}" is not a valid question key`);
      out.push({ k: 'ref', v: key }); i = end + 1; continue;
    }
    if (/[a-z]/i.test(c)) {
      const m = /^[a-z]+/i.exec(src.slice(i))!;
      out.push({ k: 'id', v: m[0].toLowerCase() }); i += m[0].length; continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) { out.push({ k: 'op', v: two }); i += 2; continue; }
    if ('+-*/%()<>!,'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue; }
    throw new FormulaError(`Unexpected "${c}"`);
  }
  out.push({ k: 'end', v: '' });
  return out;
}

export function parseFormula(src: string): { ast: Node; refs: string[] } {
  if (src.trim().length === 0) throw new FormulaError('Enter a formula');
  if (src.length > MAX_FORMULA_LENGTH) throw new FormulaError('Formula is too long');
  const toks = tokenize(src);
  let p = 0;
  const refs = new Set<string>();
  const peek = () => toks[p]!;
  const isOp = (...ops: string[]) => peek().k === 'op' && ops.includes(peek().v);
  const eat = () => toks[p++]!;
  const expect = (op: string) => { if (!isOp(op)) throw new FormulaError(`Expected "${op}"`); p++; };

  let depth = 0;
  const nest = <T>(fn: () => T): T => {
    if (++depth > MAX_DEPTH) throw new FormulaError('Formula is too deeply nested');
    try { return fn(); } finally { depth--; }
  };

  function binary(next: () => Node, ops: string[]): Node {
    let left = next();
    while (isOp(...ops)) { const op = eat().v; left = { t: 'bin', op, a: left, b: next() }; }
    return left;
  }
  const or = (): Node => binary(and, ['||']);
  const and = (): Node => binary(cmp, ['&&']);
  const cmp = (): Node => binary(add, ['<', '<=', '>', '>=', '==', '!=']);
  const add = (): Node => binary(mul, ['+', '-']);
  const mul = (): Node => binary(unary, ['*', '/', '%']);
  function unary(): Node {
    if (isOp('-', '!')) { const op = eat().v as '-' | '!'; return nest(() => ({ t: 'un' as const, op, a: unary() })); }
    return primary();
  }
  function primary(): Node {
    const t = eat();
    if (t.k === 'num') return { t: 'num', v: Number(t.v) };
    if (t.k === 'ref') { refs.add(t.v); return { t: 'ref', key: t.v }; }
    if (t.k === 'op' && t.v === '(') { const e = nest(or); expect(')'); return e; }
    if (t.k === 'id') {
      const spec = FUNCTIONS[t.v];
      if (!spec) throw new FormulaError(`Unknown function "${t.v}"`);
      expect('(');
      const args: Node[] = [];
      if (!isOp(')')) { do { args.push(nest(or)); } while (isOp(',') && eat()); }
      expect(')');
      if (args.length < spec.min || args.length > spec.max) throw new FormulaError(`${t.v}() takes ${spec.min === spec.max ? spec.min : `${spec.min} to ${spec.max}`} argument(s)`);
      return { t: 'fn', name: t.v, args };
    }
    throw new FormulaError(t.k === 'end' ? 'Formula ended unexpectedly' : `Unexpected "${t.v}"`);
  }

  const ast = or();
  if (peek().k !== 'end') throw new FormulaError(`Unexpected "${peek().v}"`);
  return { ast, refs: [...refs] };
}

/** Evaluates to a finite number, or null when the result is undefined (e.g. division by zero). */
export function evaluate(ast: Node, value: (key: string) => number): number | null {
  const ev = (n: Node): number => {
    switch (n.t) {
      case 'num': return n.v;
      case 'ref': return value(n.key);
      case 'un': return n.op === '-' ? -ev(n.a) : ev(n.a) === 0 ? 1 : 0;
      case 'bin': {
        const a = ev(n.a), b = ev(n.b);
        switch (n.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b;
          case '/': return b === 0 ? NaN : a / b;
          case '%': return b === 0 ? NaN : a % b;
          case '<': return a < b ? 1 : 0; case '<=': return a <= b ? 1 : 0;
          case '>': return a > b ? 1 : 0; case '>=': return a >= b ? 1 : 0;
          case '==': return a === b ? 1 : 0; case '!=': return a !== b ? 1 : 0;
          case '&&': return a !== 0 && b !== 0 ? 1 : 0; case '||': return a !== 0 || b !== 0 ? 1 : 0;
        }
        return NaN;
      }
      case 'fn': {
        if (n.name === 'if') return ev(n.args[0]!) !== 0 ? ev(n.args[1]!) : ev(n.args[2]!);
        const a = n.args.map(ev);
        switch (n.name) {
          case 'round': { const d = a[1] ?? 0; const f = 10 ** Math.max(0, Math.min(6, Math.trunc(d))); return Math.round(a[0]! * f) / f; }
          case 'floor': return Math.floor(a[0]!);
          case 'ceil': return Math.ceil(a[0]!);
          case 'abs': return Math.abs(a[0]!);
          case 'min': return Math.min(...a);
          case 'max': return Math.max(...a);
          case 'sum': return a.reduce((x, y) => x + y, 0);
        }
        return NaN;
      }
    }
  };
  const r = ev(ast);
  return Number.isFinite(r) ? r : null;
}
