import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import type { Diagnostic } from '../src/diagnostics.js';
import { copyFixture, fixturePath } from './helpers.js';

const binPath = fileURLToPath(new URL('../dist/bin.js', import.meta.url));

function runIn(cwd: string | undefined, args: string[], bin = binPath) {
  const r = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', cwd });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function run(...args: string[]) {
  return runIn(undefined, args);
}

/** A fresh, empty directory under test/.tmp. */
function tmpDir(name: string): string {
  const dir = join(fixturePath('.'), '..', '.tmp', name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

function brokenDesign(name: string): string {
  const dir = copyFixture('valid', name);
  writeFileSync(join(dir, 'document.json'), '{ not json');
  return dir;
}

test('validate valid → 0, OK', () => {
  const r = run('validate', fixturePath('valid'));
  expect(r).toEqual({ code: 0, out: 'OK\n', err: '' });
});

test('validate invalid → 1, stderr lines + "N errors"', () => {
  const r = run('validate', brokenDesign('bin-broken'));
  expect(r.code).toBe(1);
  expect(r.out).toBe('');
  expect(r.err).toMatch(/^document\.json: /);
  expect(r.err.trimEnd().split('\n').pop()).toMatch(/^\d+ errors?$/);
});

test('validate --json → stdout parses to Diagnostic[]', () => {
  const ok = run('validate', fixturePath('valid'), '--json');
  expect(ok).toEqual({ code: 0, out: '[]\n', err: '' });
  const bad = run('validate', brokenDesign('bin-broken-json'), '--json');
  expect(bad.code).toBe(1);
  expect(bad.err).toBe('');
  const parsed = JSON.parse(bad.out) as Diagnostic[];
  expect(parsed.length).toBeGreaterThan(0);
  expect(parsed[0]!.file).toBe('document.json');
});

test('validate missing dir → 2', () => {
  const r = run('validate', join(fixturePath('valid'), 'nope'));
  expect(r.code).toBe(2);
  expect(r.out).toBe('');
  expect(r.err.trimEnd().split('\n')).toHaveLength(1);
  expect(r.err).toMatch(/^error: /);
});

test('validate empty dir → 1 with document.json: missing required file', () => {
  const dir = join(fixturePath('.'), '..', '.tmp', 'bin-empty');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const r = run('validate', dir);
  expect(r.code).toBe(1);
  expect(r.err).toContain('document.json: missing required file');
});

test('build valid → 0, files exist', () => {
  const out = join(fixturePath('.'), '..', '.tmp', 'bin-out');
  rmSync(out, { recursive: true, force: true });
  const r = run('build', fixturePath('valid'), '--out', out);
  expect(r.code).toBe(0);
  expect(r.out).toMatch(/^Built .*index\.html \(dataVersion [0-9a-f]{12}\)\n$/);
  expect(existsSync(join(out, 'index.html'))).toBe(true);
});

test('build default --out is <cwd>/dist', () => {
  const cwd = tmpDir('bin-cwd-default');
  const r = runIn(cwd, ['build', fixturePath('valid')]);
  expect(r.code).toBe(0);
  expect(existsSync(join(cwd, 'dist', 'index.html'))).toBe(true);
  expect(existsSync(join(cwd, 'dist', 'assets', 'img', 'dot.png'))).toBe(true);
});

test('build relative --out resolves against cwd', () => {
  const cwd = tmpDir('bin-cwd-relative');
  const r = runIn(cwd, ['build', fixturePath('valid'), '--out', 'site/out']);
  expect(r.code).toBe(0);
  expect(existsSync(join(cwd, 'site', 'out', 'index.html'))).toBe(true);
  expect(existsSync(join(cwd, 'dist'))).toBe(false);
});

test('build invalid → 1, nothing written', () => {
  const out = join(fixturePath('.'), '..', '.tmp', 'bin-out-bad');
  rmSync(out, { recursive: true, force: true });
  const r = run('build', brokenDesign('bin-broken-build'), '--out', out);
  expect(r.code).toBe(1);
  expect(existsSync(out)).toBe(false);
});

test('build --json invalid → stdout JSON, stderr empty', () => {
  const r = run('build', brokenDesign('bin-broken-build2'), '--out', join(fixturePath('.'), '..', '.tmp', 'bin-out2'), '--json');
  expect(r.code).toBe(1);
  expect(r.err).toBe('');
  expect(Array.isArray(JSON.parse(r.out))).toBe(true);
});

test('build out inside design dir → 2, one line', () => {
  const dir = fixturePath('valid');
  const r = run('build', dir, '--out', join(dir, 'x'));
  expect(r.code).toBe(2);
  expect(r.err).toMatch(/^error: /);
  expect(r.err.trimEnd().split('\n')).toHaveLength(1);
});

test('unexpected fs error → 2, one line, no stack', () => {
  const out = join(fixturePath('.'), '..', '.tmp', 'bin-file-out');
  mkdirSync(join(out, '..'), { recursive: true });
  writeFileSync(out, 'i am a file');
  const r = run('build', fixturePath('valid'), '--out', out);
  expect(r.code).toBe(2);
  expect(r.err).toMatch(/^error: /);
  expect(r.err.trimEnd().split('\n')).toHaveLength(1);
});

test('missing schema copy → 2, one error line, no stack', () => {
  const root = tmpDir('bin-no-schema');
  cpSync(dirname(binPath), join(root, 'dist'), { recursive: true });
  const r = runIn(undefined, ['validate', fixturePath('valid')], join(root, 'dist', 'bin.js'));
  expect(r.code).toBe(2);
  expect(r.out).toBe('');
  expect(r.err).toMatch(/^error: /);
  expect(r.err.trimEnd().split('\n')).toHaveLength(1);
});

test.each([[[]], [['frobnicate']], [['validate']], [['validate', 'a', '--bogus']], [['validate', 'a', 'b']]])(
  'usage error %j → 2 with usage',
  (args) => {
    const r = run(...(args as string[]));
    expect(r.code).toBe(2);
    expect(r.out).toBe('');
    expect(r.err).toContain('Usage:');
  },
);
