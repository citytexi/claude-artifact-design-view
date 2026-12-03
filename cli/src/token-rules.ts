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
 * token schema. A token with no $type anywhere is an error unless its value is an alias
 * (alias resolution decides its type).
 */
export const tokenTypeRule: ValidationRule = (src: ValidSource) => {
  const out: Diagnostic[] = [];
  for (const { file, data } of src.tokens) {
    const { tokens } = flattenTokens(file, data);
    for (const t of tokens) {
      const obj = lookup(data, t.pointer);
      if (typeof obj.$type === 'string') continue;
      if (t.type === undefined) {
        if (!isAlias(t.value)) {
          out.push({ file, pointer: t.pointer, message: 'token has no $type', rule: 'token-type' });
        }
        continue;
      }
      for (const e of validateDtcgToken({ ...obj, $type: t.type })) {
        out.push({ file, pointer: t.pointer + e.pointer, message: e.message, rule: 'token-type' });
      }
    }
  }
  return out;
};

function lookup(data: unknown, ptr: string): Record<string, unknown> {
  let cur = data as Record<string, unknown>;
  for (const raw of ptr.split('/').slice(1)) {
    cur = cur[raw.replace(/~1/g, '/').replace(/~0/g, '~')] as Record<string, unknown>;
  }
  return cur;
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
      for (const t of r.tokensByFile.get(file)!) {
        for (const site of aliasSites(t)) {
          const res = resolveRef(c, site.ref, t);
          let message: string | undefined;
          if (!res.ok) {
            if (res.direct && res.reason === 'missing') message = `token not found: ${site.ref}`;
            else if (res.direct && res.reason === 'cycle') message = `alias cycle through ${site.ref}`;
          } else if (site.expected !== undefined && res.type !== site.expected) {
            message = `${site.ref} has $type ${res.type}, expected ${site.expected}`;
          }
          if (message) out.push({ rule: 'token-alias', file, pointer: site.pointer, message });
        }
      }
    }
    return out;
  }).map(({ file, pointer, message, rule }) => ({ file, pointer, message, rule }));
};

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
  const resolvable: Array<Binding & { allowed: TokenType[] }> = [];
  for (const b of bindings) {
    if (b.allowed === null) {
      out.push({
        file: b.file,
        pointer: b.pointer,
        message: `${b.key} binding has no DTCG token type`,
        rule: 'token-binding',
      });
    } else resolvable.push({ ...b, allowed: b.allowed });
  }
  const checked = byCombination(r.combinations, (c) => {
    const found: TokenProblem[] = [];
    for (const b of resolvable) {
      const res = resolveRef(c, b.ref);
      let message: string | undefined;
      if (!res.ok) {
        if (res.direct && res.reason === 'missing') message = `token not found: ${b.ref}`;
      } else if (!b.allowed.includes(res.type)) {
        message = `${b.ref} has $type ${res.type}; ${b.key} needs ${b.allowed.join(' or ')}`;
      }
      if (message) found.push({ rule: 'token-binding', file: b.file, pointer: b.pointer, message });
    }
    return found;
  });
  for (const { file, pointer, message, rule } of checked) out.push({ file, pointer, message, rule });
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
];

