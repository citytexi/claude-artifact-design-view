import { lstatSync, readFileSync, readdirSync, statSync, type Dirent } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Diagnostic } from './diagnostics.js';
import type { FileKind } from './schemas.js';

export interface SourceFile {
  kind: FileKind;
  file: string;
  data: unknown;
}

export interface AssetFile {
  path: string;
  absPath: string;
  size: number;
}

export interface DesignSource {
  dir: string;
  files: SourceFile[];
  assets: AssetFile[];
}

export class DesignDirError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DesignDirError';
  }
}

const FILE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*\.json$/;

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function list(absDir: string): Dirent[] {
  return readdirSync(absDir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .sort((a, b) => cmp(a.name, b.name));
}

export function loadDesign(dir: string): { source: DesignSource; diagnostics: Diagnostic[] } {
  const root = resolve(dir);
  let st;
  try {
    // The root argument may be a symlink to the design directory; entries inside are still lstat'ed.
    st = statSync(root);
  } catch {
    throw new DesignDirError(`design directory not found: ${dir}`);
  }
  if (!st.isDirectory()) throw new DesignDirError(`not a directory: ${dir}`);

  const files: SourceFile[] = [];
  const assets: AssetFile[] = [];
  const diagnostics: Diagnostic[] = [];
  const structure = (file: string, message: string) =>
    diagnostics.push({ file, pointer: '', message, rule: 'structure' });

  function readJson(kind: FileKind, rel: string): void {
    const abs = join(root, rel);
    let text: string;
    try {
      text = readFileSync(abs, 'utf8').replace(/^﻿/, '');
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      structure(rel, `cannot read file: ${code ?? (e instanceof Error ? e.message : String(e))}`);
      return;
    }
    try {
      files.push({ kind, file: rel, data: JSON.parse(text) });
    } catch (e) {
      diagnostics.push({
        file: rel,
        pointer: '',
        message: `invalid JSON: ${e instanceof Error ? e.message : String(e)}`,
        rule: 'json',
      });
    }
  }

  function walkAssets(relDir: string): void {
    for (const e of list(join(root, relDir))) {
      const rel = `${relDir}/${e.name}`;
      if (e.isSymbolicLink()) structure(rel, 'unexpected entry');
      else if (e.isDirectory()) walkAssets(rel);
      else if (e.isFile()) {
        const absPath = join(root, rel);
        assets.push({ path: rel.slice('assets/'.length), absPath, size: lstatSync(absPath).size });
      } else structure(rel, 'unexpected entry');
    }
  }

  function walkKindDir(name: 'screens' | 'components' | 'tokens'): void {
    for (const e of list(join(root, name))) {
      const rel = `${name}/${e.name}`;
      if (!e.isFile()) {
        structure(rel, 'unexpected entry');
      } else if (name === 'tokens') {
        if (e.name === 'resolver.json') readJson('resolver', rel);
        else if (e.name.endsWith('.tokens.json')) readJson('tokens', rel);
        else structure(rel, 'unexpected entry');
      } else if (!FILE_NAME.test(e.name)) {
        structure(rel, 'invalid file id');
      } else {
        readJson(name === 'screens' ? 'screen' : 'component', rel);
      }
    }
  }

  let hasDocument = false;
  for (const e of list(root)) {
    const n = e.name;
    if (e.isSymbolicLink()) structure(n, 'unexpected entry');
    else if (e.isFile() && n === 'document.json') {
      hasDocument = true;
      readJson('document', n);
    } else if (e.isFile() && n === 'artifact.json') {
      // ignored for now (#16)
    } else if (e.isDirectory() && (n === 'screens' || n === 'components' || n === 'tokens')) walkKindDir(n);
    else if (e.isDirectory() && n === 'assets') walkAssets('assets');
    else structure(n, 'unexpected entry');
  }
  if (!hasDocument && !diagnostics.some((d) => d.file === 'document.json')) {
    structure('document.json', 'missing required file');
  }

  files.sort((a, b) => cmp(a.file, b.file));
  assets.sort((a, b) => cmp(a.path, b.path));
  return { source: { dir: root, files, assets }, diagnostics };
}
