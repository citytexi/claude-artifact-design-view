import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv, type AnySchemaObject, type ErrorObject, type ValidateFunction } from 'ajv';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import type { Diagnostic } from './diagnostics.js';

export type FileKind = 'document' | 'screen' | 'component' | 'tokens' | 'resolver';

export interface SchemaValidator {
  validate(kind: FileKind, file: string, data: unknown): Diagnostic[];
}

const KIT_FILES = ['document', 'screen', 'component', 'node'].map((n) => `${n}.schema.json`);
const DTCG_DIR = join('vendor', 'dtcg', '2025.10');

// Schema file (relative to the schema dir) whose $id each file kind is validated against.
const KIND_FILE: Record<FileKind, string> = {
  document: 'document.schema.json',
  screen: 'screen.schema.json',
  component: 'component.schema.json',
  tokens: join(DTCG_DIR, 'format.json'),
  resolver: join(DTCG_DIR, 'resolver.json'),
};

function readSchema(path: string): AnySchemaObject {
  return JSON.parse(readFileSync(path, 'utf8')) as AnySchemaObject;
}

function listJson(dir: string): string[] {
  const out: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...listJson(p));
    else if (e.name.endsWith('.json')) out.push(p);
  }
  return out;
}

export function createSchemaValidator(
  schemaDir: string | URL = new URL('../schema/', import.meta.url),
): SchemaValidator {
  const dir = resolve(typeof schemaDir === 'string' ? schemaDir : fileURLToPath(schemaDir));

  // strictTypes is off for the kit schemas only: they put `properties`/`required` in `if`
  // branches and trait fragments without `type: "object"` (the type is fixed by the node
  // definition that composes them), and use union types such as ["boolean", "string"].
  // Both are valid JSON Schema; strictTypes would only print warnings. Other strict checks stay on.
  const kit = new Ajv2020({ allErrors: true, strictTypes: false });
  const dtcg = new Ajv({ allErrors: true });
  addFormats.default(kit);
  addFormats.default(dtcg);

  const ids = new Map<string, string>();
  for (const name of KIT_FILES) {
    const schema = readSchema(join(dir, name));
    kit.addSchema(schema);
    ids.set(name, schema.$id as string);
  }
  for (const path of listJson(join(dir, DTCG_DIR))) {
    const schema = readSchema(path);
    dtcg.addSchema(schema);
    ids.set(relative(dir, path), schema.$id as string);
  }

  const validators = {} as Record<FileKind, ValidateFunction>;
  for (const kind of Object.keys(KIND_FILE) as FileKind[]) {
    const ajv = kind === 'tokens' || kind === 'resolver' ? dtcg : kit;
    const id = ids.get(KIND_FILE[kind]);
    const fn = id === undefined ? undefined : ajv.getSchema(id);
    if (fn === undefined) throw new Error(`schema for ${kind} not found in ${dir}`);
    validators[kind] = fn;
  }

  return {
    validate(kind, file, data) {
      const fn = validators[kind];
      if (fn(data)) return [];
      return cleanErrors(fn.errors ?? [], data).map(({ pointer, message }) => ({
        file,
        pointer,
        message,
        rule: 'schema',
      }));
    },
  };
}

const TOKEN_SCHEMA_ID = 'https://www.designtokens.org/schemas/2025.10/format/token.json';
let tokenValidator: ValidateFunction | undefined;

/** Validates one DTCG token object with the official `format/token.json` schema. */
export function validateDtcgToken(token: unknown): Array<{ pointer: string; message: string }> {
  if (tokenValidator === undefined) {
    const dir = fileURLToPath(new URL('../schema/', import.meta.url));
    const ajv = new Ajv({ allErrors: true });
    addFormats.default(ajv);
    for (const path of listJson(join(dir, DTCG_DIR))) ajv.addSchema(readSchema(path));
    const fn = ajv.getSchema(TOKEN_SCHEMA_ID);
    if (fn === undefined) throw new Error(`schema for DTCG token not found in ${dir}`);
    tokenValidator = fn;
  }
  if (tokenValidator(token)) return [];
  return cleanErrors(tokenValidator.errors ?? [], token);
}

const WRAPPERS = new Set(['allOf', 'anyOf', 'oneOf']);

function escapePointerToken(s: string): string {
  return s.replace(/~/g, '~0').replace(/\//g, '~1');
}

function valueAt(data: unknown, pointer: string): unknown {
  let cur = data;
  for (const raw of pointer.split('/').slice(1)) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export function cleanErrors(errors: ErrorObject[], data: unknown): { pointer: string; message: string }[] {
  // 1. `if` errors only restate a failed `then`; the real cause is reported under the `then` path.
  //    The spec keeps an `if` error only when no real cause sits under the same path. Under Ajv
  //    `allErrors` that never happens: a failing `then`/`else` always reports its own errors at the same
  //    instance path or deeper (even `then: false` reports "boolean schema is false" at the same
  //    path), so dropping every `if` error is equivalent and never hides the cause.
  const kept = errors.filter((e) => e.keyword !== 'if');

  // 2. allOf/anyOf/oneOf wrappers are dropped only when another error exists at the same path.
  //    A oneOf that failed because several branches matched (passingSchemas set) has no branch
  //    errors behind it, so it is the real error and always stays.
  const isWrapper = (e: ErrorObject) =>
    WRAPPERS.has(e.keyword) && !(e.keyword === 'oneOf' && e.params.passingSchemas != null);
  const hasOther = new Set(kept.filter((e) => !isWrapper(e)).map((e) => e.instancePath));
  const real = kept.filter((e) => !(isWrapper(e) && hasOther.has(e.instancePath)));

  // 3. Messages.
  const out: { pointer: string; message: string }[] = [];
  const seen = new Set<string>();
  for (const e of real) {
    let pointer = e.instancePath;
    let message = e.message ?? e.keyword;
    if (e.keyword === 'unevaluatedProperties' || e.keyword === 'additionalProperties') {
      const prop = String(
        e.keyword === 'unevaluatedProperties' ? e.params.unevaluatedProperty : e.params.additionalProperty,
      );
      pointer = `${e.instancePath}/${escapePointerToken(prop)}`;
      message = `unsupported field "${prop}"`;
    } else if (e.keyword === 'enum' && e.instancePath.endsWith('/type') && e.schemaPath.includes('/nodeType/')) {
      message = `unsupported node type "${String(valueAt(data, e.instancePath))}"`;
    }
    // 4. Drop duplicate (pointer, message) pairs.
    const key = `${pointer}\0${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ pointer, message });
  }
  return out;
}
