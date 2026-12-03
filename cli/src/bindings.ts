import { pointer, walkNodes } from './model.js';
import type { Paint, TokenType, TypeStyle, ValidSource } from './model.js';

export interface Binding {
  file: string;
  /** JSON Pointer to the binding: `…/boundVariables/<key>`. */
  pointer: string;
  key: string;
  /** The DTCG reference string, such as {color.primary}. */
  ref: string;
  /** Token types the site accepts; null when DTCG has no matching type. */
  allowed: TokenType[] | null;
  /** The value the design data carries at the bound field. Never filled with a default. */
  original: { found: true; value: unknown } | { found: false };
}

type Obj = Record<string, unknown>;

const NOT_FOUND = { found: false } as const;

const DIMENSION_KEYS = new Set([
  'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight',
  'itemSpacing', 'counterAxisSpacing',
  'paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom',
  'cornerRadius', 'topLeftRadius', 'topRightRadius', 'bottomRightRadius', 'bottomLeftRadius',
  'strokeWeight', 'strokeTopWeight', 'strokeRightWeight', 'strokeBottomWeight', 'strokeLeftWeight',
  'fontSize', 'letterSpacing', 'paragraphSpacing', 'paragraphIndent',
  'radius', 'spread', 'offsetX', 'offsetY',
]);

function allowedFor(key: string): TokenType[] | null {
  if (key === 'color') return ['color'];
  if (DIMENSION_KEYS.has(key)) return ['dimension', 'number'];
  switch (key) {
    case 'lineHeight':
      return ['dimension'];
    case 'opacity':
      return ['number'];
    case 'fontFamily':
      return ['fontFamily'];
    case 'fontWeight':
      return ['fontWeight', 'number'];
    default:
      return null;
  }
}

function found(obj: Obj | undefined, field: string): Binding['original'] {
  return obj !== undefined && obj[field] !== undefined ? { found: true, value: obj[field] } : NOT_FOUND;
}

const CORNER_INDEX: Record<string, number> = {
  topLeftRadius: 0,
  topRightRadius: 1,
  bottomRightRadius: 2,
  bottomLeftRadius: 3,
};

const STROKE_SIDE: Record<string, string> = {
  strokeTopWeight: 'top',
  strokeRightWeight: 'right',
  strokeBottomWeight: 'bottom',
  strokeLeftWeight: 'left',
};

function textField(style: Obj | undefined, key: string): Binding['original'] {
  return found(style, key === 'lineHeight' ? 'lineHeightPx' : key);
}

function nodeOriginal(node: Obj, key: string): Binding['original'] {
  if (key === 'width' || key === 'height') return found(node.absoluteBoundingBox as Obj | undefined, key);
  if (key in CORNER_INDEX) {
    const radii = node.rectangleCornerRadii as unknown[] | undefined;
    const v = radii?.[CORNER_INDEX[key]!];
    return v !== undefined ? { found: true, value: v } : NOT_FOUND;
  }
  if (key in STROKE_SIDE) return found(node.individualStrokeWeights as Obj | undefined, STROKE_SIDE[key]!);
  if (TEXT_KEYS.has(key)) return node.type === 'TEXT' ? textField(node.style as Obj, key) : NOT_FOUND;
  return found(node, key);
}

const TEXT_KEYS = new Set([
  'fontFamily', 'fontStyle', 'fontWeight', 'fontSize',
  'letterSpacing', 'lineHeight', 'paragraphSpacing', 'paragraphIndent',
]);

function effectOriginal(effect: Obj, key: string): Binding['original'] {
  if (key === 'offsetX') return found(effect.offset as Obj | undefined, 'x');
  if (key === 'offsetY') return found(effect.offset as Obj | undefined, 'y');
  return found(effect, key);
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Every token binding of every screen and component node, in walkNodes order, then pointer order. */
export function collectBindings(src: ValidSource): Binding[] {
  const out: Binding[] = [];
  for (const entry of walkNodes(src)) {
    const local: Binding[] = [];
    const node = entry.node as unknown as Obj;
    const add = (
      site: string,
      bound: Record<string, string> | undefined,
      original: (key: string) => Binding['original'],
    ) => {
      if (bound === undefined) return;
      for (const [key, ref] of Object.entries(bound)) {
        local.push({
          file: entry.file,
          pointer: pointer(site, 'boundVariables', key),
          key,
          ref,
          allowed: allowedFor(key),
          original: original(key),
        });
      }
    };
    const addPaints = (site: string, paints: Paint[] | undefined) => {
      paints?.forEach((paint, i) => {
        const p = pointer(site, i);
        add(p, paint.boundVariables, (k) => found(paint as unknown as Obj, k));
        paint.gradientStops?.forEach((stop, j) =>
          add(pointer(p, 'gradientStops', j), stop.boundVariables, (k) => found(stop as unknown as Obj, k)),
        );
      });
    };

    const base = entry.pointer;
    const nodeStyle = node.style as (TypeStyle & Obj) | undefined;
    add(base, node.boundVariables as Record<string, string> | undefined, (k) => nodeOriginal(node, k));
    if (nodeStyle !== undefined) {
      add(pointer(base, 'style'), nodeStyle.boundVariables, (k) => textField(nodeStyle, k));
    }
    const overrides = node.styleOverrideTable as Record<string, Obj> | undefined;
    for (const [n, entryObj] of Object.entries(overrides ?? {})) {
      const site = pointer(base, 'styleOverrideTable', n);
      add(site, entryObj.boundVariables as Record<string, string> | undefined, (k) => {
        const own = textField(entryObj, k);
        return own.found ? own : textField(nodeStyle, k);
      });
      addPaints(pointer(site, 'fills'), entryObj.fills as Paint[] | undefined);
    }
    addPaints(pointer(base, 'fills'), node.fills as Paint[] | undefined);
    addPaints(pointer(base, 'strokes'), node.strokes as Paint[] | undefined);
    (node.effects as Obj[] | undefined)?.forEach((effect, i) =>
      add(pointer(base, 'effects', i), effect.boundVariables as Record<string, string> | undefined, (k) =>
        effectOriginal(effect, k),
      ),
    );
    const props = node.componentProperties as Record<string, Obj> | undefined;
    for (const [name, prop] of Object.entries(props ?? {})) {
      add(pointer(base, 'componentProperties', name), prop.boundVariables as Record<string, string> | undefined, (k) =>
        found(prop, k),
      );
    }

    local.sort((a, b) => cmp(a.pointer, b.pointer));
    out.push(...local);
  }
  return out;
}
