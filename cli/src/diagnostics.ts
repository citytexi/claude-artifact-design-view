export interface Diagnostic {
  file: string;
  pointer: string;
  message: string;
  rule: string;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sortDiagnostics(d: Diagnostic[]): Diagnostic[] {
  return [...d].sort(
    (a, b) => cmp(a.file, b.file) || cmp(a.pointer, b.pointer) || cmp(a.message, b.message),
  );
}

export function formatText(d: Diagnostic[]): string {
  const lines = sortDiagnostics(d).map((x) =>
    x.pointer === '' ? `${x.file}: ${x.message}` : `${x.file}:${x.pointer}: ${x.message}`,
  );
  lines.push(d.length === 1 ? '1 error' : `${d.length} errors`);
  return lines.join('\n');
}

export function formatJson(d: Diagnostic[]): string {
  return JSON.stringify(sortDiagnostics(d), null, 2);
}
