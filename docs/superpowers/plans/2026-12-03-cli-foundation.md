# CLI 1/3 — 패키지 기반, 스키마 검증, build Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `design/` 폴더를 검증하는 `validate`와, 검증된 데이터를 단일 HTML + `assets/`로 묶는 `build`를 가진 CLI 패키지 골격을 만든다 (#30).

**Architecture:** 루트 npm workspaces 아래 `cli/` TypeScript 패키지. `load`가 폴더 구조를 검사해 `DesignSource`를 만들고, `schemas`가 Ajv 2020(키트)·draft-07(DTCG)로 파일마다 검증하고, `validate`가 둘을 묶어 `Diagnostic[]`을 낸다. `build`는 검증된 소스로 payload·`dataVersion`·HTML을 만들고 한도를 검사한 뒤 쓴다.

**Tech Stack:** Node ≥20, TypeScript(`tsc`, ESM, `NodeNext`), Vitest, `ajv`, `ajv-formats`.

**Spec:** `docs/superpowers/specs/2026-12-03-cli-foundation-design.md` — 구현자는 이 계획과 함께 반드시 읽는다.

## Global Constraints

- `engines.node`: `>=20`. 개발 머신은 Node 26.
- 런타임 의존성은 `ajv`, `ajv-formats`뿐. 명령 파싱은 `node:util` `parseArgs`.
- 스키마 원본은 저장소 최상위 `schema/`. 고치지 않는다. 패키지는 빌드 때 `cli/schema/`로 복사한 것을 `import.meta.url` 기준으로 읽는다.
- 키트 스키마는 `Ajv2020`, `schema/vendor/dtcg/2025.10/**`는 draft-07 `Ajv`. 둘 다 `allErrors: true`.
- 파일 나열은 언제나 이름순 정렬. 이름이 `.`으로 시작하는 파일·디렉토리는 `design/` 어디서든 건너뛴다.
- Diagnostic `file`은 design-dir 기준 `/` 구분 상대 경로, `pointer`는 JSON Pointer(파일 단위면 `''`).
- 출력 한 줄: `file:pointer: message` (pointer가 비면 `file: message`), 마지막 줄 `N errors`. 표준 오류로.
- 종료 코드: 0 통과, 1 검증 실패·한도 초과, 2 실행 오류.
- 한도(바이트): `index.html` 16 MiB, 자산 하나 32 MiB, `dist/` 파일 수 256, `dist/` 전체 64 MiB. MiB = 1024×1024.
- HTML 안 JSON: 키 정렬 직렬화, `<`는 `<`. 자리표시자 `<!--DESIGN_DATA-->` → `<script type="application/json" id="design-data">…</script>`.
- `dataVersion`: SHA-256(키 정렬 JSON(payload − dataVersion) UTF-8 ‖ 자산마다 `경로` + `\0` + 바이트, 경로 이름순) 16진수 앞 12자.
- 커밋은 Conventional Commits, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **스키마 오류 정리가 진짜 오류를 버림** — `if/then` 감싼 오류를 빼다가 원인 오류까지 사라지면 잘못된 데이터가 "1 error"처럼 보이거나 통과한다. Task 2에 "중첩된 자식 노드의 닫힌 필드 위반이 정확한 pointer로 남는다" 테스트를 둔다.
2. **`--out`이 design-dir 자신이거나 그 위 경로** — `--out design`이나 `--out .`(design-dir가 `./design`)에서 사용자의 원본·다른 파일을 지우면 안 된다. Task 5에 `out === designDir`, `out`이 designDir 안, 그리고 `out`이 designDir의 상위인 경우 테스트를 둔다(상위는 허용하되 `index.html`·`assets/`만 지움).
3. **자산 경로에 디렉토리가 섞이거나 심볼릭 링크** — `assets/` 아래 하위 디렉토리 자산이 `img/a.png`처럼 `/` 경로로 payload에 들어가야 하고, 심볼릭 링크는 따라가지 않고 `unexpected entry` 오류. Task 3 테스트.
4. **빈 design-dir 또는 존재하지 않는 경로** — 없는 경로는 종료 코드 2와 한 줄 메시지, 빈 폴더는 `document.json: missing required file`로 종료 코드 1. Task 6 테스트.
5. **BOM이 붙은 JSON 파일** — Windows 편집기가 붙인 UTF-8 BOM 때문에 `JSON.parse`가 알기 어려운 오류를 낸다. BOM은 벗기고 읽는다(원본 값 불변). Task 3 테스트.

---

## File Structure

| 파일 | 책임 |
|---|---|
| `package.json` (루트) | `private`, `workspaces: ["cli"]`, 스크립트 `build`/`test`가 `-w cli`로 위임 |
| `package-lock.json` | 의존성 고정 |
| `.gitignore` | `node_modules/`, `cli/dist/`, `cli/schema/`, `cli/test/.tmp/` 추가 |
| `cli/package.json` | `private`, `type: module`, `bin.design-view: dist/bin.js`, `files: ["dist","schema","templates"]`, scripts `build`(copy-schema → tsc), `test`(build → vitest run) |
| `cli/tsconfig.json` | `module/moduleResolution: NodeNext`, `target: ES2022`, `strict`, `rootDir: src`, `outDir: dist` |
| `cli/vitest.config.ts` | `test/**/*.test.ts` |
| `cli/scripts/copy-schema.mjs` | `../schema` → `cli/schema` 통째 복사(기존 삭제 후) |
| `cli/src/diagnostics.ts` | `Diagnostic` 타입, 정렬, 텍스트·JSON 출력 |
| `cli/src/canonical.ts` | 키 정렬 JSON 직렬화 |
| `cli/src/schemas.ts` | Ajv 등록, `validateFile`, 오류 정리 |
| `cli/src/load.ts` | 폴더 구조 검사, JSON 읽기 → `DesignSource` |
| `cli/src/validate.ts` | load + schemas + 규칙 목록 → 결과 |
| `cli/src/build.ts` | payload, `dataVersion`, HTML, 한도, 쓰기 |
| `cli/src/bin.ts` | 명령 분기, 종료 코드 |
| `cli/templates/viewer.html` | 임시 HTML 틀 |
| `cli/test/fixtures/valid/` | 최소 유효 design 폴더 |
| `cli/test/helpers.ts` | fixture를 `cli/test/.tmp/<이름>`에 복사·변형하는 도우미 |

---

### Task 1: 워크스페이스 골격, 진단 출력, 정렬 직렬화

**Files:**
- Create: `package.json`, `.gitignore`(수정), `cli/package.json`, `cli/tsconfig.json`, `cli/vitest.config.ts`, `cli/scripts/copy-schema.mjs`, `cli/src/diagnostics.ts`, `cli/src/canonical.ts`
- Test: `cli/test/diagnostics.test.ts`, `cli/test/canonical.test.ts`

**Interfaces:**
- Produces:
  - `interface Diagnostic { file: string; pointer: string; message: string; rule: string }` — 이 단계의 `rule` 값은 `'json' | 'structure' | 'schema' | 'limit'`. #31·#32가 규칙 id를 더하므로 타입은 `string`
  - `sortDiagnostics(d: Diagnostic[]): Diagnostic[]` — file, pointer, message 순 코드 단위 비교, 새 배열
  - `formatText(d: Diagnostic[]): string` — 정렬 후 줄마다 형식, 끝에 `${n} errors` (`1 error` 단수)
  - `formatJson(d: Diagnostic[]): string` — 정렬된 배열의 `JSON.stringify(_, null, 2)`
  - `canonicalJson(value: unknown): string` — 객체 키를 코드 단위 순으로 정렬해 공백 없이 직렬화, 배열 순서 유지

- [ ] **Step 1: 루트·cli 패키지 파일과 `.gitignore` 작성, `npm install -w cli ajv ajv-formats` 와 `npm install -D -w cli typescript vitest @types/node` 실행**

Expected: 루트 `package-lock.json` 생성, `node_modules/` 무시됨(`git status`에 안 보임).

- [ ] **Step 2: 실패 테스트 작성**

```ts
// diagnostics.test.ts
test('formatText sorts and counts', () => {
  const d = [
    { file: 'screens/b.json', pointer: '', message: 'x', rule: 'json' },
    { file: 'document.json', pointer: '/pages/0', message: 'y', rule: 'schema' },
  ];
  expect(formatText(d)).toBe('document.json:/pages/0: y\nscreens/b.json: x\n2 errors');
});
test('single error is singular', () => {
  expect(formatText([{ file: 'a', pointer: '', message: 'm', rule: 'json' }])).toMatch(/\n1 error$/);
});
test('formatJson is sorted array', () => { /* parse, compare order */ });

// canonical.test.ts
test('sorts keys recursively, keeps array order', () => {
  expect(canonicalJson({ b: 1, a: { d: [3, 1], c: null } })).toBe('{"a":{"c":null,"d":[3,1]},"b":1}');
});
test('same value different key order gives same string', () => { /* ... */ });
```

- [ ] **Step 3: `npm test -w cli` 로 실패 확인** — Expected: 모듈 없음으로 FAIL.
- [ ] **Step 4: `diagnostics.ts`, `canonical.ts`, `copy-schema.mjs` 구현** — copy-schema는 `fs.rmSync(dest,{recursive,force})` 후 `fs.cpSync(src,dest,{recursive:true})`, 경로는 스크립트 위치 기준.
- [ ] **Step 5: `npm test -w cli` 통과, `cli/schema/node.schema.json` 존재 확인**
- [ ] **Step 6: 커밋** `chore: cli 워크스페이스 골격과 진단 출력 추가 (#30)`

---

### Task 2: 스키마 등록과 파일 검증

**Files:**
- Create: `cli/src/schemas.ts`
- Test: `cli/test/schemas.test.ts`

**Interfaces:**
- Consumes: `Diagnostic` (Task 1)
- Produces:
  - `type FileKind = 'document' | 'screen' | 'component' | 'tokens' | 'resolver'`
  - `createSchemaValidator(schemaDir?: string): SchemaValidator` — 기본값은 `new URL('../schema/', import.meta.url)`
  - `interface SchemaValidator { validate(kind: FileKind, file: string, data: unknown): Diagnostic[] }` — 모든 Diagnostic의 `rule`은 `'schema'`, `file`은 인자 그대로

Ajv 설정: `Ajv2020`에 `document/screen/component/node.schema.json` 추가, `Ajv`(draft-07)에 `vendor/dtcg/2025.10/**/*.json` 전부 추가, 둘 다 `addFormats`. 키트 스키마가 strict 모드에서 컴파일 경고·오류를 내면 스키마를 고치지 말고 해당 strict 옵션만 끈 뒤 그 이유를 주석으로 남긴다.

오류 정리(순서대로):
1. `keyword === 'if'` 오류는 버린다(Ajv는 `then` 실패 시 `if` 오류를 따로 낸다. 원인은 `then` 쪽 경로에 이미 있다).
2. 같은 `instancePath`에 다른 오류가 있으면 `keyword === 'allOf'`·`'anyOf'`·`'oneOf'` 래퍼 오류는 버린다. 다른 오류가 없으면 남긴다.
3. 남은 오류를 메시지로: `unevaluatedProperties`/`additionalProperties` → `unsupported field "${prop}"`, pointer는 그 필드 경로(`instancePath + '/' + prop`); `type` 필드의 `enum` 실패이고 스키마 경로가 `nodeType`이면 → `unsupported node type "${value}"`; 그 밖은 Ajv `message`.
4. 같은 (pointer, message) 중복 제거.

- [ ] **Step 1: 실패 테스트 작성** (데이터는 객체 리터럴, 파일 시스템 없음)

```ts
const v = createSchemaValidator();
const frame = { id: '1:1', name: 'Home', type: 'FRAME',
  absoluteBoundingBox: { x: 0, y: 0, width: 375, height: 812 }, children: [] };

test('valid screen has no diagnostics', () => expect(v.validate('screen', 's', frame)).toEqual([]));
test('unsupported node type in child', () => {
  const d = v.validate('screen', 's', { ...frame, children: [{ id: '1:2', name: 'S', type: 'SECTION',
    absoluteBoundingBox: { x: 0, y: 0, width: 1, height: 1 } }] });
  expect(d).toContainEqual(expect.objectContaining({ pointer: '/children/0/type',
    message: 'unsupported node type "SECTION"', rule: 'schema' }));
});
test('closed field violation deep in tree keeps exact pointer', () => {
  const rect = { id: '1:3', name: 'R', type: 'RECTANGLE',
    absoluteBoundingBox: { x: 0, y: 0, width: 1, height: 1 }, rotation: 45 };
  const d = v.validate('screen', 's', { ...frame, children: [{ ...frame, id: '1:2', children: [rect] }] });
  expect(d).toContainEqual(expect.objectContaining({ pointer: '/children/0/children/0/rotation',
    message: 'unsupported field "rotation"' }));
  expect(d.some(x => /must match "then"/.test(x.message))).toBe(false);
});
test('$schema in screen is an error', () => { /* unsupported field "$schema" at /$schema */ });
test('$schema in tokens file passes', () => {
  expect(v.validate('tokens', 't', { $schema: 'https://www.designtokens.org/schemas/2025.10/format.json',
    color: { $type: 'color', primary: { $value: { colorSpace: 'srgb', components: [0, 0.4, 1] } } } })).toEqual([]);
});
test('bad DTCG token is reported', () => { /* color $value 'red' → at least one diagnostic under /color/primary */ });
test('resolver missing resolutionOrder is reported', () => { /* { version: '2025.10' } → diagnostic */ });
test('component set and document validate', () => { /* 각각 유효 1건, 무효 1건 */ });
test('multiple errors are all reported', () => { /* 두 자식에 서로 다른 오류 → 두 pointer 모두 */ });
```

- [ ] **Step 2: 실패 확인** — `npm test -w cli -- schemas` FAIL.
- [ ] **Step 3: `schemas.ts` 구현** (위 설정과 정리 규칙)
- [ ] **Step 4: 통과 확인.** 유효 예시가 스키마에 막히면 예시를 스키마에 맞춘다. 스키마는 고치지 않는다.
- [ ] **Step 5: 커밋** `feat: cli 스키마 검증기 추가 (#30)`

---

### Task 3: `design/` 폴더 로더

**Files:**
- Create: `cli/src/load.ts`, `cli/test/fixtures/valid/**`, `cli/test/helpers.ts`
- Test: `cli/test/load.test.ts`

**Interfaces:**
- Consumes: `Diagnostic` (Task 1), `FileKind` (Task 2)
- Produces:
  - `interface SourceFile { kind: FileKind; file: string; data: unknown }` — `file`은 design-dir 기준 경로
  - `interface AssetFile { path: string; absPath: string; size: number }` — `path`는 `assets/` 기준 `/` 경로
  - `interface DesignSource { dir: string; files: SourceFile[]; assets: AssetFile[] }` — `files`는 `file` 이름순
  - `loadDesign(dir: string): { source: DesignSource; diagnostics: Diagnostic[] }` — dir이 없거나 디렉토리가 아니면 `DesignDirError`(Error 하위 클래스)를 던진다
  - helpers: `copyFixture(name: string, tmpName: string): string`(복사한 절대 경로), `writeJson(dir: string, rel: string, data: unknown): void`

허용 항목과 규칙은 스펙 "`design/` 폴더 구조 검사" 표 그대로. 진단:
- `document.json` 없음 → `{ file: 'document.json', pointer: '', message: 'missing required file', rule: 'structure' }`
- 그 밖 항목 → `{ file: <경로>, message: 'unexpected entry', rule: 'structure' }` (디렉토리면 그 디렉토리 경로 하나만, 안을 내려가지 않는다)
- `screens/`·`components/` 파일 이름이 `^[a-z0-9]+(-[a-z0-9]+)*\.json$`가 아님 → `invalid file id`, `structure`
- `tokens/` 안에서 `*.tokens.json`도 `resolver.json`도 아닌 파일 → `unexpected entry`
- JSON 파싱 실패 → `invalid JSON: <원래 메시지>`, rule `json`, 그 파일은 `files`에서 뺀다
- 심볼릭 링크(어디서든) → `unexpected entry` (`lstat` 사용, 따라가지 않음)
- UTF-8 BOM은 벗기고 파싱
- `artifact.json`은 진단 없이 무시(files에 넣지 않음)

fixture `valid/`:
- `document.json`: `{ "schemaVersion": 1, "name": "Fixture", "pages": [{ "id": "0:1", "name": "Page 1", "screens": ["home"] }] }`
- `screens/home.json`: FRAME `1:1` 375×812, 자식 RECTANGLE `1:2`(SOLID fill)
- `components/button.json`: COMPONENT `2:1` 120×40
- `tokens/base.tokens.json`: `color.primary` srgb 색 하나
- `tokens/resolver.json`: `{ "version": "2025.10", "sets": { "base": { "sources": [{ "$ref": "base.tokens.json" }] } }, "resolutionOrder": [{ "$ref": "#/sets/base" }] }`
- `assets/img/dot.png`: 작은 PNG 바이트(아무 내용 1 KiB 미만)
- 모든 데이터는 Task 2 검증기를 통과해야 한다(Task 4 테스트가 확인).

- [ ] **Step 1: fixture와 helpers 작성, 실패 테스트 작성**

```ts
test('valid fixture loads all kinds in name order', () => {
  const { source, diagnostics } = loadDesign(fixturePath('valid'));
  expect(diagnostics).toEqual([]);
  expect(source.files.map(f => [f.kind, f.file])).toEqual([
    ['component', 'components/button.json'], ['document', 'document.json'],
    ['screen', 'screens/home.json'], ['tokens', 'tokens/base.tokens.json'], ['resolver', 'tokens/resolver.json']]);
  expect(source.assets.map(a => a.path)).toEqual(['img/dot.png']);
});
test('hidden files and dirs skipped everywhere', () => { /* .DS_Store 최상위, assets/.DS_Store, assets/._dot.png, .git/ → 진단 없음, assets 그대로 */ });
test('missing document.json', () => { /* 진단 정확히 일치 */ });
test('unexpected entry at top, in tokens/', () => { /* notes.txt, tokens/x.json */ });
test('invalid file id', () => { /* screens/Home.json */ });
test('invalid JSON keeps going', () => { /* screens/bad.json 깨짐 + 나머지 파일은 files에 남음 */ });
test('BOM is stripped', () => { /* document.json 앞에 ﻿ → 진단 없음 */ });
test('symlink is unexpected entry', () => { /* assets/link.png → 진단 */ });
test('artifact.json ignored', () => { /* 진단 없음, files에 없음 */ });
test('missing dir throws DesignDirError', () => { /* ... */ });
```

- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: `load.ts` 구현** — `readdirSync(dir, { withFileTypes: true })` 결과를 이름순 정렬해 재귀.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** `feat: cli design 폴더 로더 추가 (#30)`

---

### Task 4: `validate` 조합과 규칙 확장 지점

**Files:**
- Create: `cli/src/validate.ts`
- Test: `cli/test/validate.test.ts`

**Interfaces:**
- Consumes: `loadDesign`, `DesignSource` (Task 3), `createSchemaValidator` (Task 2), `Diagnostic` (Task 1)
- Produces:
  - `type ValidationRule = (src: DesignSource) => Diagnostic[]`
  - `const rules: ValidationRule[]` — 이 단계에서는 `[]`. #31·#32가 원소를 더한다
  - `validateDesign(dir: string, opts?: { rules?: ValidationRule[] }): { source: DesignSource; diagnostics: Diagnostic[] }` — load 진단 + 파일마다 스키마 진단. 둘 다 비었을 때만 규칙을 돌린다. 결과는 `sortDiagnostics` 적용

- [ ] **Step 1: 실패 테스트 작성**

```ts
test('valid fixture passes', () => expect(validateDesign(fixturePath('valid')).diagnostics).toEqual([]));
test('schema errors carry file path', () => { /* screens/home.json에 rotation 추가 → file 'screens/home.json', pointer '/rotation' */ });
test('load and schema errors reported together', () => { /* notes.txt + rotation → 둘 다 */ });
test('rules run only when structure and schema pass', () => {
  const spy = vi.fn(() => []);
  validateDesign(fixturePath('valid'), { rules: [spy] }); expect(spy).toHaveBeenCalledOnce();
  // rotation 추가한 복사본에서는 호출 안 됨
});
test('rule diagnostics are included', () => { /* 규칙이 낸 진단이 결과에 있음 */ });
```

- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: `validate.ts` 구현** — 스키마 검증기는 모듈 수준에서 한 번만 만든다.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** `feat: cli validate 조합 추가 (#30)`

---

### Task 5: `build` — payload, dataVersion, HTML, 한도, 쓰기

**Files:**
- Create: `cli/src/build.ts`, `cli/templates/viewer.html`
- Test: `cli/test/build.test.ts`

**Interfaces:**
- Consumes: `validateDesign` (Task 4), `canonicalJson` (Task 1), `DesignSource`, `AssetFile` (Task 3)
- Produces:
  - `interface Payload { dataVersion: string; document: unknown; screens: Record<string, unknown>; components: Record<string, unknown>; tokens: Record<string, unknown>; resolver: unknown | null; assets: string[] }` — `screens`/`components` 키는 파일 id, `tokens` 키는 `base.tokens.json` 같은 파일 이름
  - `interface Limits { htmlBytes: number; assetBytes: number; fileCount: number; totalBytes: number }`
  - `const DEFAULT_LIMITS: Limits` — `16 * MiB`, `32 * MiB`, `256`, `64 * MiB`
  - `buildPayload(src: DesignSource): Payload`
  - `renderHtml(template: string, payload: Payload): string` — 자리표시자가 정확히 1개가 아니면 `BuildError`
  - `buildDesign(dir: string, opts: { outDir: string; limits?: Limits; templatePath?: string }): { diagnostics: Diagnostic[]; payload?: Payload }` — 진단이 있으면 아무것도 쓰지 않는다. `outDir`가 `dir`과 같거나 그 안이면 `BuildError`
  - `class BuildError extends Error` (실행 오류 → bin이 종료 코드 2)

한도 진단: `{ file: 'index.html' | 'assets/<path>' | '', pointer: '', rule: 'limit', message }`, message 예 `exceeds 16 MiB publish limit (17825792 bytes)`, 파일 수는 `file: ''`, `dist has 300 files, publish limit is 256`, 전체 크기도 `file: ''`. 파일 수 = 1(index.html) + 자산 수. 전체 = HTML 바이트 + 자산 합.

쓰기: `outDir/index.html`, `outDir/assets`만 `rmSync` 후 쓰기. 자산은 `assets/<path>`로 복사(하위 디렉토리 생성).

템플릿: 스펙 "임시 HTML 틀" 그대로. 외부 리소스 없음, 표시는 `textContent`만, 문구 "임시 뷰어 — #7에서 교체", `<!--DESIGN_DATA-->` 정확히 1개.

- [ ] **Step 1: 실패 테스트 작성**

```ts
test('payload shape from valid fixture', () => {
  const p = buildPayload(validateDesign(fixturePath('valid')).source);
  expect(Object.keys(p.screens)).toEqual(['home']);
  expect(Object.keys(p.tokens)).toEqual(['base.tokens.json']);
  expect(p.assets).toEqual(['img/dot.png']);
  expect(p.dataVersion).toMatch(/^[0-9a-f]{12}$/);
});
test('dataVersion stable, changes with asset bytes, ignores hidden files', () => { /* 3 경우 */ });
test('html escapes < and round-trips', () => {
  // document.name = 'a</script><b>' → html에 '</script><b>' 없음, script 내용 JSON.parse 결과의 name 동일
});
test('two builds are byte-identical', () => { /* index.html 바이트 비교 */ });
test('writes index.html and assets, keeps other files in out', () => { /* out/keep.txt 유지, out/assets/old.png 삭제 */ });
test('each limit fails with limit diagnostic and writes nothing', () => {
  for (const lim of [{ htmlBytes: 10 }, { assetBytes: 10 }, { fileCount: 1 }, { totalBytes: 10 }]) { /* ... */ }
});
test('invalid design writes nothing', () => { /* rotation 추가 → out 비어 있음 */ });
test('out equal to or inside design dir throws BuildError', () => { /* 두 경우 */ });
test('out as parent of design dir only replaces index.html and assets', () => { /* design/ 그대로 */ });
test('template must contain exactly one placeholder', () => { /* 0개, 2개 → BuildError */ });
```

- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: `build.ts`, `viewer.html` 구현** — `dataVersion` 계산은 Global Constraints 그대로. HTML 직렬화: `canonicalJson(payload).replace(/</g, '\\u003c')`.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** `feat: cli build 추가 (#30)`

---

### Task 6: 진입점 `bin.ts`

**Files:**
- Create: `cli/src/bin.ts`
- Test: `cli/test/bin.test.ts`

**Interfaces:**
- Consumes: `validateDesign` (Task 4), `buildDesign`, `BuildError` (Task 5), `DesignDirError` (Task 3), `formatText`, `formatJson` (Task 1)
- Produces: 실행 파일 `cli/dist/bin.js`(첫 줄 `#!/usr/bin/env node`)
  - `design-view validate <design-dir> [--json]`
  - `design-view build <design-dir> [--out <dir>] [--json]` — `--out` 기본값 `path.resolve(process.cwd(), 'dist')`
  - 통과 시 표준 출력: validate `OK`, build `Built <outDir>/index.html (dataVersion <v>)`
  - `--json`이면 표준 출력에 `formatJson(diagnostics)`(통과면 `[]`), 표준 오류는 비움
  - 사용법 오류·`DesignDirError`·`BuildError` → 표준 오류 한 줄 + 종료 코드 2

- [ ] **Step 1: 실패 테스트 작성** — `spawnSync(process.execPath, [binPath, ...args])`, `binPath`는 `cli/dist/bin.js`(`npm test`가 먼저 build)

```ts
test('validate valid → 0, OK', ...);
test('validate invalid → 1, stderr lines + "N errors"', ...);
test('validate --json → stdout parses to Diagnostic[]', ...);
test('validate missing dir → 2', ...);
test('validate empty dir → 1 with document.json: missing required file', ...);
test('build valid → 0, files exist', ...);
test('build limit/invalid → 1', ...);
test('unknown command or no args → 2 with usage', ...);
```

- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: `bin.ts` 구현** — `parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, json: { type: 'boolean' } } })`.
- [ ] **Step 4: 루트에서 `npm test` 전체 통과, `node cli/dist/bin.js build cli/test/fixtures/valid --out cli/test/.tmp/manual` 후 생성된 `index.html`을 브라우저 `file://`로 열어 요약이 보이는지 확인**
- [ ] **Step 5: 커밋** `feat: cli 진입점 추가 (#30)`

---

### Task 7: 문서 갱신 제안

- [ ] **Step 1: `propose-doc-update` 스킬을 따라 제안 작성** — 스펙 "문서 갱신" 절의 항목(ADR-0007 한도 두 개 추가, `repository-structure.md`, `build-and-publish.md`의 명령·종료 코드·payload·`dataVersion`·`related_code`·`verified`). 사용자 승인 전에는 쓰지 않는다.
- [ ] **Step 2: 승인된 문서만 쓰고 커밋** `docs: CLI 구조와 빌드 계약 문서 현행화 (#30)`
