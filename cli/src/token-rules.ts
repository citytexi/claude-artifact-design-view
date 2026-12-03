import type { Diagnostic } from './diagnostics.js';
import type { ValidSource } from './model.js';
import { validateDtcgToken } from './schemas.js';
import { flattenTokens, isAlias } from './tokens.js';
import type { ValidationRule } from './validate.js';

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
      // A oneOf value (object or alias string) fails in every branch at one pointer; report one.
      const seen = new Set<string>();
      for (const e of validateDtcgToken({ ...obj, $type: t.type })) {
        if (seen.has(e.pointer)) continue;
        seen.add(e.pointer);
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

/** Token resolution rules, in the order later tasks extend: see the design spec. */
export const tokenRules: ValidationRule[] = [tokenTypeRule];

