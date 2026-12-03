import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import type { Diagnostic } from '../src/diagnostics.js';
import { validateDesign } from '../src/validate.js';
import { copyFixture, fixturePath } from './helpers.js';

function addRotation(dir: string): void {
  const p = join(dir, 'screens/home.json');
  const data = JSON.parse(readFileSync(p, 'utf8'));
  data.rotation = 5;
  writeFileSync(p, JSON.stringify(data));
}

test('valid fixture passes', () => {
  expect(validateDesign(fixturePath('valid')).diagnostics).toEqual([]);
});

test('schema errors carry file path', () => {
  const dir = copyFixture('valid', 'validate-schema');
  addRotation(dir);
  const { diagnostics } = validateDesign(dir);
  expect(diagnostics.length).toBeGreaterThan(0);
  expect(diagnostics.some((d) => d.file === 'screens/home.json' && d.pointer === '/rotation')).toBe(true);
});

test('load and schema errors reported together', () => {
  const dir = copyFixture('valid', 'validate-both');
  addRotation(dir);
  writeFileSync(join(dir, 'notes.txt'), 'x');
  const { diagnostics } = validateDesign(dir);
  expect(diagnostics.some((d) => d.file === 'notes.txt')).toBe(true);
  expect(diagnostics.some((d) => d.file === 'screens/home.json')).toBe(true);
  expect(diagnostics).toEqual([...diagnostics].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0)));
});

test('rules run only when structure and schema pass', () => {
  const spy = vi.fn(() => [] as Diagnostic[]);
  validateDesign(fixturePath('valid'), { rules: [spy] });
  expect(spy).toHaveBeenCalledOnce();

  const dir = copyFixture('valid', 'validate-skip');
  addRotation(dir);
  const spy2 = vi.fn(() => [] as Diagnostic[]);
  validateDesign(dir, { rules: [spy2] });
  expect(spy2).not.toHaveBeenCalled();
});

test('rule diagnostics are included', () => {
  const d: Diagnostic = { file: 'document.json', pointer: '/x', message: 'bad', rule: 'custom' };
  const { diagnostics } = validateDesign(fixturePath('valid'), { rules: [() => [d]] });
  expect(diagnostics).toEqual([d]);
});
