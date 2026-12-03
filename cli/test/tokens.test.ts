import { describe, expect, test } from 'vitest';
import { flattenTokens } from '../src/tokens.js';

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
