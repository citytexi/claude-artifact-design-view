import { chmodSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { DesignDirError, loadDesign } from '../src/load.js';
import { createSchemaValidator } from '../src/schemas.js';
import { copyFixture, fixturePath, writeJson } from './helpers.js';

const structure = (file: string, message: string, pointer = '') => ({ file, pointer, message, rule: 'structure' });

test('valid fixture loads all kinds in name order', () => {
  const { source, diagnostics } = loadDesign(fixturePath('valid'));
  expect(diagnostics).toEqual([]);
  expect(source.files.map((f) => [f.kind, f.file])).toEqual([
    ['component', 'components/button.json'],
    ['document', 'document.json'],
    ['screen', 'screens/home.json'],
    ['tokens', 'tokens/base.tokens.json'],
    ['resolver', 'tokens/resolver.json'],
  ]);
  expect(source.assets.map((a) => a.path)).toEqual(['img/dot.png']);
  expect(source.assets[0]!.size).toBeGreaterThan(0);
  expect(source.assets[0]!.absPath).toBe(join(fixturePath('valid'), 'assets', 'img', 'dot.png'));
});

test('valid fixture files pass the schema validator', () => {
  const v = createSchemaValidator();
  const { source } = loadDesign(fixturePath('valid'));
  for (const f of source.files) expect(v.validate(f.kind, f.file, f.data), f.file).toEqual([]);
});

test('hidden files and dirs skipped everywhere', () => {
  const dir = copyFixture('valid', 'hidden');
  writeFileSync(join(dir, '.DS_Store'), 'x');
  writeFileSync(join(dir, 'assets', '.DS_Store'), 'x');
  writeFileSync(join(dir, 'assets', '._dot.png'), 'x');
  mkdirSync(join(dir, '.git'));
  writeFileSync(join(dir, '.git', 'config'), 'x');
  const { source, diagnostics } = loadDesign(dir);
  expect(diagnostics).toEqual([]);
  expect(source.assets.map((a) => a.path)).toEqual(['img/dot.png']);
});

test('missing document.json', () => {
  const dir = copyFixture('valid', 'nodoc');
  rmSync(join(dir, 'document.json'));
  const { diagnostics } = loadDesign(dir);
  expect(diagnostics).toEqual([structure('document.json', 'missing required file')]);
});

test('unexpected entry at top, in tokens/, directory reported once', () => {
  const dir = copyFixture('valid', 'unexpected');
  writeFileSync(join(dir, 'notes.txt'), 'x');
  writeFileSync(join(dir, 'tokens', 'x.json'), '{}');
  mkdirSync(join(dir, 'extra', 'deep'), { recursive: true });
  writeFileSync(join(dir, 'extra', 'deep', 'a.json'), '{}');
  const { diagnostics } = loadDesign(dir);
  expect(diagnostics).toEqual([
    structure('extra', 'unexpected entry'),
    structure('notes.txt', 'unexpected entry'),
    structure('tokens/x.json', 'unexpected entry'),
  ]);
});

test('invalid file id', () => {
  const dir = copyFixture('valid', 'badid');
  writeJson(dir, 'screens/Other.json', {});
  writeJson(dir, 'components/my_button.json', {});
  const { source, diagnostics } = loadDesign(dir);
  expect(diagnostics).toEqual([
    structure('components/my_button.json', 'invalid file id'),
    structure('screens/Other.json', 'invalid file id'),
  ]);
  expect(source.files.map((f) => f.file)).not.toContain('screens/Other.json');
});

test('invalid JSON keeps going', () => {
  const dir = copyFixture('valid', 'badjson');
  writeFileSync(join(dir, 'screens', 'bad.json'), '{ nope');
  const { source, diagnostics } = loadDesign(dir);
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]).toMatchObject({ file: 'screens/bad.json', pointer: '', rule: 'json' });
  expect(diagnostics[0]!.message).toMatch(/^invalid JSON: .+/);
  const names = source.files.map((f) => f.file);
  expect(names).not.toContain('screens/bad.json');
  expect(names).toContain('screens/home.json');
  expect(names).toHaveLength(5);
});

test('BOM is stripped', () => {
  const dir = copyFixture('valid', 'bom');
  const p = join(dir, 'document.json');
  writeFileSync(p, '﻿' + readFileSync(p, 'utf8'));
  const { source, diagnostics } = loadDesign(dir);
  expect(diagnostics).toEqual([]);
  expect(source.files.find((f) => f.kind === 'document')?.data).toMatchObject({ name: 'Fixture' });
});

test('symlink is unexpected entry', () => {
  const dir = copyFixture('valid', 'symlink');
  symlinkSync(join(dir, 'assets', 'img', 'dot.png'), join(dir, 'assets', 'link.png'));
  const { source, diagnostics } = loadDesign(dir);
  expect(diagnostics).toEqual([structure('assets/link.png', 'unexpected entry')]);
  expect(source.assets.map((a) => a.path)).toEqual(['img/dot.png']);
});

test('artifact.json ignored', () => {
  const dir = copyFixture('valid', 'artifact');
  writeJson(dir, 'artifact.json', { anything: true });
  const { source, diagnostics } = loadDesign(dir);
  expect(diagnostics).toEqual([]);
  expect(source.files.map((f) => f.file)).not.toContain('artifact.json');
});

test('missing dir throws DesignDirError', () => {
  expect(() => loadDesign(fixturePath('does-not-exist'))).toThrow(DesignDirError);
  expect(() => loadDesign(join(fixturePath('valid'), 'document.json'))).toThrow(DesignDirError);
});

test('symlinked design dir argument is followed', () => {
  const dir = copyFixture('valid', 'root-symlink/design');
  const link = join(dirname(dir), 'link');
  rmSync(link, { force: true });
  symlinkSync(dir, link, 'dir');
  const { source, diagnostics } = loadDesign(link);
  expect(diagnostics).toEqual([]);
  expect(source.files).toHaveLength(5);
  expect(source.assets.map((a) => a.path)).toEqual(['img/dot.png']);
});

test.skipIf(process.getuid?.() === 0)('unreadable file is a structure error, not invalid JSON', () => {
  const dir = copyFixture('valid', 'unreadable');
  const p = join(dir, 'screens', 'home.json');
  chmodSync(p, 0o000);
  try {
    const { diagnostics } = loadDesign(dir);
    expect(diagnostics).toEqual([structure('screens/home.json', 'cannot read file: EACCES')]);
  } finally {
    chmodSync(p, 0o644);
  }
});
