import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import {
  BuildError,
  DEFAULT_LIMITS,
  buildDesign,
  buildPayload,
  renderHtml,
  type Limits,
} from '../src/build.js';
import { validateDesign } from '../src/validate.js';
import { copyFixture, fixturePath, writeJson } from './helpers.js';

const MiB = 1024 * 1024;
const MARKER = '.design-view-build';

function payloadOf(dir: string) {
  return buildPayload(validateDesign(dir).source);
}

function scriptJson(html: string): string {
  const m = html.match(/<script type="application\/json" id="design-data">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('no design-data script');
  return m[1];
}

/** A fresh, empty sandbox under test/.tmp with a copy of the valid fixture at <sandbox>/design. */
function sandbox(name: string): { root: string; design: string; out: string } {
  const design = copyFixture('valid', `${name}/design`);
  const root = dirname(design);
  for (const e of readdirSync(root)) if (e !== 'design') rmSync(join(root, e), { recursive: true });
  return { root, design, out: join(root, 'out') };
}

test('DEFAULT_LIMITS match publish limits', () => {
  expect(DEFAULT_LIMITS).toEqual({
    htmlBytes: 16 * MiB,
    assetBytes: 32 * MiB,
    fileCount: 256,
    totalBytes: 64 * MiB,
  });
});

test('payload shape from valid fixture', () => {
  const p = payloadOf(fixturePath('valid'));
  expect(Object.keys(p).sort()).toEqual(
    ['assets', 'components', 'dataVersion', 'document', 'resolver', 'screens', 'tokens'],
  );
  expect(Object.keys(p.screens)).toEqual(['home']);
  expect(Object.keys(p.components)).toEqual(['button']);
  expect(Object.keys(p.tokens)).toEqual(['base.tokens.json']);
  expect((p.document as { name: string }).name).toBe('Fixture');
  expect((p.resolver as { version: string }).version).toBe('2025.10');
  expect(p.assets).toEqual(['img/dot.png']);
  expect(p.dataVersion).toMatch(/^[0-9a-f]{12}$/);
});

test('resolver is null when absent', () => {
  const dir = copyFixture('valid', 'build-no-resolver');
  rmSync(join(dir, 'tokens/resolver.json'));
  expect(payloadOf(dir).resolver).toBeNull();
});

test('dataVersion stable, changes with asset bytes, ignores hidden files', () => {
  const base = payloadOf(fixturePath('valid')).dataVersion;
  expect(payloadOf(fixturePath('valid')).dataVersion).toBe(base);

  const changed = copyFixture('valid', 'build-dv-bytes');
  writeFileSync(join(changed, 'assets/img/dot.png'), Buffer.from([1, 2, 3]));
  expect(payloadOf(changed).dataVersion).not.toBe(base);

  const hidden = copyFixture('valid', 'build-dv-hidden');
  writeFileSync(join(hidden, 'assets/img/.DS_Store'), 'x');
  writeFileSync(join(hidden, '.DS_Store'), 'x');
  const p = payloadOf(hidden);
  expect(p.assets).toEqual(['img/dot.png']);
  expect(p.dataVersion).toBe(base);
});

test('dataVersion changes with asset path', () => {
  const base = payloadOf(fixturePath('valid')).dataVersion;
  const dir = copyFixture('valid', 'build-dv-path');
  mkdirSync(join(dir, 'assets/pic'));
  writeFileSync(join(dir, 'assets/pic/dot.png'), readFileSync(join(dir, 'assets/img/dot.png')));
  rmSync(join(dir, 'assets/img'), { recursive: true });
  const p = payloadOf(dir);
  expect(p.assets).toEqual(['pic/dot.png']);
  expect(p.dataVersion).not.toBe(base);
});

test('html escapes < and round-trips', () => {
  const dir = copyFixture('valid', 'build-escape');
  writeJson(dir, 'document.json', {
    schemaVersion: 1,
    name: 'a</script><b>',
    pages: [{ id: '0:1', name: 'Page 1', screens: ['home'] }],
  });
  const p = payloadOf(dir);
  const html = renderHtml('<body><!--DESIGN_DATA--></body>', p);
  expect(html).not.toContain('</script><b>');
  const json = scriptJson(html);
  expect(json).not.toContain('<');
  const parsed = JSON.parse(json);
  expect(parsed.document.name).toBe('a</script><b>');
  expect(parsed).toEqual(JSON.parse(JSON.stringify(p)));
});

test('template must contain exactly one placeholder', () => {
  const p = payloadOf(fixturePath('valid'));
  expect(() => renderHtml('<body></body>', p)).toThrow(BuildError);
  expect(() => renderHtml('<!--DESIGN_DATA--><!--DESIGN_DATA-->', p)).toThrow(BuildError);
});

test('default template has exactly one placeholder and no external resources', () => {
  const tpl = readFileSync(new URL('../templates/viewer.html', import.meta.url), 'utf8');
  expect(tpl.split('<!--DESIGN_DATA-->').length).toBe(2);
  expect(tpl).toContain('임시 뷰어 — #7에서 교체');
  expect(tpl).not.toMatch(/\b(src|href)=/);
  expect(tpl).not.toContain('innerHTML');
});

test('two builds are byte-identical', () => {
  const { design, out } = sandbox('build-twice');
  expect(buildDesign(design, { outDir: out }).diagnostics).toEqual([]);
  const first = readFileSync(join(out, 'index.html'));
  expect(buildDesign(design, { outDir: out }).diagnostics).toEqual([]);
  expect(readFileSync(join(out, 'index.html')).equals(first)).toBe(true);
});

test('writes index.html and assets, keeps other files in out', () => {
  const { design, out } = sandbox('build-write');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'keep.txt'), 'keep');

  const { diagnostics, payload } = buildDesign(design, { outDir: out });
  expect(diagnostics).toEqual([]);
  expect(payload?.assets).toEqual(['img/dot.png']);

  expect(readFileSync(join(out, 'keep.txt'), 'utf8')).toBe('keep');
  expect(readFileSync(join(out, 'assets/img/dot.png')).equals(
    readFileSync(join(design, 'assets/img/dot.png')),
  )).toBe(true);
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  expect(JSON.parse(scriptJson(html)).dataVersion).toBe(payload?.dataVersion);
});

test('fresh out gets the ownership marker', () => {
  const { design, out } = sandbox('build-marker-fresh');
  expect(buildDesign(design, { outDir: out }).diagnostics).toEqual([]);
  expect(readdirSync(out).sort()).toEqual([MARKER, 'assets', 'index.html']);
  expect(readFileSync(join(out, MARKER), 'utf8')).toMatch(/design-view build/);
});

test('rebuild over own output removes stale assets', () => {
  const { design, out } = sandbox('build-marker-rebuild');
  expect(buildDesign(design, { outDir: out }).diagnostics).toEqual([]);
  writeFileSync(join(out, 'assets/stale.png'), 'old');
  writeFileSync(join(out, 'keep.txt'), 'keep');
  expect(buildDesign(design, { outDir: out }).diagnostics).toEqual([]);
  expect(existsSync(join(out, 'assets/stale.png'))).toBe(false);
  expect(existsSync(join(out, 'assets/img/dot.png'))).toBe(true);
  expect(existsSync(join(out, MARKER))).toBe(true);
  expect(readFileSync(join(out, 'keep.txt'), 'utf8')).toBe('keep');
});

test('user assets/ without marker throws BuildError and is kept', () => {
  const { design, out } = sandbox('build-marker-user-assets');
  mkdirSync(join(out, 'assets'), { recursive: true });
  writeFileSync(join(out, 'assets/logo.svg'), '<svg/>');
  expect(() => buildDesign(design, { outDir: out })).toThrow(
    new BuildError(`refusing to overwrite ${join(out, 'assets')} not created by design-view (remove it or choose another --out)`),
  );
  expect(readFileSync(join(out, 'assets/logo.svg'), 'utf8')).toBe('<svg/>');
  expect(readdirSync(out)).toEqual(['assets']);
});

test('symlinked marker throws BuildError, target and user assets/ are kept', () => {
  const { root, design, out } = sandbox('build-marker-symlink');
  const target = join(root, 'outside.txt');
  writeFileSync(target, 'precious');
  mkdirSync(join(out, 'assets'), { recursive: true });
  writeFileSync(join(out, 'assets/logo.svg'), '<svg/>');
  symlinkSync(target, join(out, MARKER));
  expect(() => buildDesign(design, { outDir: out })).toThrow(BuildError);
  expect(readFileSync(target, 'utf8')).toBe('precious');
  expect(readFileSync(join(out, 'assets/logo.svg'), 'utf8')).toBe('<svg/>');
  expect(existsSync(join(out, 'index.html'))).toBe(false);
});

test('directory marker throws BuildError, writes no index.html, keeps assets/', () => {
  const { design, out } = sandbox('build-marker-dir');
  mkdirSync(join(out, MARKER), { recursive: true });
  mkdirSync(join(out, 'assets'), { recursive: true });
  writeFileSync(join(out, 'assets/logo.svg'), '<svg/>');
  expect(() => buildDesign(design, { outDir: out })).toThrow(BuildError);
  expect(existsSync(join(out, 'index.html'))).toBe(false);
  expect(readFileSync(join(out, 'assets/logo.svg'), 'utf8')).toBe('<svg/>');
});

test('user index.html without marker throws BuildError and is kept', () => {
  const { design, out } = sandbox('build-marker-user-html');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), 'mine');
  writeFileSync(join(out, 'assets'), 'also mine');
  expect(() => buildDesign(design, { outDir: out })).toThrow(
    new BuildError(`refusing to overwrite ${join(out, 'index.html')} not created by design-view (remove it or choose another --out)`),
  );
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('mine');
  expect(readFileSync(join(out, 'assets'), 'utf8')).toBe('also mine');
});

test('each limit fails with limit diagnostic and writes nothing', () => {
  const cases: [Partial<Limits>, string, RegExp][] = [
    [{ htmlBytes: 10 }, 'index.html', /^exceeds 10 B publish limit \(\d+ bytes\)$/],
    [{ assetBytes: 10 }, 'assets/img/dot.png', /^exceeds 10 B publish limit \(\d+ bytes\)$/],
    [{ fileCount: 1 }, 'dist', /^dist has 2 files, publish limit is 1$/],
    [{ totalBytes: 10 }, 'dist', /^dist total \d+ bytes exceeds 10 B publish limit$/],
  ];
  for (const [i, [lim, file, message]] of cases.entries()) {
    const { design, out } = sandbox(`build-limit-${i}`);
    const { diagnostics, payload } = buildDesign(design, {
      outDir: out,
      limits: { ...DEFAULT_LIMITS, ...lim },
    });
    expect(payload).toBeUndefined();
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ file, pointer: '', rule: 'limit' });
    expect(diagnostics[0].message).toMatch(message);
    expect(existsSync(out)).toBe(false);
  }
});

test('limit message uses MiB for whole-MiB limits', () => {
  const big = sandbox('build-limit-mib');
  writeFileSync(join(big.design, 'assets/img/big.bin'), Buffer.alloc(2 * MiB + 1));
  const r = buildDesign(big.design, { outDir: big.out, limits: { ...DEFAULT_LIMITS, assetBytes: 2 * MiB } });
  expect(r.diagnostics).toEqual([
    {
      file: 'assets/img/big.bin',
      pointer: '',
      rule: 'limit',
      message: `exceeds 2 MiB publish limit (${2 * MiB + 1} bytes)`,
    },
  ]);
});

test('invalid design writes nothing', () => {
  const { design, out } = sandbox('build-invalid');
  const p = join(design, 'screens/home.json');
  const data = JSON.parse(readFileSync(p, 'utf8'));
  data.rotation = 5;
  writeFileSync(p, JSON.stringify(data));
  mkdirSync(out);
  writeFileSync(join(out, 'index.html'), 'old');

  const { diagnostics, payload } = buildDesign(design, { outDir: out });
  expect(payload).toBeUndefined();
  expect(diagnostics.some((d) => d.pointer === '/rotation')).toBe(true);
  expect(readdirSync(out)).toEqual(['index.html']);
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('old');
});

test('out equal to or inside design dir throws BuildError', () => {
  const { design } = sandbox('build-out-inside');
  expect(() => buildDesign(design, { outDir: design })).toThrow(BuildError);
  expect(() => buildDesign(design, { outDir: join(design, 'dist') })).toThrow(BuildError);
  expect(() => buildDesign(design, { outDir: join(design, 'assets', '..') })).toThrow(BuildError);
  expect(existsSync(join(design, 'dist'))).toBe(false);
  expect(existsSync(join(design, 'index.html'))).toBe(false);
});

test('design dir inside out/assets or out/index.html throws BuildError and deletes nothing', () => {
  for (const [i, rel] of ['assets', 'assets/nested/design', 'index.html', 'index.html/design'].entries()) {
    const root = dirname(copyFixture('valid', `build-out-target-${i}/x`));
    rmSync(root, { recursive: true });
    const design = copyFixture('valid', `build-out-target-${i}/${rel}`);
    expect(() => buildDesign(design, { outDir: root })).toThrow(BuildError);
    expect(validateDesign(design).diagnostics).toEqual([]);
  }
});

test('symlinked out pointing at design dir throws BuildError and deletes nothing', () => {
  const { root, design } = sandbox('build-out-symlink');
  const link = join(root, 'link');
  symlinkSync(design, link, 'dir');
  expect(() => buildDesign(design, { outDir: link })).toThrow(BuildError);
  expect(() => buildDesign(design, { outDir: join(link, 'dist') })).toThrow(BuildError);
  expect(() => buildDesign(link, { outDir: design })).toThrow(BuildError);
  expect(existsSync(join(design, 'assets/img/dot.png'))).toBe(true);
  expect(existsSync(join(design, 'index.html'))).toBe(false);
  expect(existsSync(join(design, 'dist'))).toBe(false);
});

test('symlinked design dir inside out/assets throws BuildError', () => {
  const { root, design } = sandbox('build-out-symlink-assets');
  const out = join(root, 'out');
  mkdirSync(out);
  symlinkSync(join(root, 'design'), join(out, 'assets'), 'dir');
  expect(() => buildDesign(join(out, 'assets'), { outDir: out })).toThrow(BuildError);
  expect(existsSync(join(design, 'assets/img/dot.png'))).toBe(true);
});

const caseProbe = dirname(copyFixture('valid', 'build-case-probe/x'));
const caseInsensitive = existsSync(join(dirname(caseProbe), 'BUILD-CASE-PROBE'));

test.skipIf(!caseInsensitive)('out differing from design dir only in letter case throws BuildError', () => {
  const { root, design } = sandbox('build-out-case');
  expect(() => buildDesign(design, { outDir: join(root, 'DESIGN', 'dist') })).toThrow(BuildError);
  expect(() => buildDesign(design, { outDir: join(root, 'DESIGN') })).toThrow(BuildError);
  expect(existsSync(join(design, 'dist'))).toBe(false);
  expect(existsSync(join(design, 'index.html'))).toBe(false);
});

test('sibling dir sharing a name prefix is not inside design dir', () => {
  const { root, design } = sandbox('build-out-prefix');
  const out = `${design}-out`;
  expect(buildDesign(design, { outDir: out }).diagnostics).toEqual([]);
  expect(existsSync(join(root, 'design-out', 'index.html'))).toBe(true);
});

test('out as parent of design dir only replaces index.html and assets', () => {
  const { root, design } = sandbox('build-out-parent');
  expect(buildDesign(design, { outDir: root }).diagnostics).toEqual([]);
  expect(readdirSync(root).sort()).toEqual([MARKER, 'assets', 'design', 'index.html']);
  expect(validateDesign(design).diagnostics).toEqual([]);
  expect(existsSync(join(design, 'assets/img/dot.png'))).toBe(true);
});

test('custom templatePath is used', () => {
  const { root, design, out } = sandbox('build-template');
  const tpl = join(root, 'tpl.html');
  writeFileSync(tpl, 'X<!--DESIGN_DATA-->Y');
  expect(buildDesign(design, { outDir: out, templatePath: tpl }).diagnostics).toEqual([]);
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  expect(html.startsWith('X<script')).toBe(true);
  expect(html.endsWith('</script>Y')).toBe(true);
});

test('tokens group named __proto__ survives into the payload', () => {
  const { design, out } = sandbox('build-proto');
  writeFileSync(
    join(design, 'tokens/base.tokens.json'),
    '{"__proto__":{"$type":"color","primary":{"$value":{"colorSpace":"srgb","components":[0,0.4,1]}}}}',
  );
  expect(buildDesign(design, { outDir: out }).diagnostics).toEqual([]);
  const tokens = JSON.parse(scriptJson(readFileSync(join(out, 'index.html'), 'utf8'))).tokens['base.tokens.json'];
  expect(Object.keys(tokens)).toEqual(['__proto__']);
  expect(Object.getOwnPropertyDescriptor(tokens, '__proto__')?.value).toMatchObject({ $type: 'color' });
});
