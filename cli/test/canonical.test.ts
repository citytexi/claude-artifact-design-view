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

test('keeps a "__proto__" key as data', () => {
  const s = canonicalJson(JSON.parse('{"__proto__":{"a":1},"b":2}'));
  expect(s).toBe('{"__proto__":{"a":1},"b":2}');
});

test('nested "__proto__" key is kept and sorted', () => {
  expect(canonicalJson(JSON.parse('{"x":{"z":1,"__proto__":{"b":2,"a":1}}}'))).toBe(
    '{"x":{"__proto__":{"a":1,"b":2},"z":1}}',
  );
});
