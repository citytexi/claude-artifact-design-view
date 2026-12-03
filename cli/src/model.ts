import type { AssetFile, DesignSource } from './load.js';

// Types of design data that passed schema validation. They are written by hand from
// schema/*.schema.json and cover the fields that validation rules read; the schema stays the
// contract. Add a field here when a rule or the build needs it.

export type NodeType =
  | 'FRAME'
  | 'GROUP'
  | 'RECTANGLE'
  | 'ELLIPSE'
  | 'LINE'
  | 'VECTOR'
  | 'STAR'
  | 'REGULAR_POLYGON'
  | 'BOOLEAN_OPERATION'
  | 'TEXT'
  | 'COMPONENT'
  | 'COMPONENT_SET'
  | 'INSTANCE';

/** Token bindings: field name to a DTCG curly brace reference such as {color.primary}. */
export type BoundVariables = Record<string, string>;

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Paint {
  type: 'SOLID' | 'GRADIENT_LINEAR' | 'GRADIENT_RADIAL' | 'GRADIENT_ANGULAR' | 'GRADIENT_DIAMOND' | 'IMAGE';
  /** Only on IMAGE paints: a path relative to design/assets/. */
  imageRef?: string;
  /** Only on SOLID paints. */
  color?: Rgba;
  /** Only on gradient paints. */
  gradientStops?: Array<{ position: number; color: Rgba; boundVariables?: BoundVariables }>;
  boundVariables?: BoundVariables;
}

export interface Effect {
  type: 'DROP_SHADOW' | 'INNER_SHADOW' | 'LAYER_BLUR' | 'BACKGROUND_BLUR';
  color?: Rgba;
  offset?: { x: number; y: number };
  radius: number;
  spread?: number;
  boundVariables?: BoundVariables;
}

export type Action =
  | { type: 'BACK' | 'CLOSE' }
  | { type: 'URL'; url: string }
  | {
      type: 'NODE';
      destinationId: string;
      navigation: 'NAVIGATE' | 'OVERLAY' | 'SWAP' | 'SCROLL_TO' | 'CHANGE_TO';
    };

export interface Interaction {
  trigger: { type: string };
  actions: Action[];
}

export type ComponentPropertyType = 'BOOLEAN' | 'TEXT' | 'INSTANCE_SWAP' | 'VARIANT';

export interface ComponentPropertyDefinition {
  type: ComponentPropertyType;
  defaultValue: boolean | string;
  variantOptions?: string[];
}

export interface ComponentProperty {
  type: ComponentPropertyType;
  value: boolean | string;
  boundVariables?: BoundVariables;
}

export interface TypeStyle {
  fontFamily: string;
  fontStyle?: string;
  fontWeight: number;
  fontSize: number;
  letterSpacing: number;
  lineHeightPx: number;
  paragraphSpacing?: number;
  paragraphIndent?: number;
  boundVariables?: BoundVariables;
}

export type TypeStyleOverride = Partial<TypeStyle> & { fills?: Paint[] };

interface BaseNode {
  id: string;
  name: string;
  interactions?: Interaction[];
  absoluteBoundingBox: { x: number; y: number; width: number; height: number };
  opacity?: number;
  effects?: Effect[];
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
  itemSpacing?: number;
  counterAxisSpacing?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  cornerRadius?: number;
  /** Top-left, top-right, bottom-right, bottom-left. */
  rectangleCornerRadii?: [number, number, number, number];
  strokeWeight?: number;
  individualStrokeWeights?: { top: number; right: number; bottom: number; left: number };
  boundVariables?: BoundVariables;
}

interface GeometryFields {
  fills?: Paint[];
  strokes?: Paint[];
}

export interface FrameNode extends BaseNode, GeometryFields {
  type: 'FRAME';
  children?: SceneNode[];
}

export interface GroupNode extends BaseNode {
  type: 'GROUP';
  children: SceneNode[];
}

export interface ShapeNode extends BaseNode, GeometryFields {
  type: 'RECTANGLE' | 'ELLIPSE' | 'LINE' | 'VECTOR' | 'STAR' | 'REGULAR_POLYGON';
}

export interface BooleanOperationNode extends BaseNode, GeometryFields {
  type: 'BOOLEAN_OPERATION';
  children?: SceneNode[];
}

export interface TextNode extends BaseNode, GeometryFields {
  type: 'TEXT';
  characters: string;
  style: TypeStyle;
  characterStyleOverrides?: number[];
  styleOverrideTable?: Record<string, TypeStyleOverride>;
}

export interface ComponentNode extends BaseNode, GeometryFields {
  type: 'COMPONENT';
  children?: SceneNode[];
  componentPropertyDefinitions?: Record<string, ComponentPropertyDefinition>;
}

export interface ComponentSetNode extends BaseNode, GeometryFields {
  type: 'COMPONENT_SET';
  children: ComponentNode[];
  componentPropertyDefinitions: Record<string, ComponentPropertyDefinition>;
}

export interface InstanceNode extends BaseNode, GeometryFields {
  type: 'INSTANCE';
  children?: SceneNode[];
  componentId: string;
  componentProperties?: Record<string, ComponentProperty>;
  overrides?: Array<{ id: string; overriddenFields: string[] }>;
}

/** Nodes allowed inside a screen or under a COMPONENT. */
export type SceneNode =
  | FrameNode
  | GroupNode
  | ShapeNode
  | BooleanOperationNode
  | TextNode
  | ComponentNode
  | InstanceNode;

export type AnyNode = SceneNode | ComponentSetNode;

export interface Page {
  id: string;
  name: string;
  screens: string[];
  flowStartingPoints?: Array<{ nodeId: string; name: string; description?: string }>;
}

export interface DocumentData {
  schemaVersion: number;
  name: string;
  pages: Page[];
}

export interface ScreenFile {
  /** Path relative to the design directory, such as screens/home.json. */
  file: string;
  /** Screen file id: the file name without .json, as listed in pages[].screens[]. */
  id: string;
  root: FrameNode;
}

export interface ComponentFile {
  file: string;
  root: ComponentNode | ComponentSetNode;
}

export type TokenType =
  | 'color'
  | 'dimension'
  | 'fontFamily'
  | 'fontWeight'
  | 'duration'
  | 'cubicBezier'
  | 'number'
  | 'strokeStyle'
  | 'border'
  | 'transition'
  | 'shadow'
  | 'gradient'
  | 'typography';

/** A DTCG group: reserved $-fields plus child groups and tokens keyed by name. */
export interface DtcgGroup {
  $type?: TokenType;
  $extends?: string;
  $root?: unknown;
  [name: string]: unknown;
}

export interface DtcgToken {
  $value?: unknown;
  $type?: TokenType;
  $ref?: string;
}

export interface ResolverRef {
  $ref: string;
}

export interface ResolverData {
  sets?: Record<string, { sources: unknown[] }>;
  modifiers?: Record<string, { contexts: Record<string, unknown[]>; default?: string }>;
  resolutionOrder: unknown[];
}

export interface ValidSource {
  dir: string;
  document: DocumentData;
  screens: ScreenFile[];
  components: ComponentFile[];
  tokens: Array<{ file: string; data: DtcgGroup }>;
  resolver: { file: string; data: ResolverData } | null;
  assets: AssetFile[];
}

/**
 * Views a source whose files all passed loading and schema validation as typed data.
 * Call it only after validation found no errors: it checks nothing itself.
 */
export function asValidSource(src: DesignSource): ValidSource {
  const out: ValidSource = {
    dir: src.dir,
    document: undefined as unknown as DocumentData,
    screens: [],
    components: [],
    tokens: [],
    resolver: null,
    assets: src.assets,
  };
  for (const f of src.files) {
    switch (f.kind) {
      case 'document':
        out.document = f.data as DocumentData;
        break;
      case 'screen':
        out.screens.push({
          file: f.file,
          id: f.file.slice('screens/'.length, -'.json'.length),
          root: f.data as FrameNode,
        });
        break;
      case 'component':
        out.components.push({ file: f.file, root: f.data as ComponentNode | ComponentSetNode });
        break;
      case 'tokens':
        out.tokens.push({ file: f.file, data: f.data as DtcgGroup });
        break;
      case 'resolver':
        out.resolver = { file: f.file, data: f.data as ResolverData };
        break;
    }
  }
  if (out.document === undefined) throw new Error('asValidSource: document.json is missing');
  return out;
}

export function escapePointer(segment: string | number): string {
  return String(segment).replace(/~/g, '~0').replace(/\//g, '~1');
}

export function pointer(base: string, ...segments: Array<string | number>): string {
  return base + segments.map((s) => `/${escapePointer(s)}`).join('');
}

export interface NodeEntry {
  node: AnyNode;
  file: string;
  /** JSON Pointer of the node inside its file. */
  pointer: string;
  /** The file's root node. */
  root: AnyNode;
  parent: NodeEntry | null;
}

/** Every node of every component and screen file, files in name order, each tree in pre-order. */
export function walkNodes(src: ValidSource): NodeEntry[] {
  const out: NodeEntry[] = [];
  const visit = (node: AnyNode, file: string, ptr: string, root: AnyNode, parent: NodeEntry | null) => {
    const entry: NodeEntry = { node, file, pointer: ptr, root, parent };
    out.push(entry);
    const children = 'children' in node ? (node.children ?? []) : [];
    children.forEach((c, i) => visit(c, file, pointer(ptr, 'children', i), root, entry));
  };
  const files = [
    ...src.components.map((c) => ({ file: c.file, root: c.root as AnyNode })),
    ...src.screens.map((s) => ({ file: s.file, root: s.root as AnyNode })),
  ].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  for (const f of files) visit(f.root, f.file, '', f.root, null);
  return out;
}
