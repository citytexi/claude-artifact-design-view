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
const FILE_REF = /^[a-z0-9]+(-[a-z0-9]+)*\.tokens\.json$/;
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
        report('token-unsupported', srcPtr, 'inline token sources are not supported');
        return;
      }
      const refPtr = pointer(srcPtr, '$ref');
      const parsed = parseRef(ref);
      if (parsed?.kind === 'file') {
        if (tokensByFile.has(parsed.file)) out.push(parsed.file);
        else report('resolver', refPtr, `token file not found: ${ref}`);
      } else if (parsed?.kind === 'sets') {
        if (!Object.hasOwn(sets, parsed.name)) report('resolver', refPtr, `set not found: ${ref}`);
        else if (expanding.has(parsed.name)) report('resolver', refPtr, `set cycle through ${ref}`);
        else out.push(...expandSet(parsed.name));
      } else {
        report('token-unsupported', refPtr, `unsupported $ref: ${ref}`);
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
      report('token-unsupported', itemPtr, 'inline sets and modifiers in resolutionOrder are not supported');
      return;
    }
    const refPtr = pointer(itemPtr, '$ref');
    const parsed = parseRef(ref);
    if (parsed?.kind === 'sets') {
      if (Object.hasOwn(sets, parsed.name)) steps.push({ kind: 'set', files: expandSet(parsed.name) });
      else report('resolver', refPtr, `set not found: ${ref}`);
    } else if (parsed?.kind === 'modifiers') {
      if (!Object.hasOwn(modifiers, parsed.name)) report('resolver', refPtr, `modifier not found: ${ref}`);
      else if (steps.some((s) => s.kind === 'modifier' && s.name === parsed.name)) {
        report('resolver', refPtr, `modifier appears twice in resolutionOrder: ${ref}`);
      } else steps.push({ kind: 'modifier', name: parsed.name });
    } else {
      report('token-unsupported', refPtr, `unsupported $ref: ${ref}`);
    }
  });

  // A token file is used when a set or context reached from resolutionOrder contains it.
  const used = new Set<string>();
  for (const step of steps) {
    const lists = step.kind === 'set' ? [step.files] : [...contextFiles.get(step.name)!.values()];
    for (const list of lists) for (const f of list) used.add(f);
  }
  for (const f of tokensByFile.keys()) {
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
