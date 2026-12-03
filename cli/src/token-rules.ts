import { collectBindings, type Binding } from './bindings.js';
import type { Diagnostic } from './diagnostics.js';
import type { TokenType, ValidSource } from './model.js';
import { validateDtcgToken } from './schemas.js';
import {
  aliasSites,
  byCombination,
  flattenTokens,
  isAlias,
  resolveRef,
  resolveTokens,
  type Combination,
  type FlatToken,
  type Resolved,
  type TokenProblem,
} from './tokens.js';
import type { ValidationRule } from './validate.js';

function problemsOf(rule: TokenProblem['rule']): ValidationRule {
  return (src) =>
    resolveTokens(src)
      .problems.filter((p) => p.rule === rule)
      .map(({ file, pointer, message }) => ({ file, pointer, message, rule }));
}

/** Token file and resolver features outside the supported subset of DTCG. */
export const tokenUnsupportedRule: ValidationRule = problemsOf('token-unsupported');

/** Resolver references, set cycles, modifier defaults and unused token files. */
export const resolverRule: ValidationRule = problemsOf('resolver');

/** A path that is a token in one merged file and a group above tokens in another. */
export const tokenPathRule: ValidationRule = problemsOf('token-path');

/**
 * 10. A token without its own $type gets the inherited one and is re-checked with the DTCG
 * token schema. A token with no $type anywhere is an error unless its value is a reference
 * (an alias or a `{ "$ref": ... }` object; resolution decides its type). Tokens below a group
 * with `$extends` are skipped: their effective type is unknowable and `token-unsupported`
 * reports the `$extends`.
 */
export const tokenTypeRule: ValidationRule = (src: ValidSource) => {
  const out: Diagnostic[] = [];
  for (const { file, data } of src.tokens) {
    for (const t of flattenTokens(file, data).tokens) out.push(...typeProblems(data, t));
  }
  return out;
};

/** What `token-type` reports at one token. */
function typeProblems(data: unknown, t: FlatToken): Diagnostic[] {
  const file = t.file;
  const path = lookupPath(data, t.pointer);
  const obj = path[path.length - 1]!;
  if (typeof obj.$type === 'string') return [];
  if (path.slice(0, -1).some((group) => '$extends' in group)) return [];
  if (t.type === undefined) {
    const isRef = isAlias(t.value) || (isObj(t.value) && typeof t.value.$ref === 'string');
    return isRef ? [] : [{ file, pointer: t.pointer, message: 'token has no $type', rule: 'token-type' }];
  }
  return validateDtcgToken({ ...obj, $type: t.type }).map((e) => ({
    file,
    pointer: t.pointer + e.pointer,
    message: e.message,
    rule: 'token-type' as const,
  }));
}

/** The objects along a JSON Pointer, from the file root to its target. */
function lookupPath(data: unknown, ptr: string): Array<Record<string, unknown>> {
  const path = [data as Record<string, unknown>];
  for (const raw of ptr.split('/').slice(1)) {
    path.push(path[path.length - 1]![raw.replace(/~1/g, '/').replace(/~0/g, '~')] as Record<string, unknown>);
  }
  return path;
}

/**
 * Aliases in token values: missing target, cycle, or target $type unlike the type expected there.
 * Every definition of every file in a combination is checked against that combination's merged
 * tokens, so a definition overridden everywhere is still checked. A reference into a broken or
 * untyped token is left to that token's own report.
 */
export const tokenAliasRule: ValidationRule = (src) => {
  const r = resolveTokens(src);
  if (r.blocked) return [];
  return byCombination(r.combinations, (c) => {
    const out: TokenProblem[] = [];
    for (const file of new Set(c.files)) {
      for (const t of r.tokensByFile.get(file)!) out.push(...aliasProblems(c, t));
    }
    return out;
  }).map(({ file, pointer, message, rule }) => ({ file, pointer, message, rule }));
};

/** What `token-alias` reports at one definition, checked against combination `c`. */
function aliasProblems(c: Combination, t: FlatToken): TokenProblem[] {
  const out: TokenProblem[] = [];
  for (const site of aliasSites(t)) {
    const res = resolveRef(c, site.ref, t);
    let message: string | undefined;
    if (!res.ok) {
      if (res.direct && res.reason === 'missing') message = `token not found: ${site.ref}`;
      else if (res.direct && res.reason === 'cycle') message = `alias cycle through ${site.ref}`;
    } else if (site.expected !== undefined && res.type !== site.expected) {
      message = `${site.ref} has $type ${res.type}, expected ${site.expected}`;
    }
    if (message) out.push({ rule: 'token-alias', file: t.file, pointer: site.pointer, message });
  }
  return out;
}

/**
 * True when `token-type` reports the definition, or `token-alias` reports it in combination `c`.
 * Rules that read a reference's target skip a target whose chain holds such a definition: that
 * definition's own report covers the problem.
 */
export function isBrokenToken(src: ValidSource, c: Combination, t: FlatToken): boolean {
  const data = src.tokens.find((f) => f.file === t.file)!.data;
  return typeProblems(data, t).length > 0 || aliasProblems(c, t).length > 0;
}

type BindingCheck =
  | { kind: 'no-type' }
  | { kind: 'missing' }
  | { kind: 'skip' }
  | { kind: 'type'; res: ResolvedOk }
  | { kind: 'ok'; res: ResolvedOk };

type ResolvedOk = Extract<Resolved, { ok: true }>;

/**
 * Classifies a binding in one combination. `no-type`: DTCG has no type for the key. `missing`: the
 * reference's own target is missing. `skip`: the failure or a broken definition in the chain is
 * reported elsewhere. `type`: the target's $type is not accepted at the position. `ok`: resolved.
 * `token-binding` reports `no-type`, `missing` and `type`; `token-value` compares only `ok`.
 */
function checkBinding(src: ValidSource, c: Combination, b: Binding): BindingCheck {
  if (b.allowed === null) return { kind: 'no-type' };
  const res = resolveRef(c, b.ref);
  if (!res.ok) return res.direct && res.reason === 'missing' ? { kind: 'missing' } : { kind: 'skip' };
  if (res.chain.some((t) => isBrokenToken(src, c, t))) return { kind: 'skip' };
  return b.allowed.includes(res.type) ? { kind: 'ok', res } : { kind: 'type', res };
}

/**
 * 8. Binding references: missing in some combination, target $type not accepted at the bound
 * position, or a key DTCG has no type for. Every combination is checked. A reference into a
 * broken or untyped token is left to that token's own report.
 */
export const tokenBindingRule: ValidationRule = (src) => {
  const r = resolveTokens(src);
  if (r.blocked) return [];
  const bindings = collectBindings(src);
  const out: Diagnostic[] = [];
  const resolvable: Binding[] = [];
  for (const b of bindings) {
    if (b.allowed === null) {
      out.push({
        file: b.file,
        pointer: b.pointer,
        message: `${b.key} binding has no DTCG token type`,
        rule: 'token-binding',
      });
    } else resolvable.push(b);
  }
  const checked = byCombination(r.combinations, (c) => {
    const found: TokenProblem[] = [];
    for (const b of resolvable) {
      const check = checkBinding(src, c, b);
      let message: string | undefined;
      if (check.kind === 'missing') message = `token not found: ${b.ref}`;
      else if (check.kind === 'type') {
        message = `${b.ref} has $type ${check.res.type}; ${b.key} needs ${b.allowed!.join(' or ')}`;
      }
      if (message) found.push({ rule: 'token-binding', file: b.file, pointer: b.pointer, message });
    }
    return found;
  });
  for (const { file, pointer, message, rule } of checked) out.push({ file, pointer, message, rule });
  return out;
};

const FONT_WEIGHTS: Record<string, number> = {
  thin: 100, hairline: 100,
  'extra-light': 200, 'ultra-light': 200,
  light: 300,
  normal: 400, regular: 400, book: 400,
  medium: 500,
  'semi-bold': 600, 'demi-bold': 600,
  bold: 700,
  'extra-bold': 800, 'ultra-bold': 800,
  black: 900, heavy: 900,
  'extra-black': 950, 'ultra-black': 950,
};

const NUMBER_TOLERANCE = 1e-6;
const COLOR_TOLERANCE = 1 / 510;

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function near(a: unknown, b: unknown, tolerance: number): boolean {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tolerance;
}

function weightNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return v;
  return typeof v === 'string' ? FONT_WEIGHTS[v] : undefined;
}

/**
 * Compares a token's resolved value with the value the design data carries. `uncomparable` holds
 * the reason when the resolved value has no fixed reading (other color space, `none` component,
 * `rem`).
 */
export function compareTokenValue(
  type: TokenType,
  resolved: unknown,
  original: unknown,
): { equal: boolean } | { uncomparable: string } {
  switch (type) {
    case 'color': {
      if (!isObj(resolved)) return { uncomparable: 'color value is not an object' };
      if (resolved.colorSpace !== 'srgb') return { uncomparable: `colorSpace ${String(resolved.colorSpace)}` };
      const comps = resolved.components;
      if (!Array.isArray(comps) || comps.length < 3) return { uncomparable: 'color has no components' };
      if (comps.slice(0, 3).some((x) => x === 'none')) return { uncomparable: 'component none' };
      if (resolved.alpha === 'none') return { uncomparable: 'component none' };
      if (!isObj(original)) return { equal: false };
      const alpha = resolved.alpha ?? 1;
      return {
        equal:
          near(comps[0], original.r, COLOR_TOLERANCE) &&
          near(comps[1], original.g, COLOR_TOLERANCE) &&
          near(comps[2], original.b, COLOR_TOLERANCE) &&
          near(alpha, original.a ?? 1, COLOR_TOLERANCE),
      };
    }
    case 'dimension': {
      if (!isObj(resolved)) return { uncomparable: 'dimension value is not an object' };
      if (resolved.unit !== 'px') return { uncomparable: `unit ${String(resolved.unit)}` };
      return { equal: near(resolved.value, original, NUMBER_TOLERANCE) };
    }
    case 'number':
      return { equal: near(resolved, original, NUMBER_TOLERANCE) };
    case 'fontFamily': {
      const first = Array.isArray(resolved) ? resolved[0] : resolved;
      return { equal: typeof first === 'string' && first === original };
    }
    case 'fontWeight': {
      const w = weightNumber(resolved);
      if (w === undefined) return { uncomparable: `fontWeight ${String(resolved)}` };
      const o = weightNumber(original);
      return { equal: o !== undefined && near(w, o, NUMBER_TOLERANCE) };
    }
    default:
      return { uncomparable: `$type ${type}` };
  }
}

/** Short human rendering: `375px`, `srgb(0 0.5 1 / 1)`, `600`. */
function show(type: TokenType | undefined, v: unknown): string {
  if (type === 'dimension' && isObj(v)) return `${String(v.value)}${String(v.unit)}`;
  if (isObj(v) && Array.isArray(v.components)) {
    return `${String(v.colorSpace)}(${v.components.join(' ')} / ${String(v.alpha ?? 1)})`;
  }
  if (isObj(v) && typeof v.r === 'number') return `srgb(${v.r} ${v.g} ${v.b} / ${String(v.a ?? 1)})`;
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  return JSON.stringify(v);
}

/**
 * 9. A bound field's original value matches the bound token resolved in the Resolver's default
 * context. Bindings `token-binding` reports or skips in that context are not compared; a problem
 * in another combination does not stop the comparison.
 */
export const tokenValueRule: ValidationRule = (src) => {
  const r = resolveTokens(src);
  if (r.blocked) return [];
  const c = r.combinations[r.defaultIndex]!;
  const ctx = c.label === '' ? '' : ` (default context ${c.label})`;
  const out: Diagnostic[] = [];
  for (const b of collectBindings(src)) {
    const check = checkBinding(src, c, b);
    if (check.kind !== 'ok') continue;
    const at = { file: b.file, pointer: b.pointer, rule: 'token-value' as const };
    if (!b.original.found) {
      out.push({ ...at, message: `${b.key} is bound to ${b.ref} but has no original value` });
      continue;
    }
    const { type, value } = check.res;
    const cmp = compareTokenValue(type, value, b.original.value);
    if ('uncomparable' in cmp) {
      out.push({ ...at, message: `cannot compare ${b.key} with ${b.ref}: ${cmp.uncomparable}${ctx}` });
    } else if (!cmp.equal) {
      out.push({
        ...at,
        message: `value ${show(undefined, b.original.value)} does not match ${b.ref} = ${show(type, value)}${ctx}`,
      });
    }
  }
  return out;
};

/** Token resolution rules, in the order later tasks extend: see the design spec. */
export const tokenRules: ValidationRule[] = [
  tokenUnsupportedRule,
  resolverRule,
  tokenPathRule,
  tokenTypeRule,
  tokenAliasRule,
  tokenBindingRule,
  tokenValueRule,
];

