import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { ValidSource } from '../src/model.js';
import {
  compareTokenValue,
  resolverRule,
  tokenAliasRule,
  tokenBindingRule,
  tokenPathRule,
  tokenRules,
  tokenTypeRule,
  tokenUnsupportedRule,
  tokenValueRule,
} from '../src/token-rules.js';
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

/** Edits one more JSON file in a copy made by `variant`. */
function variant2(dir: string, file: string, edit: (data: Json) => void): string {
  const p = join(dir, file);
  const data = JSON.parse(readFileSync(p, 'utf8'));
  edit(data);
  writeFileSync(p, JSON.stringify(data));
  return dir;
}

test('token rules are registered as default rules', async () => {
  const { rules } = await import('../src/validate.js');
  for (const r of tokenRules) expect(rules).toContain(r);
  expect(tokenRules).toEqual([
    tokenUnsupportedRule,
    resolverRule,
    tokenPathRule,
    tokenTypeRule,
    tokenAliasRule,
    tokenBindingRule,
    tokenValueRule,
  ]);
});

test('references and valid fixtures pass the default rules', () => {
  expect(validateDesign(fixturePath('references')).diagnostics).toEqual([]);
  expect(validateDesign(fixturePath('valid')).diagnostics).toEqual([]);
});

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

test('P1: an untyped token whose $value is a $ref object is only token-unsupported', () => {
  const dir = variant('type-ref', BASE, (d) => {
    d.loose = { $value: { $ref: '#/space/sm/$value' } };
  });
  expect(validateDesign(dir).diagnostics.map(({ file, pointer, rule }) => ({ file, pointer, rule }))).toEqual([
    { file: BASE, pointer: '/loose/$value', rule: 'token-unsupported' },
  ]);
});

test('P1: a token with an inherited $type and a $ref object $value is only token-unsupported', () => {
  const dir = variant('type-ref-inherited', BASE, (d) => {
    d.space.ref = { $value: { $ref: '#/space/sm/$value' } };
  });
  expect(validateDesign(dir).diagnostics.map(({ file, pointer, rule }) => ({ file, pointer, rule }))).toEqual([
    { file: BASE, pointer: '/space/ref/$value', rule: 'token-unsupported' },
  ]);
});

test('P5: tokens below a group with $extends get no token-type diagnostic', () => {
  const dir = variant('type-extends', BASE, (d) => {
    d.ext = { $extends: '{space}', inner: { gap: { $value: { value: 1, unit: 'px' } } } };
    d.space.$extends = '{size}';
    d.space.bad = { $value: '12px' };
  });
  expect(validateDesign(dir).diagnostics.map(({ file, pointer, rule }) => ({ file, pointer, rule }))).toEqual([
    { file: BASE, pointer: '/ext/$extends', rule: 'token-unsupported' },
    { file: BASE, pointer: '/space/$extends', rule: 'token-unsupported' },
  ]);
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

  test.each([
    '../x.tokens.json',
    'https://e.com/a.json',
    'https://e.com/x.tokens.json',
    'sub/x.tokens.json',
    '/abs.tokens.json',
    '.tokens.json',
    '#/sets/base/sources',
  ])(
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

test('a token file name the loader accepts, such as Base.tokens.json, is a supported $ref', () => {
  const dir = variant('ref-upper', RES, (d) => {
    d.sets.base.sources = [{ $ref: 'Base.tokens.json' }];
  });
  renameSync(join(dir, BASE), join(dir, 'tokens/Base.tokens.json'));
  expect(validateDesign(dir).diagnostics).toEqual([]);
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

  test('P3: a modifier $ref typo is reported once, not again as unused files', () => {
    const dir = variant('res-p3', RES, (d) => {
      d.resolutionOrder[1].$ref = '#/modifiers/thme';
    });
    expect(validateDesign(dir).diagnostics).toEqual([
      { file: RES, pointer: '/resolutionOrder/1/$ref', message: 'modifier not found: #/modifiers/thme', rule: 'resolver' },
    ]);
  });

  test('P7: a file $ref typo is reported once, not again as an unused file', () => {
    const dir = variant('res-p7', RES, (d) => {
      d.sets.base.sources[0].$ref = 'bse.tokens.json';
    });
    expect(validateDesign(dir).diagnostics).toEqual([
      { file: RES, pointer: '/sets/base/sources/0/$ref', message: 'token file not found: bse.tokens.json', rule: 'resolver' },
    ]);
  });

  test('an unsupported $ref also skips the unused-file check', () => {
    const dir = variant('res-unsup-skip', RES, (d) => {
      d.sets.base.sources[0].$ref = 'sub/base.tokens.json';
    });
    expect(at(dir, 'resolver')).toEqual([]);
    expect(at(dir, 'token-unsupported')).toEqual([
      { file: RES, pointer: '/sets/base/sources/0/$ref', rule: 'token-unsupported' },
    ]);
  });

  test('no token files and no resolver: both rules report nothing', () => {
    const src = { tokens: [], resolver: null } as unknown as ValidSource;
    expect(tokenUnsupportedRule(src)).toEqual([]);
    expect(resolverRule(src)).toEqual([]);
  });
});

const DARK = 'tokens/dark.tokens.json';
const LIGHT = 'tokens/light.tokens.json';
const srgb = { colorSpace: 'srgb', components: [1, 0, 0] };

describe('token-path', () => {
  test('a token in one file and tokens under its path in a later file', () => {
    let dir = variant('path-group', BASE, (d) => {
      d.color.brand = { $value: srgb };
    });
    dir = variant2(dir, DARK, (d) => {
      d.color.brand = { hover: { $value: srgb } };
    });
    expect(validateDesign(dir).diagnostics.filter((x) => x.rule === 'token-path')).toEqual([
      {
        file: DARK,
        pointer: '/color/brand/hover',
        message: 'token color.brand.hover is inside token color.brand',
        rule: 'token-path',
      },
    ]);
  });

  test('the same file in a set and in a context is not a conflict', () => {
    const dir = variant('path-same-file', RES, (d) => {
      d.sets.base.sources.push({ $ref: 'dark.tokens.json' });
    });
    expect(validateDesign(dir).diagnostics).toEqual([]);
  });
});

describe('token-alias', () => {
  const alias = (dir: string) =>
    validateDesign(dir)
      .diagnostics.filter((x) => x.rule === 'token-alias')
      .map(({ file, pointer, message }) => ({ file, pointer, message }));

  test('missing in one combination only names that combination', () => {
    let dir = variant('alias-dark', BASE, (d) => {
      d.color.accent = { $value: '{color.nope}' };
    });
    dir = variant2(dir, LIGHT, (d) => {
      d.color.nope = { $value: srgb };
    });
    expect(alias(dir)).toEqual([
      { file: BASE, pointer: '/color/accent/$value', message: 'token not found: {color.nope} (theme=dark)' },
    ]);
  });

  test('missing in every checked combination has no suffix', () => {
    const dir = variant('alias-all', DARK, (d) => {
      d.color.accent = { $value: '{color.nope}' };
    });
    expect(alias(dir)).toEqual([{ file: DARK, pointer: '/color/accent/$value', message: 'token not found: {color.nope}' }]);
  });

  test('cycle is reported at every definition on it', () => {
    const dir = variant('alias-cycle', BASE, (d) => {
      d.color.a = { $value: '{color.b}' };
      d.color.b = { $value: '{color.a}' };
      d.color.c = { $value: '{color.a}' };
    });
    const out = alias(dir);
    expect(out.map((x) => x.pointer)).toEqual(['/color/a/$value', '/color/b/$value']);
    for (const x of out) expect(x.message).toContain('cycle');
  });

  test('target $type differs from the sub-field type', () => {
    const dir = variant('alias-type', BASE, (d) => {
      d.elevation.card.$value.color = '{space.sm}';
    });
    expect(alias(dir)).toEqual([
      {
        file: BASE,
        pointer: '/elevation/card/$value/color',
        message: '{space.sm} has $type dimension, expected color',
      },
    ]);
  });

  test('alias to a broken token is reported only at the broken site', () => {
    const dir = variant('alias-downstream', BASE, (d) => {
      d.color.broken = { $value: '{color.nope}' };
      d.color.user = { $value: '{color.broken}' };
      d.loose = { $value: 5 };
      d.color.untyped = { $value: '{loose}' };
    });
    expect(alias(dir)).toEqual([{ file: BASE, pointer: '/color/broken/$value', message: 'token not found: {color.nope}' }]);
  });

  test('a definition shadowed in every combination is still checked, once', () => {
    let dir = variant('alias-shadowed', BASE, (d) => {
      d.color.bg = { $value: '{color.nope}' };
    });
    dir = variant2(dir, LIGHT, (d) => {
      d.color.bg = { $value: srgb };
    });
    dir = variant2(dir, DARK, (d) => {
      d.color.bg = { $value: srgb };
    });
    expect(alias(dir)).toEqual([{ file: BASE, pointer: '/color/bg/$value', message: 'token not found: {color.nope}' }]);
  });

  test('blocked by token-unsupported', () => {
    let dir = variant('alias-blocked', BASE, (d) => {
      d.color.accent = { $value: '{color.nope}' };
    });
    dir = variant2(dir, RES, (d) => {
      d.sets.base.sources.push({ extra: { $type: 'number', $value: 1 } });
    });
    expect(at(dir, 'token-unsupported')).toHaveLength(1);
    expect(validateDesign(dir, { rules: [tokenAliasRule] }).diagnostics).toEqual([]);
  });
});

describe('token-binding', () => {
  const HOME = 'screens/home.json';
  const bind = (dir: string) =>
    validateDesign(dir)
      .diagnostics.filter((x) => x.rule === 'token-binding')
      .map(({ file, pointer, message }) => ({ file, pointer, message }));
  const withBindings = (name: string, add: Record<string, string>) =>
    variant(name, HOME, (d) => {
      Object.assign(d.boundVariables, add);
    });
  const P = '/boundVariables/';

  test('missing in every combination has no suffix', () => {
    const dir = withBindings('bind-missing', { itemSpacing: '{space.nope}' });
    expect(bind(dir)).toEqual([{ file: HOME, pointer: P + 'itemSpacing', message: 'token not found: {space.nope}' }]);
  });

  test('present in one combination only names the other', () => {
    const dir = variant2(withBindings('bind-dark', { itemSpacing: '{space.light-only}' }), LIGHT, (d) => {
      d.space = { $type: 'dimension', 'light-only': { $value: { value: 1, unit: 'px' } } };
    });
    expect(bind(dir)).toEqual([
      { file: HOME, pointer: P + 'itemSpacing', message: 'token not found: {space.light-only} (theme=dark)' },
    ]);
  });

  test('type not accepted at the position', () => {
    const dir = withBindings('bind-type', {
      width: '{color.brand}',
      lineHeight: '{opacity.muted}',
      opacity: '{space.sm}',
    });
    expect(bind(dir)).toEqual([
      { file: HOME, pointer: P + 'lineHeight', message: '{opacity.muted} has $type number; lineHeight needs dimension' },
      { file: HOME, pointer: P + 'opacity', message: '{space.sm} has $type dimension; opacity needs number' },
      { file: HOME, pointer: P + 'width', message: '{color.brand} has $type color; width needs dimension or number' },
    ]);
  });

  test('color bound to a dimension token', () => {
    const dir = variant('bind-paint', HOME, (d) => {
      d.fills[0].boundVariables.color = '{space.sm}';
    });
    expect(bind(dir)).toEqual([
      { file: HOME, pointer: '/fills/0/boundVariables/color', message: '{space.sm} has $type dimension; color needs color' },
    ]);
  });

  test('a key with no DTCG type is reported without resolving', () => {
    const dir = withBindings('bind-nodtcg', { fontStyle: '{space.nope}' });
    expect(bind(dir)).toEqual([{ file: HOME, pointer: P + 'fontStyle', message: 'fontStyle binding has no DTCG token type' }]);
  });

  test('a binding to a token in a cycle is left to token-alias', () => {
    const dir = variant2(withBindings('bind-cycle', { itemSpacing: '{space.a}' }), BASE, (d) => {
      d.space.a = { $value: '{space.b}' };
      d.space.b = { $value: '{space.a}' };
    });
    expect(bind(dir)).toEqual([]);
    expect(at(dir, 'token-alias')).toHaveLength(2);
  });

  test('a binding to an untyped token is left to token-type', () => {
    const dir = variant2(withBindings('bind-untyped', { itemSpacing: '{loose}' }), BASE, (d) => {
      d.loose = { $value: 5 };
    });
    expect(bind(dir)).toEqual([]);
  });

  test('a binding to an alias whose target is missing is left to token-alias', () => {
    const dir = variant2(withBindings('bind-gone', { itemSpacing: '{space.x}' }), BASE, (d) => {
      d.space.x = { $value: '{space.gone}' };
    });
    expect(bind(dir)).toEqual([]);
    expect(at(dir, 'token-alias')).toEqual([{ file: BASE, pointer: '/space/x/$value', rule: 'token-alias' }]);
  });

  test('case A: a target token-alias reports is skipped even when its type resolves', () => {
    const dir = variant2(withBindings('bind-a', { itemSpacing: '{elevation.card}' }), BASE, (d) => {
      d.elevation.card.$value.color = '{space.sm}';
    });
    expect(bind(dir)).toEqual([]);
    expect(at(dir, 'token-alias')).toHaveLength(1);
  });

  test('case A (whole-value): a typed alias whose target type differs is skipped', () => {
    const dir = variant2(
      variant('bind-a2', HOME, (d) => {
        d.fills[0].boundVariables.color = '{space.x}';
      }),
      BASE,
      (d) => {
        d.space.x = { $type: 'dimension', $value: '{color.brand}' };
      },
    );
    expect(bind(dir)).toEqual([]);
    expect(
      validateDesign(dir)
        .diagnostics.filter((x) => x.rule === 'token-alias')
        .map(({ file, pointer, message }) => ({ file, pointer, message })),
    ).toEqual([
      { file: BASE, pointer: '/space/x/$value', message: '{color.brand} has $type color, expected dimension' },
    ]);
  });

  test('case B: a target token-type reports is skipped, also through an alias hop', () => {
    const dir = variant2(withBindings('bind-b', { opacity: '{space.bad}', itemSpacing: '{space.via}' }), BASE, (d) => {
      d.space.bad = { $value: '12px' };
      d.space.via = { $value: '{space.bad}' };
    });
    expect(bind(dir)).toEqual([]);
    expect(at(dir, 'token-type').length).toBeGreaterThan(0);
  });

  test('no token files at all: every binding is not found', () => {
    const dir = copyFixture('tokens', 'token-rules-bind-notokens');
    rmSync(join(dir, 'tokens'), { recursive: true });
    const out = validateDesign(dir, { rules: [tokenBindingRule] }).diagnostics;
    expect(out.length).toBeGreaterThan(0);
    for (const x of out) expect(x.message).toMatch(/^token not found: \{[^}]+\}$/);
  });

  test('P2: a site failing with a different message per combination is reported once', () => {
    let dir = variant('bind-p2', LIGHT, (d) => {
      d.color.brand = { $type: 'number', $value: 1 };
    });
    dir = variant2(dir, DARK, (d) => {
      d.color.brand = { $type: 'dimension', $value: { value: 1, unit: 'px' } };
    });
    const brand = '{color.brand}';
    expect(bind(dir)).toEqual([
      {
        file: HOME,
        pointer: '/children/0/fills/0/gradientStops/0/boundVariables/color',
        message: `${brand} has $type number; color needs color (theme=light)`,
      },
      {
        file: HOME,
        pointer: '/children/1/styleOverrideTable/1/fills/0/boundVariables/color',
        message: `${brand} has $type number; color needs color (theme=light)`,
      },
    ]);
    expect(
      validateDesign(dir)
        .diagnostics.filter((x) => x.rule === 'token-alias')
        .map(({ file, pointer, message }) => ({ file, pointer, message })),
    ).toEqual([
      { file: BASE, pointer: '/color/surface/$value', message: `${brand} has $type number, expected color (theme=light)` },
    ]);
  });

  test('P4: missing in one combination and the wrong type in another is one diagnostic', () => {
    const dir = variant2(withBindings('bind-p4', { itemSpacing: '{space.x}' }), DARK, (d) => {
      d.space = { $type: 'color', x: { $value: srgb } };
    });
    expect(bind(dir)).toEqual([
      { file: HOME, pointer: P + 'itemSpacing', message: 'token not found: {space.x} (theme=light)' },
    ]);
  });

  test('blocked by token-unsupported', () => {
    const dir = variant2(withBindings('bind-blocked', { itemSpacing: '{space.nope}' }), RES, (d) => {
      d.sets.base.sources.push({ extra: { $type: 'number', $value: 1 } });
    });
    expect(validateDesign(dir, { rules: [tokenBindingRule] }).diagnostics).toEqual([]);
  });
});

describe('compareTokenValue', () => {
  const blue = { colorSpace: 'srgb', components: [0, 0.4, 1] };
  test('color within 1/510 per channel, alpha defaults to 1', () => {
    expect(compareTokenValue('color', blue, { r: 0, g: 0.401, b: 1, a: 1 })).toEqual({ equal: true });
    expect(compareTokenValue('color', blue, { r: 0, g: 0.401, b: 1 })).toEqual({ equal: true });
    expect(compareTokenValue('color', blue, { r: 0, g: 0.41, b: 1, a: 1 })).toEqual({ equal: false });
    expect(compareTokenValue('color', blue, { r: 0, g: 0.4, b: 1, a: 0.5 })).toEqual({ equal: false });
  });
  test('color in another space or with a none component is uncomparable', () => {
    expect(compareTokenValue('color', { colorSpace: 'display-p3', components: [0, 0, 0] }, {})).toEqual({
      uncomparable: 'colorSpace display-p3',
    });
    expect(compareTokenValue('color', { colorSpace: 'srgb', components: [0, 'none', 0] }, {})).toEqual({
      uncomparable: 'component none',
    });
  });
  test('dimension compares px, not rem', () => {
    expect(compareTokenValue('dimension', { value: 16, unit: 'px' }, 16)).toEqual({ equal: true });
    expect(compareTokenValue('dimension', { value: 16, unit: 'px' }, 12)).toEqual({ equal: false });
    expect(compareTokenValue('dimension', { value: 1, unit: 'rem' }, 16)).toEqual({ uncomparable: 'unit rem' });
  });
  test('number uses 1e-6', () => {
    expect(compareTokenValue('number', 0.5, 0.5 + 1e-7)).toEqual({ equal: true });
    expect(compareTokenValue('number', 0.5, 0.5 + 1e-5)).toEqual({ equal: false });
  });
  test('fontFamily compares the first of an array', () => {
    expect(compareTokenValue('fontFamily', ['Inter', 'sans-serif'], 'Inter')).toEqual({ equal: true });
    expect(compareTokenValue('fontFamily', 'Inter', 'Roboto')).toEqual({ equal: false });
  });
  test('fontWeight names map to numbers', () => {
    expect(compareTokenValue('fontWeight', 'semi-bold', 600)).toEqual({ equal: true });
    expect(compareTokenValue('fontWeight', 'ultra-black', 950)).toEqual({ equal: true });
    expect(compareTokenValue('fontWeight', 700, 600)).toEqual({ equal: false });
  });
});

describe('token-value', () => {
  const HOME = 'screens/home.json';
  const P = '/boundVariables/';
  const val = (dir: string) =>
    validateDesign(dir)
      .diagnostics.filter((x) => x.rule === 'token-value')
      .map(({ file, pointer, message }) => ({ file, pointer, message }));

  test('a node value that differs names both values and the default context', () => {
    const dir = variant('val-width', HOME, (d) => {
      d.absoluteBoundingBox.width = 400;
    });
    expect(val(dir)).toEqual([
      {
        file: HOME,
        pointer: P + 'width',
        message: 'value 400 does not match {size.screen} = 375px (default context theme=light)',
      },
    ]);
  });

  test('a color mismatch renders the components', () => {
    const dir = variant('val-color', HOME, (d) => {
      d.fills[0].color = { r: 1, g: 0, b: 0, a: 1 };
    });
    expect(val(dir)).toEqual([
      {
        file: HOME,
        pointer: '/fills/0/boundVariables/color',
        message: 'value srgb(1 0 0 / 1) does not match {color.surface} = srgb(0 0.5 1 / 1) (default context theme=light)',
      },
    ]);
  });

  test('a removed original value is reported as missing', () => {
    const dir = variant('val-missing', HOME, (d) => {
      delete d.children[0].opacity;
    });
    expect(val(dir)).toEqual([
      {
        file: HOME,
        pointer: '/children/0/boundVariables/opacity',
        message: 'opacity is bound to {opacity.muted} but has no original value',
      },
    ]);
  });

  test('a fontSize binding on a RECTANGLE has no original value', () => {
    const dir = variant('val-rect-font', HOME, (d) => {
      d.children[0].boundVariables.fontSize = '{font.size.body}';
    });
    expect(val(dir)).toEqual([
      {
        file: HOME,
        pointer: '/children/0/boundVariables/fontSize',
        message: 'fontSize is bound to {font.size.body} but has no original value',
      },
    ]);
  });

  test('a rem token is uncomparable', () => {
    const dir = variant2(
      variant('val-rem', HOME, (d) => {
        d.boundVariables.itemSpacing = '{space.rem}';
      }),
      BASE,
      (d) => {
        d.space.rem = { $value: { value: 1, unit: 'rem' } };
      },
    );
    expect(val(dir)).toEqual([
      {
        file: HOME,
        pointer: P + 'itemSpacing',
        message: 'cannot compare itemSpacing with {space.rem}: unit rem (default context theme=light)',
      },
    ]);
  });

  test('a binding token-binding reports gets no token-value', () => {
    const dir = variant('val-wrongtype', HOME, (d) => {
      d.boundVariables.width = '{color.brand}';
    });
    expect(val(dir)).toEqual([]);
    expect(at(dir, 'token-binding')).toHaveLength(1);
  });

  test('a dark-only change is not compared', () => {
    const dir = variant('val-dark', DARK, (d) => {
      d.color.brand.$value.components = [1, 0, 0];
    });
    expect(val(dir)).toEqual([]);
  });

  test('a problem only in the dark combination does not stop the default comparison', () => {
    const dir = variant2(
      variant('val-darkgone', HOME, (d) => {
        d.absoluteBoundingBox.width = 400;
        d.boundVariables.itemSpacing = '{space.light-only}';
      }),
      LIGHT,
      (d) => {
        d.space = { $type: 'dimension', 'light-only': { $value: { value: 1, unit: 'px' } } };
      },
    );
    expect(val(dir).map((x) => x.pointer)).toEqual([P + 'itemSpacing', P + 'width']);
  });

  test('blocked by token-unsupported', () => {
    const dir = variant2(
      variant('val-blocked', HOME, (d) => {
        d.absoluteBoundingBox.width = 400;
      }),
      RES,
      (d) => {
        d.sets.base.sources.push({ extra: { $type: 'number', $value: 1 } });
      },
    );
    expect(validateDesign(dir, { rules: [tokenValueRule] }).diagnostics).toEqual([]);
  });
});
