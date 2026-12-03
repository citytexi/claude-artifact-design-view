import { expect, test } from 'vitest';
import { canonicalJson } from '../src/canonical.js';

test('sorts keys recursively, keeps array order', () => {
  expect(canonicalJson({ b: 1, a: { d: [3, 1], c: null } })).toBe('{"a":{"c":null,"d":[3,1]},"b":1}');
});

test('same value different key order gives same string', () => {
  expect(canonicalJson({ x: 1, y: { q: 1, p: 2 } })).toBe(canonicalJson({ y: { p: 2, q: 1 }, x: 1 }));
});

test('sorts by code unit, not locale', () => {
  expect(canonicalJson({ a: 1, B: 2 })).toBe('{"B":2,"a":1}');
});
