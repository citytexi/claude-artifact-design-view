import { expect, test } from 'vitest';
import { createSchemaValidator } from '../src/schemas.js';

const v = createSchemaValidator();
const box = { x: 0, y: 0, width: 1, height: 1 };
const frame = {
  id: '1:1',
  name: 'Home',
  type: 'FRAME',
  absoluteBoundingBox: { x: 0, y: 0, width: 375, height: 812 },
  children: [],
};

test('valid screen has no diagnostics', () => expect(v.validate('screen', 's', frame)).toEqual([]));

test('unsupported node type in child', () => {
  const d = v.validate('screen', 's', {
    ...frame,
    children: [{ id: '1:2', name: 'S', type: 'SECTION', absoluteBoundingBox: box }],
  });
  expect(d).toContainEqual(
    expect.objectContaining({
      pointer: '/children/0/type',
      message: 'unsupported node type "SECTION"',
      rule: 'schema',
    }),
  );
});

test('closed field violation deep in tree keeps exact pointer', () => {
  const rect = { id: '1:3', name: 'R', type: 'RECTANGLE', absoluteBoundingBox: box, rotation: 45 };
  const d = v.validate('screen', 's', { ...frame, children: [{ ...frame, id: '1:2', children: [rect] }] });
  expect(d).toContainEqual(
    expect.objectContaining({
      pointer: '/children/0/children/0/rotation',
      message: 'unsupported field "rotation"',
    }),
  );
  expect(d.some((x) => /must match "then"/.test(x.message))).toBe(false);
});

test('$schema in screen is an error', () => {
  const d = v.validate('screen', 'screens/home.json', { $schema: 'x', ...frame });
  expect(d).toEqual([
    { file: 'screens/home.json', pointer: '/$schema', message: 'unsupported field "$schema"', rule: 'schema' },
  ]);
});

test('$schema in tokens file passes', () => {
  expect(
    v.validate('tokens', 't', {
      $schema: 'https://www.designtokens.org/schemas/2025.10/format.json',
      color: { $type: 'color', primary: { $value: { colorSpace: 'srgb', components: [0, 0.4, 1] } } },
    }),
  ).toEqual([]);
});

test('bad DTCG token is reported', () => {
  const d = v.validate('tokens', 't', { color: { primary: { $type: 'color', $value: 'red' } } });
  expect(d.length).toBeGreaterThan(0);
  expect(d.some((x) => x.pointer.startsWith('/color/primary'))).toBe(true);
  expect(d.every((x) => x.rule === 'schema' && x.file === 't')).toBe(true);
});

test('resolver missing resolutionOrder is reported', () => {
  const d = v.validate('resolver', 'tokens/resolver.json', { version: '2025.10' });
  expect(d).toContainEqual(
    expect.objectContaining({ file: 'tokens/resolver.json', pointer: '', rule: 'schema' }),
  );
  expect(d.some((x) => x.message.includes('resolutionOrder'))).toBe(true);
});

test('valid resolver passes', () => {
  expect(
    v.validate('resolver', 'r', {
      version: '2025.10',
      sets: { base: { sources: [{ $ref: 'base.tokens.json' }] } },
      resolutionOrder: [{ $ref: '#/sets/base' }],
    }),
  ).toEqual([]);
});

const variant = { id: '2:2', name: 'Size=Small', type: 'COMPONENT', absoluteBoundingBox: box, children: [] };
const componentSet = {
  id: '2:1',
  name: 'Button',
  type: 'COMPONENT_SET',
  absoluteBoundingBox: box,
  componentPropertyDefinitions: {
    Size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small'] },
  },
  children: [variant],
};

test('valid component set passes', () => expect(v.validate('component', 'c', componentSet)).toEqual([]));

test('invalid component set is reported at the variant', () => {
  const d = v.validate('component', 'c', { ...componentSet, children: [{ ...variant, rotation: 1 }] });
  expect(d).toContainEqual(
    expect.objectContaining({ pointer: '/children/0/rotation', message: 'unsupported field "rotation"' }),
  );
  expect(d.some((x) => /must match "then"/.test(x.message))).toBe(false);
});

const doc = {
  schemaVersion: 1,
  name: 'App',
  pages: [{ id: '0:1', name: 'Page 1', screens: ['home'] }],
};

test('valid document passes', () => expect(v.validate('document', 'document.json', doc)).toEqual([]));

test('invalid document is reported', () => {
  const d = v.validate('document', 'document.json', { ...doc, extra: true, schemaVersion: 2 });
  expect(d).toContainEqual(expect.objectContaining({ pointer: '/extra', message: 'unsupported field "extra"' }));
  expect(d).toContainEqual(expect.objectContaining({ pointer: '/schemaVersion' }));
});

test('multiple errors are all reported', () => {
  const rect = { id: '1:3', name: 'R', type: 'RECTANGLE', absoluteBoundingBox: box };
  const d = v.validate('screen', 's', {
    ...frame,
    children: [
      { ...rect, rotation: 45 },
      { ...rect, id: '1:4', type: 'SECTION' },
    ],
  });
  const pointers = d.map((x) => x.pointer);
  expect(pointers).toContain('/children/0/rotation');
  expect(pointers).toContain('/children/1/type');
});

test('duplicate (pointer, message) pairs are removed', () => {
  const d = v.validate('screen', 's', { ...frame, children: [{ id: '1:2', name: 'S', type: 'SECTION', absoluteBoundingBox: box }] });
  const keys = d.map((x) => `${x.pointer}\0${x.message}`);
  expect(new Set(keys).size).toBe(keys.length);
});
