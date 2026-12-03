import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { ValidSource } from '../src/model.js';
import { resolverRule, tokenUnsupportedRule } from '../src/token-rules.js';
import { validateDesign } from '../src/validate.js';
import { copyFixture, fixturePath, writeJson } from './helpers.js';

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

const RES = 'tokens/resolver.json';

/** Diagnostics of one rule, reduced to where they point. */
function at(dir: string, rule: string) {
  return validateDesign(dir)
    .diagnostics.filter((x) => x.rule === rule)
    .map(({ file, pointer, rule }) => ({ file, pointer, rule }));
}

describe('token-unsupported in the resolver', () => {
  test('inline token source in a set', () => {
    const dir = variant('unsup-inline-source', RES, (d) => {
      d.sets.base.sources.push({ extra: { $type: 'number', $value: 1 } });
    });
    expect(at(dir, 'token-unsupported')).toEqual([
      { file: RES, pointer: '/sets/base/sources/1', rule: 'token-unsupported' },
    ]);
  });

  test('inline set in resolutionOrder', () => {
    const dir = variant('unsup-inline-set', RES, (d) => {
      d.resolutionOrder.unshift({ name: 'inline', type: 'set', sources: [{ $ref: 'base.tokens.json' }] });
    });
    expect(at(dir, 'token-unsupported')).toEqual([
      { file: RES, pointer: '/resolutionOrder/0', rule: 'token-unsupported' },
    ]);
  });

  test.each(['../x.tokens.json', 'https://e.com/a.json', 'sub/x.tokens.json', '#/sets/base/sources'])(
    '$ref %s',
    (ref) => {
      const dir = variant(`unsup-ref-${ref.replace(/[^a-z]/g, '')}`, RES, (d) => {
        d.sets.base.sources.push({ $ref: ref });
      });
      expect(at(dir, 'token-unsupported')).toEqual([
        { file: RES, pointer: '/sets/base/sources/1/$ref', rule: 'token-unsupported' },
      ]);
    },
  );
});

describe('resolver', () => {
  const only = (file: string, pointer: string) => [{ file, pointer, rule: 'resolver' }];

  test('token files but no resolver.json', () => {
    const dir = copyFixture('tokens', 'token-rules-res-none');
    rmSync(join(dir, RES));
    expect(at(dir, 'resolver')).toEqual(only(RES, ''));
  });

  test('missing file ref', () => {
    const dir = variant('res-missing-file', RES, (d) => {
      d.sets.base.sources.push({ $ref: 'missing.tokens.json' });
    });
    expect(at(dir, 'resolver')).toEqual(only(RES, '/sets/base/sources/1/$ref'));
  });

  test('#/sets/nope', () => {
    const dir = variant('res-no-set', RES, (d) => {
      d.sets.base.sources.push({ $ref: '#/sets/nope' });
    });
    expect(at(dir, 'resolver')).toEqual(only(RES, '/sets/base/sources/1/$ref'));
  });

  test('#/modifiers/nope', () => {
    const dir = variant('res-no-modifier', RES, (d) => {
      d.resolutionOrder.push({ $ref: '#/modifiers/nope' });
    });
    expect(at(dir, 'resolver')).toEqual(only(RES, '/resolutionOrder/2/$ref'));
  });

  test('set cycle is reported once at the ref that closes it', () => {
    const dir = variant('res-cycle', RES, (d) => {
      d.sets.a = { sources: [{ $ref: '#/sets/b' }] };
      d.sets.b = { sources: [{ $ref: '#/sets/a' }] };
    });
    expect(at(dir, 'resolver')).toEqual(only(RES, '/sets/b/sources/0/$ref'));
  });

  test('modifier twice in resolutionOrder', () => {
    const dir = variant('res-twice', RES, (d) => {
      d.resolutionOrder.push({ $ref: '#/modifiers/theme' });
    });
    expect(at(dir, 'resolver')).toEqual(only(RES, '/resolutionOrder/2/$ref'));
  });

  test('missing default', () => {
    const dir = variant('res-no-default', RES, (d) => {
      delete d.modifiers.theme.default;
    });
    expect(at(dir, 'resolver')).toEqual(only(RES, '/modifiers/theme'));
  });

  test('default not a context key', () => {
    const dir = variant('res-bad-default', RES, (d) => {
      d.modifiers.theme.default = 'blue';
    });
    expect(at(dir, 'resolver')).toEqual(only(RES, '/modifiers/theme/default'));
  });

  test('token file used only by a set not in resolutionOrder', () => {
    const dir = variant('res-unused', RES, (d) => {
      d.sets.extra = { sources: [{ $ref: 'extra.tokens.json' }] };
    });
    writeJson(dir, 'tokens/extra.tokens.json', { gap: { $type: 'number', $value: 1 } });
    expect(at(dir, 'resolver')).toEqual(only('tokens/extra.tokens.json', ''));
  });

  test('no token files and no resolver: both rules report nothing', () => {
    const src = { tokens: [], resolver: null } as unknown as ValidSource;
    expect(tokenUnsupportedRule(src)).toEqual([]);
    expect(resolverRule(src)).toEqual([]);
  });
});
