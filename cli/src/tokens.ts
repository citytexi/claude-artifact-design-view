import { pointer, type DtcgGroup, type ResolverData, type TokenType, type ValidSource } from './model.js';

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
  rule: 'token-unsupported' | 'resolver' | 'token-path' | 'token-alias' | 'token-binding';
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

/** One choice of a context for every modifier that `resolutionOrder` reaches. */
export interface Combination {
  context: Array<[modifier: string, ctx: string]>;
  /** `theme=dark, size=large`; empty for the one combination without modifiers. */
  label: string;
  /** Token files in merge order (a file may repeat). */
  files: string[];
  /** Merged tokens by path. */
  tokens: Map<string, FlatToken>;
}

export interface Resolution {
  tokensByFile: Map<string, FlatToken[]>;
  combinations: Combination[];
  /** Index in `combinations` of the combination of every modifier's `default`. */
  defaultIndex: number;
  problems: TokenProblem[];
  /** True when a `token-unsupported`, `resolver` or `token-path` problem exists. */
  blocked: boolean;
}

const RESOLVER_FILE = 'tokens/resolver.json';
/**
 * A token file in `tokens/`: one path segment ending in `.tokens.json`, as the loader accepts, with
 * no `/`, `\`, `..`, `:` or `#` and something before the suffix.
 */
const FILE_REF = /^(?!.*\.\.)[^/\\:#]+\.tokens\.json$/;
const INTERNAL_REF = /^#\/(sets|modifiers)\/([^/]+)$/;

type Ref = { kind: 'file'; file: string } | { kind: 'sets' | 'modifiers'; name: string };

/** Classifies a resolver `$ref`; `undefined` means an unsupported form. */
function parseRef(ref: string): Ref | undefined {
  if (FILE_REF.test(ref)) return { kind: 'file', file: `tokens/${ref}` };
  const m = INTERNAL_REF.exec(ref);
  if (!m) return undefined;
  return { kind: m[1] as 'sets' | 'modifiers', name: m[2].replace(/~1/g, '/').replace(/~0/g, '~') };
}

const resolutionCache = new WeakMap<ValidSource, Resolution>();

/** Flattens token files and expands the resolver into context combinations, once per source. */
export function resolveTokens(src: ValidSource): Resolution {
  let r = resolutionCache.get(src);
  if (!r) {
    r = computeResolution(src);
    resolutionCache.set(src, r);
  }
  return r;
}

function computeResolution(src: ValidSource): Resolution {
  const problems: TokenProblem[] = [];
  const tokensByFile = new Map<string, FlatToken[]>();
  for (const { file, data } of src.tokens) {
    const flat = flattenTokens(file, data);
    tokensByFile.set(file, flat.tokens);
    problems.push(...flat.problems);
  }

  let combinations: Combination[] = [{ context: [], label: '', files: [], tokens: new Map() }];
  let defaultIndex = 0;
  if (src.resolver) {
    const expanded = expandResolver(src.resolver.file, src.resolver.data, tokensByFile, problems);
    combinations = expanded.combinations;
    defaultIndex = expanded.defaultIndex;
  } else if (src.tokens.length > 0) {
    problems.push({
      rule: 'resolver',
      file: RESOLVER_FILE,
      pointer: '',
      message: 'token files exist but tokens/resolver.json is missing',
    });
  }

  for (const c of combinations) {
    for (const f of c.files) for (const t of tokensByFile.get(f)!) c.tokens.set(t.path, t);
  }
  // Merging is meaningless while the token set itself is in doubt.
  if (problems.length === 0) problems.push(...byCombination(combinations, (c) => pathConflicts(c, tokensByFile)));

  const blocked = problems.some(
    (p) => p.rule === 'token-unsupported' || p.rule === 'resolver' || p.rule === 'token-path',
  );
  return { tokensByFile, combinations, defaultIndex, problems, blocked };
}

type Step = { kind: 'set'; files: string[] } | { kind: 'modifier'; name: string };

function expandResolver(
  file: string,
  data: ResolverData,
  tokensByFile: Map<string, FlatToken[]>,
  problems: TokenProblem[],
): { combinations: Combination[]; defaultIndex: number } {
  const report = (rule: TokenProblem['rule'], ptr: string, message: string) =>
    problems.push({ rule, file, pointer: ptr, message });
  const sets = data.sets ?? {};
  const modifiers = data.modifiers ?? {};
  // A source or resolutionOrder entry that could not be followed; the files it names are unknown.
  let lost = false;
  const lose = (rule: TokenProblem['rule'], ptr: string, message: string) => {
    lost = true;
    report(rule, ptr, message);
  };

  // Set expansion, memoized. `expanding` holds the sets on the current path to find cycles.
  const setFiles = new Map<string, string[]>();
  const expanding = new Set<string>();
  const expandSet = (name: string): string[] => {
    const done = setFiles.get(name);
    if (done) return done;
    expanding.add(name);
    const files = expandSources(sets[name].sources, pointer('', 'sets', name, 'sources'));
    expanding.delete(name);
    setFiles.set(name, files);
    return files;
  };
  const expandSources = (sources: unknown[], ptr: string): string[] => {
    const out: string[] = [];
    sources.forEach((source, i) => {
      const srcPtr = pointer(ptr, i);
      const ref = isObject(source) && typeof source.$ref === 'string' ? source.$ref : undefined;
      if (ref === undefined) {
        lose('token-unsupported', srcPtr, 'inline token sources are not supported');
        return;
      }
      const refPtr = pointer(srcPtr, '$ref');
      const parsed = parseRef(ref);
      if (parsed?.kind === 'file') {
        if (tokensByFile.has(parsed.file)) out.push(parsed.file);
        else lose('resolver', refPtr, `token file not found: ${ref}`);
      } else if (parsed?.kind === 'sets') {
        if (!Object.hasOwn(sets, parsed.name)) lose('resolver', refPtr, `set not found: ${ref}`);
        else if (expanding.has(parsed.name)) report('resolver', refPtr, `set cycle through ${ref}`);
        else out.push(...expandSet(parsed.name));
      } else {
        lose('token-unsupported', refPtr, `unsupported $ref: ${ref}`);
      }
    });
    return out;
  };

  // Every set and modifier is expanded, reached from resolutionOrder or not.
  for (const name of Object.keys(sets)) expandSet(name);
  const contextFiles = new Map<string, Map<string, string[]>>();
  for (const [name, modifier] of Object.entries(modifiers)) {
    const byContext = new Map<string, string[]>();
    for (const [ctx, sources] of Object.entries(modifier.contexts)) {
      byContext.set(ctx, expandSources(sources, pointer('', 'modifiers', name, 'contexts', ctx)));
    }
    contextFiles.set(name, byContext);
    if (modifier.default === undefined) {
      report('resolver', pointer('', 'modifiers', name), 'modifier has no default');
    } else if (!Object.hasOwn(modifier.contexts, modifier.default)) {
      report('resolver', pointer('', 'modifiers', name, 'default'), `default is not a context: ${modifier.default}`);
    }
  }

  const steps: Step[] = [];
  data.resolutionOrder.forEach((item, i) => {
    const itemPtr = pointer('', 'resolutionOrder', i);
    const ref = isObject(item) && typeof item.$ref === 'string' ? item.$ref : undefined;
    if (ref === undefined) {
      lose('token-unsupported', itemPtr, 'inline sets and modifiers in resolutionOrder are not supported');
      return;
    }
    const refPtr = pointer(itemPtr, '$ref');
    const parsed = parseRef(ref);
    if (parsed?.kind === 'sets') {
      if (Object.hasOwn(sets, parsed.name)) steps.push({ kind: 'set', files: expandSet(parsed.name) });
      else lose('resolver', refPtr, `set not found: ${ref}`);
    } else if (parsed?.kind === 'modifiers') {
      if (!Object.hasOwn(modifiers, parsed.name)) lose('resolver', refPtr, `modifier not found: ${ref}`);
      else if (steps.some((s) => s.kind === 'modifier' && s.name === parsed.name)) {
        report('resolver', refPtr, `modifier appears twice in resolutionOrder: ${ref}`);
      } else steps.push({ kind: 'modifier', name: parsed.name });
    } else {
      lose('token-unsupported', refPtr, `unsupported $ref: ${ref}`);
    }
  });

  // A token file is used when a set or context reached from resolutionOrder contains it. After a
  // lost entry the check is skipped: that entry may name the files, and its own report covers it.
  const used = new Set<string>();
  for (const step of steps) {
    const lists = step.kind === 'set' ? [step.files] : [...contextFiles.get(step.name)!.values()];
    for (const list of lists) for (const f of list) used.add(f);
  }
  for (const f of lost ? [] : tokensByFile.keys()) {
    if (!used.has(f)) {
      problems.push({
        rule: 'resolver',
        file: f,
        pointer: '',
        message: 'token file is not used by any set or modifier context reached from resolutionOrder',
      });
    }
  }

  // Cartesian product of the reached modifiers' contexts, first modifier varying slowest.
  let contexts: Array<Array<[string, string]>> = [[]];
  for (const step of steps) {
    if (step.kind !== 'modifier') continue;
    const names = [...contextFiles.get(step.name)!.keys()];
    contexts = contexts.flatMap((c) => names.map((ctx): Array<[string, string]> => [...c, [step.name, ctx]]));
  }
  const combinations = contexts.map((context): Combination => {
    const chosen = new Map(context);
    const files = steps.flatMap((s) =>
      s.kind === 'set' ? s.files : contextFiles.get(s.name)!.get(chosen.get(s.name)!)!,
    );
    return { context, label: context.map(([m, c]) => `${m}=${c}`).join(', '), files, tokens: new Map() };
  });
  const found = combinations.findIndex((c) => c.context.every(([m, ctx]) => modifiers[m].default === ctx));
  return { combinations, defaultIndex: found === -1 ? 0 : found };
}

/**
 * Runs `check` per combination and reports each `(rule, file, pointer)` site once, with the message
 * of its first failing combination and ` (<label>)` of that combination. The label is left out only
 * when the site failed with that same message in every combination whose files include its file.
 */
export function byCombination(
  combinations: Combination[],
  check: (c: Combination) => TokenProblem[],
): TokenProblem[] {
  const found = new Map<string, { problem: TokenProblem; messages: Map<Combination, string> }>();
  for (const c of combinations) {
    for (const p of check(c)) {
      const key = `${p.rule}\0${p.file}\0${p.pointer}`;
      const entry = found.get(key) ?? { problem: p, messages: new Map() };
      if (!entry.messages.has(c)) entry.messages.set(c, p.message);
      found.set(key, entry);
    }
  }
  return [...found.values()].map(({ problem, messages }) => {
    // A file no combination lists (a screen or component with a binding) is checked in all of them.
    const listing = combinations.filter((c) => c.files.includes(problem.file));
    const checked = listing.length > 0 ? listing : combinations;
    if (checked.every((c) => messages.get(c) === problem.message)) return problem;
    const first = checked.find((c) => messages.has(c))!;
    return { ...problem, message: `${messages.get(first)!} (${first.label})` };
  });
}

/**
 * Paths that are a token in one merged file and a group above tokens in another file of the same
 * combination, reported at the token of the later file. A file listed twice counts once.
 */
function pathConflicts(c: Combination, tokensByFile: Map<string, FlatToken[]>): TokenProblem[] {
  const out: TokenProblem[] = [];
  const seen = new Set<string>();
  const groups = new Set<string>();
  for (const file of new Set(c.files)) {
    const tokens = tokensByFile.get(file)!;
    for (const t of tokens) {
      const parts = t.path.split('.');
      const ancestor = parts.slice(1).map((_, i) => parts.slice(0, i + 1).join('.')).find((a) => seen.has(a));
      const message =
        ancestor !== undefined
          ? `token ${t.path} is inside token ${ancestor}`
          : groups.has(t.path)
            ? `token ${t.path} is also a group of tokens in another file`
            : undefined;
      if (message) out.push({ rule: 'token-path', file, pointer: t.pointer, message });
    }
    for (const t of tokens) {
      seen.add(t.path);
      const parts = t.path.split('.');
      for (let i = 1; i < parts.length; i++) groups.add(parts.slice(0, i).join('.'));
    }
  }
  return out;
}

export type Resolved =
  | {
      ok: true;
      token: FlatToken;
      type: TokenType;
      value: unknown;
      /** Every definition the resolution visited: the target, each alias hop and inner alias. */
      chain: FlatToken[];
    }
  | {
      ok: false;
      reason: 'missing' | 'cycle' | 'untyped';
      /**
       * The failure belongs to this reference itself: its target is missing or untyped, or the
       * cycle returns to the token it is written in (`from`, else its target). Otherwise a token
       * further down the chain is broken and is reported at its own alias.
       */
      direct: boolean;
    };

/**
 * Resolves `{a.b}` in a combination's merged tokens, following whole-value and inner aliases.
 * An alias token without `$type` takes its target's. `from` is the token the reference is written
 * in, which may be a definition another file overrides in `c`.
 */
export function resolveRef(c: Combination, ref: string, from?: FlatToken): Resolved {
  const stack: FlatToken[] = from ? [from] : [];
  const chain: FlatToken[] = [];
  let origin = from;

  const follow = (r: string, depth: number): Resolved => {
    const target = c.tokens.get(r.slice(1, -1));
    if (!target) return { ok: false, reason: 'missing', direct: depth === 0 };
    origin ??= target;
    if (!chain.includes(target)) chain.push(target);
    if (stack.includes(target)) return { ok: false, reason: 'cycle', direct: target === origin };
    stack.push(target);
    const out = resolveToken(target, depth);
    stack.pop();
    return out;
  };

  const resolveToken = (t: FlatToken, depth: number): Resolved => {
    if (isAlias(t.value)) {
      const r = follow(t.value, depth + 1);
      if (!r.ok) return r;
      return { ok: true, token: t, type: t.type ?? r.type, value: r.value, chain };
    }
    if (t.type === undefined) return { ok: false, reason: 'untyped', direct: depth === 0 };
    let failed: Resolved | undefined;
    const substitute = (v: unknown): unknown => {
      if (failed) return v;
      if (isAlias(v)) {
        const r = follow(v, depth + 1);
        if (!r.ok) {
          failed = r;
          return v;
        }
        return r.value;
      }
      if (Array.isArray(v)) return v.map(substitute);
      if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, substitute(x)]));
      return v;
    };
    const value = substitute(t.value);
    return failed ?? { ok: true, token: t, type: t.type, value, chain };
  };

  return follow(ref, 0);
}

/** Expected types of sub-fields, from the spec table "별칭 자리의 기대 타입". */
type Slot = TokenType | 'dashArray';
const FIELDS: Partial<Record<Slot, Record<string, Slot>>> = {
  border: { color: 'color', width: 'dimension', style: 'strokeStyle' },
  shadow: { color: 'color', offsetX: 'dimension', offsetY: 'dimension', blur: 'dimension', spread: 'dimension' },
  typography: {
    fontFamily: 'fontFamily',
    fontSize: 'dimension',
    letterSpacing: 'dimension',
    fontWeight: 'fontWeight',
    lineHeight: 'number',
  },
  gradient: { color: 'color', position: 'number' },
  transition: { duration: 'duration', delay: 'duration', timingFunction: 'cubicBezier' },
  strokeStyle: { dashArray: 'dashArray' },
};
/** Expected types of array items; a shadow or gradient item is itself a shadow or gradient. */
const ITEMS: Partial<Record<Slot, Slot>> = {
  shadow: 'shadow',
  gradient: 'gradient',
  cubicBezier: 'number',
  dashArray: 'dimension',
};

/**
 * Every alias in a token's `$value` with its pointer in the token file and the type expected
 * there. A whole-value alias expects the token's effective `$type` (none if untyped).
 */
export function aliasSites(t: FlatToken): Array<{ pointer: string; ref: string; expected: TokenType | undefined }> {
  const out: Array<{ pointer: string; ref: string; expected: TokenType | undefined }> = [];
  const visit = (v: unknown, slot: Slot | undefined, ptr: string): void => {
    if (isAlias(v)) {
      out.push({ pointer: ptr, ref: v, expected: slot === 'dashArray' ? undefined : slot });
    } else if (Array.isArray(v)) {
      v.forEach((item, i) => visit(item, slot && ITEMS[slot], pointer(ptr, i)));
    } else if (isObject(v)) {
      for (const [k, child] of Object.entries(v)) visit(child, slot && FIELDS[slot]?.[k], pointer(ptr, k));
    }
  };
  visit(t.value, t.type, pointer(t.pointer, '$value'));
  return out;
}
