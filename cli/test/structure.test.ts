import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { Diagnostic } from '../src/diagnostics.js';
import {
  componentPropertiesRule,
  componentRefRule,
  destinationRule,
  flowStartRule,
  imageRefRule,
  nodeIdRule,
  overrideIdRule,
  screenFilesRule,
  structureRules,
  textStyleRule,
} from '../src/structure.js';
import { validateDesign, type ValidationRule } from '../src/validate.js';
import { copyFixture, fixturePath } from './helpers.js';

type Json = any;

/** Copies the references fixture, lets `edit` change one JSON file, and returns the copy. */
function variant(tmpName: string, file: string, edit: (data: Json) => void): string {
  const dir = copyFixture('references', `structure-${tmpName}`);
  const p = join(dir, file);
  const data = JSON.parse(readFileSync(p, 'utf8'));
  edit(data);
  writeFileSync(p, JSON.stringify(data));
  return dir;
}

function run(dir: string, rule: ValidationRule): Diagnostic[] {
  return validateDesign(dir, { rules: [rule] }).diagnostics;
}

function brief(d: Diagnostic[]): Array<Pick<Diagnostic, 'file' | 'pointer' | 'rule'>> {
  return d.map(({ file, pointer, rule }) => ({ file, pointer, rule }));
}

test('references fixture passes every structure rule', () => {
  expect(validateDesign(fixturePath('references'), { rules: structureRules }).diagnostics).toEqual([]);
});

test('valid fixture passes every structure rule', () => {
  expect(validateDesign(fixturePath('valid'), { rules: structureRules }).diagnostics).toEqual([]);
});

test('structure rules are registered as default rules', async () => {
  const { rules } = await import('../src/validate.js');
  for (const r of structureRules) expect(rules).toContain(r);
});

describe('1. pages[].screens[] and screens/ match', () => {
  test('listed screen without a file', () => {
    const dir = variant('screens-missing', 'document.json', (d) => d.pages[1].screens.push('gone'));
    expect(run(dir, screenFilesRule)).toEqual([
      {
        file: 'document.json',
        pointer: '/pages/1/screens/1',
        message: 'screen file not found: screens/gone.json',
        rule: 'screen-files',
      },
    ]);
  });

  test('screen file not listed in any page', () => {
    const dir = variant('screens-unlisted', 'document.json', (d) => d.pages.pop());
    expect(run(dir, screenFilesRule)).toEqual([
      { file: 'screens/about.json', pointer: '', message: 'screen is not listed in any page', rule: 'screen-files' },
    ]);
  });

  test('screen listed in two pages', () => {
    const dir = variant('screens-twice', 'document.json', (d) => d.pages[1].screens.push('home'));
    expect(run(dir, screenFilesRule)).toEqual([
      {
        file: 'document.json',
        pointer: '/pages/1/screens/1',
        message: 'screen home is already listed at /pages/0/screens/0',
        rule: 'screen-files',
      },
    ]);
  });
});

describe('2. node ids are unique', () => {
  test('duplicate across files', () => {
    const dir = variant('id-dup-files', 'screens/about.json', (d) => {
      d.id = '20:3';
    });
    expect(run(dir, nodeIdRule)).toEqual([
      {
        file: 'screens/about.json',
        pointer: '/id',
        message: 'duplicate node id 20:3 (first at components/button.json:/children/0/children/0)',
        rule: 'node-id',
      },
    ]);
  });

  test('duplicate inside one file', () => {
    const dir = variant('id-dup-file', 'screens/home.json', (d) => {
      d.children[2].id = '10:3';
    });
    expect(brief(run(dir, nodeIdRule))).toEqual([
      { file: 'screens/home.json', pointer: '/children/2/id', rule: 'node-id' },
    ]);
  });
});

describe('3. flowStartingPoints[].nodeId is a root FRAME on the page', () => {
  test('root FRAME of a screen on another page', () => {
    const dir = variant('flow-other-page', 'document.json', (d) => {
      d.pages[0].flowStartingPoints[0].nodeId = '12:1';
    });
    expect(run(dir, flowStartRule)).toEqual([
      {
        file: 'document.json',
        pointer: '/pages/0/flowStartingPoints/0/nodeId',
        message: 'flow starting point 12:1 is not the root FRAME of a screen on this page',
        rule: 'flow-start',
      },
    ]);
  });

  test('a node that is not a root', () => {
    const dir = variant('flow-child', 'document.json', (d) => {
      d.pages[0].flowStartingPoints.push({ nodeId: '10:2', name: 'Child' });
    });
    expect(brief(run(dir, flowStartRule))).toEqual([
      { file: 'document.json', pointer: '/pages/0/flowStartingPoints/1/nodeId', rule: 'flow-start' },
    ]);
  });
});

describe('4. NODE action destinationId', () => {
  test('destination does not exist', () => {
    const dir = variant('dest-missing', 'screens/detail.json', (d) => {
      d.children[0].interactions[1].actions[0].destinationId = '99:9';
    });
    expect(run(dir, destinationRule)).toEqual([
      {
        file: 'screens/detail.json',
        pointer: '/children/0/interactions/1/actions/0/destinationId',
        message: 'destination node not found: 99:9',
        rule: 'destination',
      },
    ]);
  });

  test.each(['NAVIGATE', 'OVERLAY', 'SWAP'])('%s to a node that is not a screen root FRAME', (navigation) => {
    const dir = variant(`dest-${navigation}`, 'screens/about.json', (d) => {
      d.interactions[0].actions[0].destinationId = '10:2';
      d.interactions[0].actions[0].navigation = navigation;
    });
    expect(run(dir, destinationRule)).toEqual([
      {
        file: 'screens/about.json',
        pointer: '/interactions/0/actions/0/destinationId',
        message: `${navigation} destination must be the root FRAME of a screen: 10:2`,
        rule: 'destination',
      },
    ]);
  });

  test('SCROLL_TO and CHANGE_TO may target any node', () => {
    const dir = variant('dest-scroll', 'screens/detail.json', (d) => {
      d.children[0].interactions[1].actions[0].destinationId = '20:3';
    });
    expect(run(dir, destinationRule)).toEqual([]);
  });
});

describe('5. INSTANCE.componentId', () => {
  test('component does not exist', () => {
    const dir = variant('comp-missing', 'screens/home.json', (d) => {
      d.children[0].componentId = '99:9';
    });
    expect(run(dir, componentRefRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/0/componentId',
        message: 'component not found: 99:9',
        rule: 'component-ref',
      },
    ]);
  });

  test('points at a COMPONENT_SET', () => {
    const dir = variant('comp-set', 'screens/home.json', (d) => {
      d.children[0].componentId = '20:1';
    });
    expect(run(dir, componentRefRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/0/componentId',
        message: 'componentId must name a COMPONENT, not COMPONENT_SET: 20:1',
        rule: 'component-ref',
      },
    ]);
  });

  test('points at a node inside a component', () => {
    const dir = variant('comp-inner', 'screens/home.json', (d) => {
      d.children[0].componentId = '20:3';
    });
    expect(brief(run(dir, componentRefRule))).toEqual([
      { file: 'screens/home.json', pointer: '/children/0/componentId', rule: 'component-ref' },
    ]);
  });
});

describe('6. componentProperties match componentPropertyDefinitions', () => {
  test('unknown property', () => {
    const dir = variant('props-unknown', 'screens/home.json', (d) => {
      d.children[0].componentProperties.Color = { type: 'TEXT', value: 'red' };
    });
    expect(run(dir, componentPropertiesRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/0/componentProperties/Color',
        message: 'property not defined by component 20:1: Color',
        rule: 'component-props',
      },
    ]);
  });

  test('type differs from the definition', () => {
    const dir = variant('props-type', 'screens/home.json', (d) => {
      d.children[0].componentProperties['Label#1:0'] = { type: 'BOOLEAN', value: true };
    });
    expect(run(dir, componentPropertiesRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/0/componentProperties/Label#1:0/type',
        message: 'property type BOOLEAN does not match definition type TEXT',
        rule: 'component-props',
      },
    ]);
  });

  test('VARIANT value outside variantOptions', () => {
    const dir = variant('props-variant', 'screens/home.json', (d) => {
      d.children[0].componentProperties.Size.value = 'Huge';
    });
    expect(run(dir, componentPropertiesRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/0/componentProperties/Size/value',
        message: 'variant value Huge is not one of Small, Large',
        rule: 'component-props',
      },
    ]);
  });

  test('definitions of a standalone COMPONENT apply; keys with / and ~ are escaped', () => {
    const dir = variant('props-standalone', 'screens/home.json', (d) => {
      d.children[0].componentId = '21:1';
      d.children[0].componentProperties = {
        'Show dot#2:0': { type: 'BOOLEAN', value: false },
        'a/b~c': { type: 'TEXT', value: 'x' },
      };
    });
    expect(run(dir, componentPropertiesRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/0/componentProperties/a~1b~0c',
        message: 'property not defined by component 21:1: a/b~c',
        rule: 'component-props',
      },
    ]);
  });

  test('omitted properties are allowed', () => {
    const dir = variant('props-omitted', 'screens/home.json', (d) => {
      delete d.children[0].componentProperties;
    });
    expect(run(dir, componentPropertiesRule)).toEqual([]);
  });

  test('missing component is left to component-ref', () => {
    const dir = variant('props-no-comp', 'screens/home.json', (d) => {
      d.children[0].componentId = '99:9';
    });
    expect(run(dir, componentPropertiesRule)).toEqual([]);
  });
});

describe('7. overrides[].id is in the instance subtree', () => {
  test('node outside the instance', () => {
    const dir = variant('override-outside', 'screens/home.json', (d) => {
      d.children[0].overrides[1].id = '10:3';
    });
    expect(run(dir, overrideIdRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/0/overrides/1/id',
        message: 'override target 10:3 is not in this instance subtree',
        rule: 'override-id',
      },
    ]);
  });

  test('node that does not exist', () => {
    const dir = variant('override-missing', 'screens/home.json', (d) => {
      d.children[0].overrides[0].id = '99:9';
    });
    expect(brief(run(dir, overrideIdRule))).toEqual([
      { file: 'screens/home.json', pointer: '/children/0/overrides/0/id', rule: 'override-id' },
    ]);
  });
});

describe('11. characterStyleOverrides and styleOverrideTable', () => {
  test('longer than characters in UTF-16 code units', () => {
    const dir = variant('text-long', 'screens/home.json', (d) => {
      d.children[1].characterStyleOverrides.push(0);
    });
    expect(run(dir, textStyleRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/1/characterStyleOverrides',
        message: 'characterStyleOverrides has 6 entries but characters has 5 UTF-16 code units',
        rule: 'text-style',
      },
    ]);
  });

  test('style number without a styleOverrideTable entry', () => {
    const dir = variant('text-key', 'screens/home.json', (d) => {
      d.children[1].characterStyleOverrides[4] = 2;
    });
    expect(run(dir, textStyleRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/1/characterStyleOverrides/4',
        message: 'style 2 is not in styleOverrideTable',
        rule: 'text-style',
      },
    ]);
  });

  test('style number with no styleOverrideTable at all', () => {
    const dir = variant('text-no-table', 'screens/home.json', (d) => {
      delete d.children[1].styleOverrideTable;
    });
    expect(brief(run(dir, textStyleRule))).toEqual([
      { file: 'screens/home.json', pointer: '/children/1/characterStyleOverrides/3', rule: 'text-style' },
      { file: 'screens/home.json', pointer: '/children/1/characterStyleOverrides/4', rule: 'text-style' },
    ]);
  });
});

describe('12. imageRef files exist in design/assets/', () => {
  test('node fill', () => {
    const dir = variant('image-fill', 'screens/home.json', (d) => {
      d.children[2].fills[0].imageRef = 'img/missing.png';
    });
    expect(run(dir, imageRefRule)).toEqual([
      {
        file: 'screens/home.json',
        pointer: '/children/2/fills/0/imageRef',
        message: 'image not found in assets/: img/missing.png',
        rule: 'image-ref',
      },
    ]);
  });

  test('stroke and styleOverrideTable fill', () => {
    const dir = variant('image-stroke', 'screens/home.json', (d) => {
      d.children[2].strokes.push({ type: 'IMAGE', scaleMode: 'FIT', imageRef: 'a.png' });
      d.children[1].styleOverrideTable['1'].fills[0].imageRef = 'b.png';
    });
    expect(brief(run(dir, imageRefRule))).toEqual([
      { file: 'screens/home.json', pointer: '/children/1/styleOverrideTable/1/fills/0/imageRef', rule: 'image-ref' },
      { file: 'screens/home.json', pointer: '/children/2/strokes/1/imageRef', rule: 'image-ref' },
    ]);
  });

  test('asset path match is exact, including case', () => {
    const dir = variant('image-case', 'screens/home.json', (d) => {
      d.children[2].fills[0].imageRef = 'img/DOT.png';
    });
    expect(brief(run(dir, imageRefRule))).toEqual([
      { file: 'screens/home.json', pointer: '/children/2/fills/0/imageRef', rule: 'image-ref' },
    ]);
  });

  test('a hidden asset file does not count', () => {
    const dir = variant('image-hidden', 'screens/home.json', (d) => {
      d.children[2].fills[0].imageRef = 'img/.dot.png';
    });
    writeFileSync(join(dir, 'assets/img/.dot.png'), 'x');
    expect(brief(run(dir, imageRefRule))).toEqual([
      { file: 'screens/home.json', pointer: '/children/2/fills/0/imageRef', rule: 'image-ref' },
    ]);
  });
});
