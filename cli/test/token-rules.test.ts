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

const BASE = 'tokens/base.tokens.json';

test('10. inherited $type: invalid value under inherited type is reported', () => {
  const dir = variant('type-bad', BASE, (d) => {
    d.space.sm.$value = '12px';
  });
  const out = validateDesign(dir).diagnostics;
  expect(out).toEqual([
    { file: BASE, pointer: '/space/sm/$value', message: 'must be object', rule: 'token-type' },
    {
      file: BASE,
      pointer: '/space/sm/$value',
      message: 'must match pattern "^\\{[^${}.][^{}.]*(\\.[^${}.][^{}.]*)*\\}$"',
      rule: 'token-type',
    },
  ]);
});

test('10. token with no $type anywhere and a non-alias value', () => {
  const dir = variant('type-none', BASE, (d) => {
    d.loose = { $value: 5 };
  });
  expect(validateDesign(dir).diagnostics).toEqual([
    { file: BASE, pointer: '/loose', message: 'token has no $type', rule: 'token-type' },
  ]);
});

test('10. untyped alias token gets no token-type diagnostic', () => {
  const dir = variant('type-alias', BASE, (d) => {
    d.loose = { $value: '{space.sm}' };
  });
  expect(validateDesign(dir).diagnostics.filter((x) => x.rule === 'token-type')).toEqual([]);
});
