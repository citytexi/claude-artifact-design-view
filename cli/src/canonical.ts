function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === 'object') {
    const src = value as Record<string, unknown>;
    // Null-prototype object: a "__proto__" key is stored as an own data property instead of
    // hitting the Object.prototype setter and vanishing from the output.
    const out: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(src).sort()) out[key] = sortValue(src[key]);
    return out;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}
