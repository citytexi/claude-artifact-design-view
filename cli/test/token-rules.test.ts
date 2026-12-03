import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { validateDesign } from '../src/validate.js';
import { copyFixture, fixturePath } from './helpers.js';

type Json = any;

/** Copies the tokens fixture, lets `edit` change one JSON file, and returns the copy. */
export function variant(tmpName: string, file: string, edit: (data: Json) => void): string {
  const dir = copyFixture('tokens', `token-rules-${tmpName}`);
  const p = join(dir, file);
  const data = JSON.parse(readFileSync(p, 'utf8'));
  edit(data);
  writeFileSync(p, JSON.stringify(data));
  return dir;
}

test('fixture passes every structure rule and every token rule', () => {
  expect(validateDesign(fixturePath('tokens')).diagnostics).toEqual([]);
});
