import { describe, expect, test } from 'vitest';
import type { ValidSource } from '../src/model.js';
import { flattenTokens, resolveTokens } from '../src/tokens.js';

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
