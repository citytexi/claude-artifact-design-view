import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { canonicalJson } from './canonical.js';
import type { Diagnostic } from './diagnostics.js';
import type { DesignSource } from './load.js';
import { validateDesign } from './validate.js';

export interface Payload {
  dataVersion: string;
  document: unknown;
  screens: Record<string, unknown>;
  components: Record<string, unknown>;
  tokens: Record<string, unknown>;
  resolver: unknown | null;
  assets: string[];
}

export interface Limits {
  htmlBytes: number;
  assetBytes: number;
  fileCount: number;
  totalBytes: number;
}

const MiB = 1024 * 1024;

/** Multi-file artifact publish limits (ADR-0007). */
export const DEFAULT_LIMITS: Limits = {
  htmlBytes: 16 * MiB,
  assetBytes: 32 * MiB,
  fileCount: 256,
  totalBytes: 64 * MiB,
};

const PLACEHOLDER = '<!--DESIGN_DATA-->';

/** Marker file in the output directory: its presence means index.html and assets/ belong to design-view. */
export const BUILD_MARKER = '.design-view-build';
const MARKER_TEXT = 'created by design-view build; safe to delete with index.html and assets/\n';
const DEFAULT_TEMPLATE = new URL('../templates/viewer.html', import.meta.url);

/** Execution error (not a design problem): the CLI exits with code 2. */
export class BuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BuildError';
  }
}

function baseName(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1);
}

function fileId(file: string): string {
  return baseName(file).slice(0, -'.json'.length);
}

export function buildPayload(src: DesignSource): Payload {
  const body: Omit<Payload, 'dataVersion'> = {
    document: null,
    screens: {},
    components: {},
    tokens: {},
    resolver: null,
    assets: src.assets.map((a) => a.path),
  };
  for (const f of src.files) {
    if (f.kind === 'document') body.document = f.data;
    else if (f.kind === 'screen') body.screens[fileId(f.file)] = f.data;
    else if (f.kind === 'component') body.components[fileId(f.file)] = f.data;
    else if (f.kind === 'tokens') body.tokens[baseName(f.file)] = f.data;
    else if (f.kind === 'resolver') body.resolver = f.data;
  }

  const hash = createHash('sha256');
  hash.update(canonicalJson(body), 'utf8');
  for (const a of src.assets) {
    hash.update(a.path, 'utf8');
    hash.update(Buffer.from([0]));
    hash.update(readFileSync(a.absPath));
  }
  return { dataVersion: hash.digest('hex').slice(0, 12), ...body };
}

export function renderHtml(template: string, payload: Payload): string {
  const parts = template.split(PLACEHOLDER);
  if (parts.length !== 2) {
    throw new BuildError(`template must contain ${PLACEHOLDER} exactly once (found ${parts.length - 1})`);
  }
  const json = canonicalJson(payload).replace(/</g, '\\u003c');
  return `${parts[0]}<script type="application/json" id="design-data">${json}</script>${parts[1]}`;
}

function formatLimit(bytes: number): string {
  return bytes > 0 && bytes % MiB === 0 ? `${bytes / MiB} MiB` : `${bytes} B`;
}

// Limits count only what build writes (index.html + assets/). Other files the user keeps in
// the output directory are not counted, and neither is the ownership marker.
function checkLimits(htmlBytes: number, src: DesignSource, limits: Limits): Diagnostic[] {
  const found: Diagnostic[] = [];
  const limit = (file: string, message: string) => found.push({ file, pointer: '', rule: 'limit', message });

  if (htmlBytes > limits.htmlBytes) {
    limit('index.html', `exceeds ${formatLimit(limits.htmlBytes)} publish limit (${htmlBytes} bytes)`);
  }
  let total = htmlBytes;
  for (const a of src.assets) {
    total += a.size;
    if (a.size > limits.assetBytes) {
      limit(`assets/${a.path}`, `exceeds ${formatLimit(limits.assetBytes)} publish limit (${a.size} bytes)`);
    }
  }
  const fileCount = 1 + src.assets.length;
  if (fileCount > limits.fileCount) {
    limit('dist', `dist has ${fileCount} files, publish limit is ${limits.fileCount}`);
  }
  if (total > limits.totalBytes) {
    limit('dist', `dist total ${total} bytes exceeds ${formatLimit(limits.totalBytes)} publish limit`);
  }
  return found;
}

function isSameOrInside(child: string, parent: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/** Real path of `p`; a missing tail is resolved against its nearest existing ancestor. */
function realPath(p: string): string {
  const tail: string[] = [];
  let cur = resolve(p);
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    tail.unshift(basename(cur));
    cur = parent;
  }
  return join(realpathSync.native(cur), ...tail);
}

/** True when `p` exists as any entry, including a dangling symlink. */
function present(p: string): boolean {
  return lstatSync(p, { throwIfNoEntry: false }) !== undefined;
}

/** Refuses to replace an index.html or assets/ that a previous design-view build did not create. */
function guardOwnership(outDir: string, targets: string[]): void {
  const markerPath = join(outDir, BUILD_MARKER);
  const marker = lstatSync(markerPath, { throwIfNoEntry: false });
  if (marker !== undefined) {
    if (!marker.isFile()) {
      throw new BuildError(`refusing to use ${markerPath}: not a regular file (remove it or choose another --out)`);
    }
    return;
  }
  const foreign = targets.find(present);
  if (foreign !== undefined) {
    throw new BuildError(`refusing to overwrite ${foreign} not created by design-view (remove it or choose another --out)`);
  }
}

/** Refuses output locations whose write or removal would touch the design source. */
function guardOutDir(designDir: string, outDir: string, outArg: string): void {
  const design = realPath(designDir);
  const out = realPath(outDir);
  if (isSameOrInside(out, design)) {
    throw new BuildError(`output directory must not be the design directory or inside it: ${outArg}`);
  }
  for (const name of ['index.html', 'assets']) {
    if (isSameOrInside(design, realPath(join(outDir, name)))) {
      throw new BuildError(`design directory must not be inside the output ${name}: ${outArg}`);
    }
  }
}

export function buildDesign(
  dir: string,
  opts: { outDir: string; limits?: Limits; templatePath?: string },
): { diagnostics: Diagnostic[]; payload?: Payload } {
  const designDir = resolve(dir);
  const outDir = resolve(opts.outDir);
  guardOutDir(designDir, outDir, opts.outDir);

  const { source, diagnostics } = validateDesign(designDir);
  if (diagnostics.length > 0) return { diagnostics };

  let template: string;
  try {
    template = readFileSync(opts.templatePath ?? DEFAULT_TEMPLATE, 'utf8');
  } catch (e) {
    throw new BuildError(`cannot read template: ${e instanceof Error ? e.message : String(e)}`);
  }
  const payload = buildPayload(source);
  const html = renderHtml(template, payload);

  const limitDiagnostics = checkLimits(Buffer.byteLength(html), source, opts.limits ?? DEFAULT_LIMITS);
  if (limitDiagnostics.length > 0) return { diagnostics: limitDiagnostics };

  const htmlPath = join(outDir, 'index.html');
  const assetsDir = join(outDir, 'assets');
  guardOwnership(outDir, [htmlPath, assetsDir]);
  mkdirSync(outDir, { recursive: true });
  rmSync(htmlPath, { force: true });
  rmSync(assetsDir, { recursive: true, force: true });
  writeFileSync(htmlPath, html);
  for (const a of source.assets) {
    const dest = join(assetsDir, a.path);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(a.absPath, dest);
  }
  // Remove first and create exclusively so a link planted since the guard is never followed.
  const markerPath = join(outDir, BUILD_MARKER);
  rmSync(markerPath, { force: true });
  writeFileSync(markerPath, MARKER_TEXT, { flag: 'wx' });
  return { diagnostics: [], payload };
}
