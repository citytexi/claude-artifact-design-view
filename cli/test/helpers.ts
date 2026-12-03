import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const testDir = fileURLToPath(new URL('.', import.meta.url));

export function fixturePath(name: string): string {
  return join(testDir, 'fixtures', name);
}

/** Copies fixtures/<name> to test/.tmp/<tmpName> (replacing any old copy); returns the absolute path. */
export function copyFixture(name: string, tmpName: string): string {
  const dest = join(testDir, '.tmp', tmpName);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(fixturePath(name), dest, { recursive: true });
  return dest;
}

export function writeJson(dir: string, rel: string, data: unknown): void {
  const p = join(dir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(data));
}
