import { sortDiagnostics, type Diagnostic } from './diagnostics.js';
import { loadDesign, type DesignSource } from './load.js';
import { createSchemaValidator } from './schemas.js';

export type ValidationRule = (src: DesignSource) => Diagnostic[];

/** Extension point: later issues append rules here. */
export const rules: ValidationRule[] = [];

const schemaValidator = createSchemaValidator();

export function validateDesign(
  dir: string,
  opts: { rules?: ValidationRule[] } = {},
): { source: DesignSource; diagnostics: Diagnostic[] } {
  const { source, diagnostics } = loadDesign(dir);
  const found: Diagnostic[] = [...diagnostics];
  for (const f of source.files) found.push(...schemaValidator.validate(f.kind, f.file, f.data));
  if (found.length === 0) {
    for (const rule of opts.rules ?? rules) found.push(...rule(source));
  }
  return { source, diagnostics: sortDiagnostics(found) };
}
