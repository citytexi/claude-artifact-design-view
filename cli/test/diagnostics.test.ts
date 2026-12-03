import { expect, test } from 'vitest';
import { formatJson, formatText, sortDiagnostics } from '../src/diagnostics.js';

test('formatText sorts and counts', () => {
  const d = [
    { file: 'screens/b.json', pointer: '', message: 'x', rule: 'json' },
    { file: 'document.json', pointer: '/pages/0', message: 'y', rule: 'schema' },
  ];
  expect(formatText(d)).toBe('document.json:/pages/0: y\nscreens/b.json: x\n2 errors');
});

test('single error is singular', () => {
  expect(formatText([{ file: 'a', pointer: '', message: 'm', rule: 'json' }])).toMatch(/\n1 error$/);
});

test('sortDiagnostics orders by file, pointer, message and returns a new array', () => {
  const d = [
    { file: 'a', pointer: '/z', message: 'm', rule: 'schema' },
    { file: 'a', pointer: '/b', message: 'z', rule: 'schema' },
    { file: 'a', pointer: '/b', message: 'a', rule: 'schema' },
  ];
  const s = sortDiagnostics(d);
  expect(s).not.toBe(d);
  expect(s.map((x) => x.pointer + x.message)).toEqual(['/ba', '/bz', '/zm']);
  expect(d[0].pointer).toBe('/z');
});

test('formatJson is sorted array', () => {
  const d = [
    { file: 'b', pointer: '', message: 'x', rule: 'json' },
    { file: 'a', pointer: '', message: 'x', rule: 'json' },
  ];
  expect(JSON.parse(formatJson(d)).map((x: { file: string }) => x.file)).toEqual(['a', 'b']);
});
