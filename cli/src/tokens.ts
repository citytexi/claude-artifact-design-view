import { pointer, type DtcgGroup, type TokenType } from './model.js';

export interface FlatToken {
  /** Dot-joined names from the file root, e.g. `space.sm`. */
  path: string;
  file: string;
  /** JSON Pointer of the token object in its file. */
  pointer: string;
  value: unknown;
  /** The token's own `$type`, else the nearest ancestor group's in the same file. */
  type: TokenType | undefined;
}

export interface TokenProblem {
  rule: 'token-unsupported' | 'resolver' | 'token-path' | 'token-alias';
  file: string;
  pointer: string;
  message: string;
}

type Obj = Record<string, unknown>;

function isObject(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A DTCG token is an object with `$value` or `$ref`; anything else with fields is a group. */
function isToken(v: Obj): boolean {
  return '$value' in v || '$ref' in v;
}

/** Whole-string curly brace alias such as `{color.primary}`. */
export function isAlias(v: unknown): v is string {
  return typeof v === 'string' && /^\{[^{}]+\}$/.test(v);
}

/**
 * Flattens one DTCG token file into tokens and unsupported-feature problems. Token objects are
 * not searched for child tokens.
 */
export function flattenTokens(file: string, data: DtcgGroup): { tokens: FlatToken[]; problems: TokenProblem[] } {
  const tokens: FlatToken[] = [];
  const problems: TokenProblem[] = [];
  const unsupported = (ptr: string, message: string) =>
    problems.push({ rule: 'token-unsupported', file, pointer: ptr, message });

  const scanValue = (v: unknown, ptr: string): void => {
    if (Array.isArray(v)) {
      v.forEach((item, i) => scanValue(item, pointer(ptr, i)));
    } else if (isObject(v)) {
      if (typeof v.$ref === 'string') {
        unsupported(ptr, '$ref JSON Pointer references are not supported');
        return;
      }
      for (const [k, child] of Object.entries(v)) scanValue(child, pointer(ptr, k));
    }
  };

  const visitGroup = (group: Obj, ptr: string, names: string[], inherited: TokenType | undefined): void => {
    if ('$extends' in group) unsupported(pointer(ptr, '$extends'), 'group $extends is not supported');
    if ('$root' in group) unsupported(pointer(ptr, '$root'), 'group $root is not supported');
    const type = typeof group.$type === 'string' ? (group.$type as TokenType) : inherited;
    for (const [name, child] of Object.entries(group)) {
      if (name.startsWith('$') || !isObject(child)) continue;
      const childPtr = pointer(ptr, name);
      const childNames = [...names, name];
      if (isToken(child)) {
        if ('$ref' in child) {
          unsupported(pointer(childPtr, '$ref'), 'token $ref is not supported');
          continue;
        }
        scanValue(child.$value, pointer(childPtr, '$value'));
        tokens.push({
          path: childNames.join('.'),
          file,
          pointer: childPtr,
          value: child.$value,
          type: typeof child.$type === 'string' ? (child.$type as TokenType) : type,
        });
      } else {
        visitGroup(child, childPtr, childNames, type);
      }
    }
  };

  visitGroup(data as Obj, '', [], undefined);
  return { tokens, problems };
}
