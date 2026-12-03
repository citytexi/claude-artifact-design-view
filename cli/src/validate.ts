import { sortDiagnostics, type Diagnostic } from './diagnostics.js';
import { loadDesign, type DesignSource } from './load.js';
import { createSchemaValidator, type SchemaValidator } from './schemas.js';

export type ValidationRule = (src: DesignSource) => Diagnostic[];

/** Extension point: later issues append rules here. */
export const rules: ValidationRule[] = [];

// Created on first use, not at import: a missing or broken schema copy then fails inside the
// caller's error handling (the CLI prints one `error:` line and exits 2) instead of at load time.
let schemaValidator: SchemaValidator | undefined;

export function validateDesign(
  dir: string,
  opts: { rules?: ValidationRule[] } = {},
): { source: DesignSource; diagnostics: Diagnostic[] } {
  const { source, diagnostics } = loadDesign(dir);
  const found: Diagnostic[] = [...diagnostics];
  schemaValidator ??= createSchemaValidator();
  for (const f of source.files) found.push(...schemaValidator.validate(f.kind, f.file, f.data));
  if (found.length === 0) {
    for (const rule of opts.rules ?? rules) found.push(...rule(source));
  }
  return { source, diagnostics: sortDiagnostics(found) };
}
