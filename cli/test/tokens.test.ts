import { describe, expect, test } from 'vitest';
import type { ValidSource } from '../src/model.js';
import { aliasSites, flattenTokens, resolveRef, resolveTokens, type FlatToken } from '../src/tokens.js';

const dim = { value: 8, unit: 'px' };

describe('flattenTokens', () => {
  test('inherits group $type; own $type overrides', () => {
    const { tokens, problems } = flattenTokens('tokens/a.tokens.json', {
      space: { $type: 'dimension', sm: { $value: dim }, n: { $type: 'number', $value: 1 } },
      loose: { $value: 'x' },
    } as any);
    expect(problems).toEqual([]);
    expect(tokens).toEqual([
      { path: 'space.sm', file: 'tokens/a.tokens.json', pointer: '/space/sm', value: dim, type: 'dimension' },
      { path: 'space.n', file: 'tokens/a.tokens.json', pointer: '/space/n', value: 1, type: 'number' },
      { path: 'loose', file: 'tokens/a.tokens.json', pointer: '/loose', value: 'x', type: undefined },
    ]);
  });

  test('escapes ~ and / in pointers', () => {
    const { tokens } = flattenTokens('f', { 'a/b~c': { $value: 1 } } as any);
    expect(tokens[0]).toMatchObject({ path: 'a/b~c', pointer: '/a~1b~0c' });
  });

  test.each([
    ['token $ref', { t: { $ref: '#/x/$value' } }, '/t/$ref', 0],
    ['inner $ref', { t: { $value: { a: { $ref: '#/x' } } } }, '/t/$value/a', 1],
    ['$extends', { g: { $extends: '{h}', t: { $value: 1 } } }, '/g/$extends', 1],
    ['$root', { g: { $root: { $value: 1 } } }, '/g/$root', 0],
  ])('%s is token-unsupported', (_n, data, ptr, emitted) => {
    const { tokens, problems } = flattenTokens('f', data as any);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ rule: 'token-unsupported', file: 'f', pointer: ptr });
    expect(tokens).toHaveLength(emitted);
  });
});

describe('resolveTokens', () => {
  const file = (name: string) => ({ file: `tokens/${name}.tokens.json`, data: {} });
  const src = {
    tokens: ['base', 'light', 'dark', 'sm', 'lg'].map(file),
    resolver: {
      file: 'tokens/resolver.json',
      data: {
        sets: { base: { sources: [{ $ref: 'base.tokens.json' }] } },
        modifiers: {
          size: { contexts: { sm: [{ $ref: 'sm.tokens.json' }], lg: [{ $ref: 'lg.tokens.json' }] }, default: 'lg' },
          theme: {
            contexts: { light: [{ $ref: 'light.tokens.json' }], dark: [{ $ref: 'dark.tokens.json' }] },
            default: 'dark',
          },
        },
        resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/theme' }, { $ref: '#/modifiers/size' }],
      },
    },
  } as unknown as ValidSource;

  test('combinations follow resolutionOrder, then context key order', () => {
    const r = resolveTokens(src);
    expect(r.problems).toEqual([]);
    expect(r.blocked).toBe(false);
    expect(r.combinations.map((c) => c.label)).toEqual([
      'theme=light, size=sm',
      'theme=light, size=lg',
      'theme=dark, size=sm',
      'theme=dark, size=lg',
    ]);
    expect(r.defaultIndex).toBe(3);
    expect(r.combinations[1]).toEqual({
      context: [
        ['theme', 'light'],
        ['size', 'lg'],
      ],
      label: 'theme=light, size=lg',
      files: ['tokens/base.tokens.json', 'tokens/light.tokens.json', 'tokens/lg.tokens.json'],
      tokens: new Map(),
    });
  });

  test('is cached per source', () => {
    expect(resolveTokens(src)).toBe(resolveTokens(src));
  });

  test('no resolver and no token files: one empty combination', () => {
    const r = resolveTokens({ tokens: [], resolver: null } as unknown as ValidSource);
    expect(r).toEqual({
      tokensByFile: new Map(),
      combinations: [{ context: [], label: '', files: [], tokens: new Map() }],
      defaultIndex: 0,
      problems: [],
      blocked: false,
    });
  });
});

describe('resolver file $ref', () => {
  const withRef = (ref: string) =>
    ({
      tokens: [{ file: 'tokens/Base.tokens.json', data: {} }],
      resolver: {
        file: 'tokens/resolver.json',
        data: { sets: { base: { sources: [{ $ref: ref }] } }, resolutionOrder: [{ $ref: '#/sets/base' }] },
      },
    }) as unknown as ValidSource;

  test('any single segment ending in .tokens.json that the loader accepts', () => {
    expect(resolveTokens(withRef('Base.tokens.json')).problems).toEqual([]);
  });

  test.each([
    '/abs.tokens.json',
    'sub/x.tokens.json',
    '../x.tokens.json',
    'https://e.com/x.tokens.json',
    'a\\b.tokens.json',
    'a#b.tokens.json',
    '.tokens.json',
  ])('%s is token-unsupported', (ref) => {
    expect(resolveTokens(withRef(ref)).problems.filter((p) => p.file === 'tokens/resolver.json')).toEqual([
      {
        rule: 'token-unsupported',
        file: 'tokens/resolver.json',
        pointer: '/sets/base/sources/0/$ref',
        message: `unsupported $ref: ${ref}`,
      },
    ]);
  });
});

describe('merge and alias resolution', () => {
  const brand = (g: number) => ({ colorSpace: 'srgb', components: [0, g, 1] });
  const src = {
    tokens: [
      {
        file: 'tokens/base.tokens.json',
        data: {
          color: {
            $type: 'color',
            surface: { $value: '{color.brand}' },
            a: { $value: '{color.b}' },
            b: { $value: '{color.a}' },
          },
        },
      },
      { file: 'tokens/light.tokens.json', data: { color: { $type: 'color', brand: { $value: brand(0.5) } } } },
      { file: 'tokens/dark.tokens.json', data: { color: { $type: 'color', brand: { $value: brand(0.75) } } } },
    ],
    resolver: {
      file: 'tokens/resolver.json',
      data: {
        sets: { base: { sources: [{ $ref: 'base.tokens.json' }] } },
        modifiers: {
          theme: {
            contexts: { light: [{ $ref: 'light.tokens.json' }], dark: [{ $ref: 'dark.tokens.json' }] },
            default: 'light',
          },
        },
        resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/theme' }],
      },
    },
  } as unknown as ValidSource;
  const r = resolveTokens(src);
  const dark = r.combinations.find((c) => c.label === 'theme=dark')!;

  test('later files override earlier ones', () => {
    expect(r.problems).toEqual([]);
    expect(resolveRef(dark, '{color.brand}')).toMatchObject({
      ok: true,
      type: 'color',
      value: brand(0.75),
      token: { file: 'tokens/dark.tokens.json', path: 'color.brand' },
    });
  });

  test('alias chains resolve to the end value', () => {
    expect(resolveRef(dark, '{color.surface}')).toMatchObject({ ok: true, type: 'color', value: brand(0.75) });
  });

  test('chain lists every definition visited', () => {
    const r1 = resolveRef(dark, '{color.surface}');
    expect(r1.ok && r1.chain.map((t) => t.path)).toEqual(['color.surface', 'color.brand']);
  });

  test('missing and cycle', () => {
    expect(resolveRef(dark, '{color.nope}')).toMatchObject({ ok: false, reason: 'missing' });
    expect(resolveRef(dark, '{color.a}')).toMatchObject({ ok: false, reason: 'cycle' });
  });
});

describe('aliasSites', () => {
  const tok = (pointer: string, type: FlatToken['type'], value: unknown): FlatToken => ({
    path: 'x',
    file: 'f',
    pointer,
    type,
    value,
  });

  test('shadow sub-field alias expects the sub-field type', () => {
    const t = tok('/shadow/card', 'shadow', { color: '{color.shadow}', offsetX: dim, offsetY: dim, blur: dim, spread: dim });
    expect(aliasSites(t)).toEqual([{ pointer: '/shadow/card/$value/color', ref: '{color.shadow}', expected: 'color' }]);
  });

  test('whole shadow array item alias expects shadow', () => {
    const t = tok('/shadow/stack', 'shadow', ['{shadow.a}', { color: '{color.c}', offsetX: '{space.x}' }]);
    expect(aliasSites(t)).toEqual([
      { pointer: '/shadow/stack/$value/0', ref: '{shadow.a}', expected: 'shadow' },
      { pointer: '/shadow/stack/$value/1/color', ref: '{color.c}', expected: 'color' },
      { pointer: '/shadow/stack/$value/1/offsetX', ref: '{space.x}', expected: 'dimension' },
    ]);
  });

  test('whole-value alias expects the token type, or none when untyped', () => {
    expect(aliasSites(tok('/a', 'color', '{b}'))).toEqual([{ pointer: '/a/$value', ref: '{b}', expected: 'color' }]);
    expect(aliasSites(tok('/a', undefined, '{b}'))).toEqual([{ pointer: '/a/$value', ref: '{b}', expected: undefined }]);
  });

  test('nested composites: border style dashArray, gradient, typography, transition, cubicBezier', () => {
    expect(aliasSites(tok('/b', 'border', { color: '{c}', width: '{w}', style: { dashArray: ['{d}'], lineCap: 'round' } })))
      .toEqual([
        { pointer: '/b/$value/color', ref: '{c}', expected: 'color' },
        { pointer: '/b/$value/width', ref: '{w}', expected: 'dimension' },
        { pointer: '/b/$value/style/dashArray/0', ref: '{d}', expected: 'dimension' },
      ]);
    expect(aliasSites(tok('/g', 'gradient', ['{g}', { color: '{c}', position: '{p}' }]))).toEqual([
      { pointer: '/g/$value/0', ref: '{g}', expected: 'gradient' },
      { pointer: '/g/$value/1/color', ref: '{c}', expected: 'color' },
      { pointer: '/g/$value/1/position', ref: '{p}', expected: 'number' },
    ]);
    expect(
      aliasSites(tok('/t', 'typography', { fontFamily: '{f}', fontSize: '{s}', fontWeight: '{w}', lineHeight: '{l}' })).map(
        (s) => s.expected,
      ),
    ).toEqual(['fontFamily', 'dimension', 'fontWeight', 'number']);
    expect(aliasSites(tok('/t', 'transition', { duration: '{d}', timingFunction: '{c}' })).map((s) => s.expected)).toEqual([
      'duration',
      'cubicBezier',
    ]);
    expect(aliasSites(tok('/c', 'cubicBezier', ['{n}', 0, 1, 1])).map((s) => s.expected)).toEqual(['number']);
  });
});
