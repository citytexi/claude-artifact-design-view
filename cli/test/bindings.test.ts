import { describe, expect, test } from 'vitest';
import { collectBindings, type Binding } from '../src/bindings.js';
import { loadDesign } from '../src/load.js';
import { asValidSource, type ValidSource } from '../src/model.js';
import { fixturePath } from './helpers.js';

function load(): ValidSource {
  return asValidSource(loadDesign(fixturePath('tokens')).source!);
}

function find(all: Binding[], pointer: string): Binding {
  const b = all.find((x) => x.pointer === pointer);
  if (b === undefined) throw new Error(`no binding at ${pointer}`);
  return b;
}

describe('collectBindings on the tokens fixture', () => {
  const src = load();
  const all = collectBindings(src);
  const home = (p: string) => find(all.filter((b) => b.file === 'screens/home.json'), p);

  test('collects every binding of the fixture', () => {
    expect(all).toHaveLength(20);
  });

  test('orders by file, node pre-order, then pointer', () => {
    expect(all.map((b) => b.file)).toEqual([...all.map((b) => b.file)].sort());
    const homeAll = all.filter((b) => b.file === 'screens/home.json');
    const nodeOf = (b: Binding) => b.pointer.match(/^((?:\/children\/\d+)*)/)![1]!;
    expect(nodeOf(homeAll[0]!)).toBe('');
    expect(homeAll[0]!.pointer < homeAll[1]!.pointer).toBe(true);
    expect(homeAll.at(-1)!.pointer).toBe('/children/1/styleOverrideTable/1/fills/0/boundVariables/color');
  });

  test('node width reads absoluteBoundingBox', () => {
    expect(home('/boundVariables/width')).toMatchObject({
      allowed: ['dimension', 'number'],
      original: { found: true, value: 375 },
    });
  });

  test('corner radius reads rectangleCornerRadii', () => {
    expect(home('/children/0/boundVariables/topLeftRadius').original).toEqual({ found: true, value: 4 });
  });

  test('individual stroke weight reads individualStrokeWeights', () => {
    expect(home('/children/0/boundVariables/strokeTopWeight').original).toEqual({ found: true, value: 2 });
  });

  test('style lineHeight reads lineHeightPx and allows dimension only', () => {
    expect(home('/children/1/style/boundVariables/lineHeight')).toMatchObject({
      allowed: ['dimension'],
      original: { found: true, value: 24 },
    });
  });

  test('override entry with fontSize uses its own value', () => {
    expect(home('/children/1/styleOverrideTable/1/boundVariables/fontSize').original).toEqual({
      found: true,
      value: 20,
    });
  });

  test('effect offsetY reads offset.y', () => {
    expect(find(all, '/effects/0/boundVariables/offsetY').original).toEqual({ found: true, value: 8 });
    expect(find(all, '/effects/0/boundVariables/spread').original).toEqual({ found: true, value: 0 });
  });

  test('gradient stop and override fill pointers', () => {
    expect(home('/children/0/fills/0/gradientStops/1/boundVariables/color')).toMatchObject({
      allowed: ['color'],
      ref: '{color.surface}',
      original: { found: true, value: { r: 0, g: 0.5, b: 1, a: 1 } },
    });
    home('/children/1/styleOverrideTable/1/fills/0/boundVariables/color');
  });

  test('node opacity present is read as is', () => {
    expect(home('/children/0/boundVariables/opacity')).toMatchObject({
      allowed: ['number'],
      original: { found: true, value: 0.5 },
    });
  });
});

describe('collectBindings edge cases', () => {
  test('absent fields give found:false, never a default', () => {
    const src = load();
    const box = src.screens[0]!.root.children![0] as any;
    delete box.opacity;
    delete box.rectangleCornerRadii;
    delete box.individualStrokeWeights;
    const all = collectBindings(src);
    expect(find(all, '/children/0/boundVariables/opacity').original).toEqual({ found: false });
    expect(find(all, '/children/0/boundVariables/topLeftRadius').original).toEqual({ found: false });
    expect(find(all, '/children/0/boundVariables/strokeTopWeight').original).toEqual({ found: false });
  });

  test('node-level text keys: TEXT reads style, others have no original', () => {
    const src = load();
    const root = src.screens[0]!.root as any;
    const label = root.children[1];
    label.boundVariables = { lineHeight: '{a.b}', fontStyle: '{a.b}', characters: '{a.b}', visible: '{a.b}' };
    root.boundVariables.fontSize = '{a.b}';
    const all = collectBindings(src);
    expect(find(all, '/children/1/boundVariables/lineHeight').original).toEqual({ found: true, value: 24 });
    expect(find(all, '/children/1/boundVariables/fontStyle')).toMatchObject({ allowed: null, original: { found: false } });
    expect(find(all, '/children/1/boundVariables/characters')).toMatchObject({
      allowed: null,
      original: { found: true, value: 'Hello' },
    });
    expect(find(all, '/children/1/boundVariables/visible').original).toEqual({ found: false });
    expect(find(all, '/boundVariables/fontSize').original).toEqual({ found: false });
  });

  test('override entry without the field falls back to node style', () => {
    const src = load();
    const label = (src.screens[0]!.root.children![1] as any);
    delete label.styleOverrideTable['1'].fontSize;
    const b = find(collectBindings(src), '/children/1/styleOverrideTable/1/boundVariables/fontSize');
    expect(b.original).toEqual({ found: true, value: 16 });
  });

  test('componentProperties binding has allowed null and reads the property value', () => {
    const src = load();
    const root = src.screens[0]!.root as any;
    root.children.push({
      id: '10:9',
      name: 'Inst',
      type: 'INSTANCE',
      componentId: '20:1',
      absoluteBoundingBox: { x: 0, y: 0, width: 1, height: 1 },
      componentProperties: { 'Label#1:0': { type: 'TEXT', value: 'Hi', boundVariables: { value: '{a.b}' } } },
    });
    const b = find(collectBindings(src), '/children/2/componentProperties/Label#1:0/boundVariables/value');
    expect(b.allowed).toBeNull();
    expect(b.original).toEqual({ found: true, value: 'Hi' });
  });
});
