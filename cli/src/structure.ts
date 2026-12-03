import type { Diagnostic } from './diagnostics.js';
import {
  pointer,
  walkNodes,
  type AnyNode,
  type ComponentPropertyDefinition,
  type NodeEntry,
  type Paint,
  type ValidSource,
} from './model.js';

// Rules across files that JSON Schema cannot check (docs/architecture/data-schema.md,
// "스키마 밖에서 validate가 검사할 것", items 1–7, 11, 12). Each rule reports only its own
// problem: a rule that needs a node another rule found missing skips it instead of repeating it.

type Rule = (src: ValidSource) => Diagnostic[];

interface Index {
  nodes: NodeEntry[];
  /** First node with each id. Duplicates are reported by nodeIdRule. */
  byId: Map<string, NodeEntry>;
  /** Root FRAME ids of screen files, by screen file id. */
  screenRootIds: Map<string, string>;
  screenRoots: Set<string>;
}

const indexCache = new WeakMap<ValidSource, Index>();

function indexOf(src: ValidSource): Index {
  let index = indexCache.get(src);
  if (!index) {
    const nodes = walkNodes(src);
    const byId = new Map<string, NodeEntry>();
    for (const e of nodes) if (!byId.has(e.node.id)) byId.set(e.node.id, e);
    const screenRootIds = new Map(src.screens.map((s) => [s.id, s.root.id]));
    index = { nodes, byId, screenRootIds, screenRoots: new Set(screenRootIds.values()) };
    indexCache.set(src, index);
  }
  return index;
}

/** 1. Every pages[].screens[] entry has a file, every screen file is listed, and only once. */
export const screenFilesRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  const files = new Set(src.screens.map((s) => s.id));
  const listedAt = new Map<string, string>();
  src.document.pages.forEach((page, p) =>
    page.screens.forEach((id, s) => {
      const ptr = pointer('', 'pages', p, 'screens', s);
      const first = listedAt.get(id);
      if (first !== undefined) {
        out.push(diag('document.json', ptr, `screen ${id} is already listed at ${first}`, 'screen-files'));
        return;
      }
      listedAt.set(id, ptr);
      if (!files.has(id)) {
        out.push(diag('document.json', ptr, `screen file not found: screens/${id}.json`, 'screen-files'));
      }
    }),
  );
  for (const s of src.screens) {
    if (!listedAt.has(s.id)) out.push(diag(s.file, '', 'screen is not listed in any page', 'screen-files'));
  }
  return out;
};

/** 2. Node ids are unique across all screens and components. */
export const nodeIdRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  const { nodes, byId } = indexOf(src);
  for (const e of nodes) {
    const first = byId.get(e.node.id)!;
    if (first !== e) {
      const where = first.pointer === '' ? first.file : `${first.file}:${first.pointer}`;
      out.push(diag(e.file, pointer(e.pointer, 'id'), `duplicate node id ${e.node.id} (first at ${where})`, 'node-id'));
    }
  }
  return out;
};

/** 3. flowStartingPoints[].nodeId is the root FRAME of a screen on the same page. */
export const flowStartRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  const { screenRootIds } = indexOf(src);
  src.document.pages.forEach((page, p) => {
    const roots = new Set(page.screens.map((s) => screenRootIds.get(s)).filter((id) => id !== undefined));
    (page.flowStartingPoints ?? []).forEach((fsp, f) => {
      if (!roots.has(fsp.nodeId)) {
        out.push(
          diag(
            'document.json',
            pointer('', 'pages', p, 'flowStartingPoints', f, 'nodeId'),
            `flow starting point ${fsp.nodeId} is not the root FRAME of a screen on this page`,
            'flow-start',
          ),
        );
      }
    });
  });
  return out;
};

const SCREEN_NAVIGATION = new Set(['NAVIGATE', 'OVERLAY', 'SWAP']);

/** 4. NODE action destinations exist; NAVIGATE, OVERLAY and SWAP go to a screen root FRAME. */
export const destinationRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  const { nodes, byId, screenRoots } = indexOf(src);
  for (const e of nodes) {
    (e.node.interactions ?? []).forEach((interaction, i) =>
      interaction.actions.forEach((action, a) => {
        if (action.type !== 'NODE') return;
        const ptr = pointer(e.pointer, 'interactions', i, 'actions', a, 'destinationId');
        const id = action.destinationId;
        if (!byId.has(id)) {
          out.push(diag(e.file, ptr, `destination node not found: ${id}`, 'destination'));
        } else if (SCREEN_NAVIGATION.has(action.navigation) && !screenRoots.has(id)) {
          out.push(
            diag(e.file, ptr, `${action.navigation} destination must be the root FRAME of a screen: ${id}`, 'destination'),
          );
        }
      }),
    );
  }
  return out;
};

/** The component file entry that `id` names, if it is a COMPONENT root or a variant of a COMPONENT_SET root. */
function componentEntry(src: ValidSource, id: string): NodeEntry | undefined {
  const e = indexOf(src).byId.get(id);
  if (!e || e.node.type !== 'COMPONENT' || !e.file.startsWith('components/')) return undefined;
  return e.parent === null || e.parent.node.type === 'COMPONENT_SET' ? e : undefined;
}

/** 5. INSTANCE.componentId names a COMPONENT in components/ (a file root or a variant of a set). */
export const componentRefRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  const { nodes, byId } = indexOf(src);
  for (const e of nodes) {
    if (e.node.type !== 'INSTANCE') continue;
    const id = e.node.componentId;
    const ptr = pointer(e.pointer, 'componentId');
    if (componentEntry(src, id)) continue;
    const target = byId.get(id);
    if (target?.node.type === 'COMPONENT_SET') {
      out.push(diag(e.file, ptr, `componentId must name a COMPONENT, not COMPONENT_SET: ${id}`, 'component-ref'));
    } else {
      out.push(diag(e.file, ptr, `component not found: ${id}`, 'component-ref'));
    }
  }
  return out;
};

/** 6. INSTANCE.componentProperties keys and types match the definitions; VARIANT values are options. */
export const componentPropertiesRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  for (const e of indexOf(src).nodes) {
    if (e.node.type !== 'INSTANCE' || !e.node.componentProperties) continue;
    const comp = componentEntry(src, e.node.componentId);
    if (!comp) continue; // reported by componentRefRule
    // A variant's properties are defined on its COMPONENT_SET.
    const owner = comp.parent ?? comp;
    const defs: Record<string, ComponentPropertyDefinition> =
      ('componentPropertyDefinitions' in owner.node ? owner.node.componentPropertyDefinitions : undefined) ?? {};
    for (const [key, prop] of Object.entries(e.node.componentProperties)) {
      const ptr = pointer(e.pointer, 'componentProperties', key);
      const def = Object.hasOwn(defs, key) ? defs[key] : undefined;
      if (!def) {
        out.push(diag(e.file, ptr, `property not defined by component ${owner.node.id}: ${key}`, 'component-props'));
      } else if (def.type !== prop.type) {
        out.push(
          diag(
            e.file,
            pointer(ptr, 'type'),
            `property type ${prop.type} does not match definition type ${def.type}`,
            'component-props',
          ),
        );
      } else if (def.type === 'VARIANT' && !(def.variantOptions ?? []).includes(prop.value as string)) {
        out.push(
          diag(
            e.file,
            pointer(ptr, 'value'),
            `variant value ${String(prop.value)} is not one of ${(def.variantOptions ?? []).join(', ')}`,
            'component-props',
          ),
        );
      }
    }
  }
  return out;
};

function subtreeIds(node: AnyNode, into: Set<string>): Set<string> {
  into.add(node.id);
  for (const c of 'children' in node ? (node.children ?? []) : []) subtreeIds(c, into);
  return into;
}

/** 7. overrides[].id is the instance itself or a node below it. */
export const overrideIdRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  for (const e of indexOf(src).nodes) {
    if (e.node.type !== 'INSTANCE' || !e.node.overrides) continue;
    const ids = subtreeIds(e.node, new Set());
    e.node.overrides.forEach((o, i) => {
      if (!ids.has(o.id)) {
        out.push(
          diag(
            e.file,
            pointer(e.pointer, 'overrides', i, 'id'),
            `override target ${o.id} is not in this instance subtree`,
            'override-id',
          ),
        );
      }
    });
  }
  return out;
};

/** 11. characterStyleOverrides fits characters (UTF-16 code units) and its style numbers exist. */
export const textStyleRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  for (const e of indexOf(src).nodes) {
    if (e.node.type !== 'TEXT' || !e.node.characterStyleOverrides) continue;
    const overrides = e.node.characterStyleOverrides;
    const table = e.node.styleOverrideTable ?? {};
    const length = e.node.characters.length; // JS string length counts UTF-16 code units
    if (overrides.length > length) {
      out.push(
        diag(
          e.file,
          pointer(e.pointer, 'characterStyleOverrides'),
          `characterStyleOverrides has ${overrides.length} entries but characters has ${length} UTF-16 code units`,
          'text-style',
        ),
      );
    }
    overrides.forEach((n, i) => {
      if (n !== 0 && !Object.hasOwn(table, String(n))) {
        out.push(
          diag(
            e.file,
            pointer(e.pointer, 'characterStyleOverrides', i),
            `style ${n} is not in styleOverrideTable`,
            'text-style',
          ),
        );
      }
    });
  }
  return out;
};

/** 12. Every IMAGE paint's imageRef is a file in design/assets/. */
export const imageRefRule: Rule = (src) => {
  const out: Diagnostic[] = [];
  const assets = new Set(src.assets.map((a) => a.path));
  const check = (file: string, ptr: string, paints: Paint[] | undefined) =>
    (paints ?? []).forEach((paint, i) => {
      if (paint.type === 'IMAGE' && paint.imageRef !== undefined && !assets.has(paint.imageRef)) {
        out.push(diag(file, pointer(ptr, i, 'imageRef'), `image not found in assets/: ${paint.imageRef}`, 'image-ref'));
      }
    });
  for (const e of indexOf(src).nodes) {
    const n = e.node;
    if ('fills' in n) check(e.file, pointer(e.pointer, 'fills'), n.fills);
    if ('strokes' in n) check(e.file, pointer(e.pointer, 'strokes'), n.strokes);
    if (n.type === 'TEXT') {
      for (const [key, style] of Object.entries(n.styleOverrideTable ?? {})) {
        check(e.file, pointer(e.pointer, 'styleOverrideTable', key, 'fills'), style.fills);
      }
    }
  }
  return out;
};

function diag(file: string, ptr: string, message: string, rule: string): Diagnostic {
  return { file, pointer: ptr, message, rule };
}

export const structureRules: Rule[] = [
  screenFilesRule,
  nodeIdRule,
  flowStartRule,
  destinationRule,
  componentRefRule,
  componentPropertiesRule,
  overrideIdRule,
  textStyleRule,
  imageRefRule,
];
