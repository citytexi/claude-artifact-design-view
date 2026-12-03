# CLI 3/3 — validate 토큰 해석 규칙 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** DTCG Resolver 2025.10의 지원 범위를 해석하는 모듈과 토큰 규칙 7개(`token-unsupported`, `resolver`, `token-path`, `token-type`, `token-alias`, `token-binding`, `token-value`)를 `validate`에 더한다 (#32).

**Architecture:** `tokens.ts`가 토큰 파일을 평탄화하고 Resolver를 펼쳐 컨텍스트 조합별 병합 맵을 만든다(진단 대신 문제 목록 반환, `ValidSource`별 캐시). `bindings.ts`가 화면·컴포넌트의 모든 바인딩을 원래 값과 함께 모은다. `token-rules.ts`가 둘을 읽어 진단을 만들고 `rules`에 등록된다.

**Tech Stack:** TypeScript(ESM), Vitest, Ajv(draft-07 DTCG 검증기 재사용). 새 의존성 없음.

**Spec:** `docs/superpowers/specs/2026-12-03-validate-token-rules-design.md` — 구현자는 이 계획과 함께 반드시 읽는다. 표(지원 범위, 규칙 표, 기대 타입, 허용 타입, 원래 값 위치, 비교 방법)의 값은 스펙이 단일 출처다.

## Global Constraints

- 규칙 시그니처: `(src: ValidSource) => Diagnostic[]`. 로드·스키마 오류가 없을 때만 돈다(`cli/src/validate.ts`).
- 포인터는 `pointer(base, ...segments)`(`cli/src/model.ts`)로 만든다. 토큰 이름의 `~`·`/`가 이스케이프되어야 한다.
- 토큰 파일의 `file`은 `tokens/<name>.tokens.json`. Resolver `$ref` 파일 경로는 `tokens/` 기준(`base.tokens.json` → `tokens/base.tokens.json`).
- 조합 순서: `resolutionOrder`의 modifier 순, modifier 안에서는 `contexts` 키 순. 조합 표기: `theme=dark, size=large`(`, ` 구분).
- 조합에 따라 다른 문제: 처음 실패한 조합을 메시지 끝에 ` (<조합 표기>)`로 붙이고 한 번만 보고. 검사한 모든 조합에서 실패하면 붙이지 않는다.
- 비교 허용 오차: 색 채널·alpha `1/510`, 숫자 `1e-6`.
- 차단 순서: `token-unsupported`·`resolver`·`token-path` 중 하나라도 있으면 `token-alias`·`token-binding`·`token-value`는 빈 배열. `token-type`은 항상 돈다.
- payload(`cli/src/build.ts`)는 바꾸지 않는다.
- 타입은 규칙이 읽는 필드만 손으로 쓴다(ADR-0014).
- 커밋은 Conventional Commits, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **`tokens/` 밖을 가리키는 `$ref`** — `../x.tokens.json`, `/abs.json`, `https://…`, `sub/x.tokens.json`은 파일 시스템을 읽지 말고 `token-unsupported`. Task 3 테스트로 고정.
2. **토큰 이름에 `/`·`~`** — DTCG 이름 패턴이 허용한다. 진단 포인터가 `~1`·`~0`으로 이스케이프되어야 한다. Task 2 테스트.
3. **깨진 토큰을 참조하는 바인딩** — 대상이 순환·미해석이면 `token-alias`만 보고하고 `token-binding`은 조용하다. Task 6 테스트.
4. **텍스트 키 바인딩이 `style` 없는 노드에** — 원래 값이 없으므로 `token-value` "원래 값 없음". 기본값으로 채우지 않는다. Task 7 테스트.
5. **같은 파일이 여러 set·컨텍스트에 들어감** — 한 조합 안에서 같은 파일이 두 번 병합돼도 자기 자신과 `token-path` 충돌을 내지 않는다. Task 4 테스트.

---

### Task 1: 토큰 fixture와 모델 타입

**Files:**
- Create: `cli/test/fixtures/tokens/` (document.json, screens/home.json, components/card.json, tokens/base.tokens.json, tokens/light.tokens.json, tokens/dark.tokens.json, tokens/resolver.json)
- Modify: `cli/src/model.ts`
- Test: `cli/test/token-rules.test.ts` (새 파일)

**Interfaces:**
- Produces (`model.ts`):
  - `type TokenType = 'color'|'dimension'|'fontFamily'|'fontWeight'|'duration'|'cubicBezier'|'number'|'strokeStyle'|'border'|'transition'|'shadow'|'gradient'|'typography'`
  - `interface DtcgGroup { $type?: TokenType; $extends?: string; $root?: unknown; [name: string]: unknown }`, `interface DtcgToken { $value?: unknown; $type?: TokenType; $ref?: string }`
  - `interface ResolverRef { $ref: string }`, `interface ResolverData { sets?: Record<string, { sources: unknown[] }>; modifiers?: Record<string, { contexts: Record<string, unknown[]>; default?: string }>; resolutionOrder: unknown[] }`
  - `ValidSource.tokens: Array<{ file: string; data: DtcgGroup }>`, `ValidSource.resolver: { file: string; data: ResolverData } | null`
  - `type BoundVariables = Record<string, string>`; `boundVariables?: BoundVariables` on `BaseNode`, `Paint`, gradient stop, `Effect`, `TypeStyle`, `TypeStyleOverride`, `ComponentProperty`.
  - `Paint` gains `color?: Rgba`, `gradientStops?: Array<{ position: number; color: Rgba; boundVariables?: BoundVariables }>`. `Rgba = { r: number; g: number; b: number; a: number }`.
  - `Effect = { type: 'DROP_SHADOW'|'INNER_SHADOW'|'LAYER_BLUR'|'BACKGROUND_BLUR'; color?: Rgba; offset?: { x: number; y: number }; radius: number; spread?: number; boundVariables?: BoundVariables }`.
  - `TypeStyle` with `fontFamily`, `fontStyle?`, `fontWeight`, `fontSize`, `letterSpacing`, `lineHeightPx`, `paragraphSpacing?`, `paragraphIndent?`, `boundVariables?`; `TypeStyleOverride` = `Partial<TypeStyle> & { fills?: Paint[] }`.
  - On `BaseNode`: `absoluteBoundingBox: { x; y; width; height }`, `opacity?`, `effects?: Effect[]`, and optional numeric `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `itemSpacing`, `counterAxisSpacing`, `paddingLeft/Right/Top/Bottom`, `cornerRadius`, `rectangleCornerRadii?: [number, number, number, number]`, `strokeWeight`, `individualStrokeWeights?: { top; right; bottom; left }`. `TextNode.style: TypeStyle`.

- [ ] **Step 1: Write the fixture.** Requirements from the spec "테스트": `theme` modifier (`light`, `dark`, `default: "light"`), `base` set with `base.tokens.json`, `resolutionOrder: [#/sets/base, #/modifiers/theme]`. Must contain: group `$type` inheritance (e.g. `space` group `$type: dimension`), an alias chain of length ≥2 (`color.surface` → `color.brand` → literal per theme), a composite token with an inner alias (a `shadow` whose `color` is `{color.shadow}`), and bindings at all five sites — node (`width`, `itemSpacing`, `cornerRadius`, `topLeftRadius`, `strokeTopWeight`, `opacity`), TEXT `style` (`fontFamily`, `fontWeight` as string token like `"semi-bold"`, `fontSize`, `lineHeight`), `styleOverrideTable` entry, SOLID Paint and gradient stop `color`, shadow Effect (`color`, `radius`, `spread`, `offsetX`, `offsetY`). Every original value equals the `light` resolved value. Use px dimensions and `srgb` colors. The fixture must pass schema and every structure rule.

- [ ] **Step 2: Write the test** `fixture passes every structure rule and every token rule` in `token-rules.test.ts`: `validateDesign(fixturePath('tokens')).diagnostics` equals `[]` (default `rules`). Add a `variant(tmpName, file, edit)` helper copying `tokens` (same shape as `structure.test.ts`).

- [ ] **Step 3: Run** `npm test -w cli -- token-rules` — expected PASS (no token rules yet; proves fixture valid). Run `npx tsc -p cli --noEmit` — expected no errors after `model.ts` changes.

- [ ] **Step 4: Commit** `test: 토큰 규칙 fixture와 바인딩·토큰 모델 타입 (#32)`.

---

### Task 2: 토큰 파일 평탄화와 `token-type`(규칙 10)

**Files:**
- Create: `cli/src/tokens.ts`, `cli/src/token-rules.ts`
- Modify: `cli/src/schemas.ts`
- Test: `cli/test/tokens.test.ts`, `cli/test/token-rules.test.ts`

**Interfaces:**
- Produces (`tokens.ts`):
  - `interface FlatToken { path: string; file: string; pointer: string; value: unknown; type: TokenType | undefined }` — `path` dot-joined names, `pointer` of the token object in its file, `type` = own `$type` or nearest ancestor group's (same file only).
  - `interface TokenProblem { rule: 'token-unsupported'|'resolver'|'token-path'|'token-alias'; file: string; pointer: string; message: string }`
  - `function flattenTokens(file: string, data: DtcgGroup): { tokens: FlatToken[]; problems: TokenProblem[] }` — reports `token-unsupported` for token `$ref`, `{ "$ref": … }` objects anywhere inside `$value`, group `$extends`, `$root`. A token with `$ref` is not emitted.
- Produces (`schemas.ts`): `function validateDtcgToken(token: unknown): Array<{ pointer: string; message: string }>` — the DTCG `format/token.json` validator with `cleanErrors`; lazily creates its Ajv instance from the same schema dir as `createSchemaValidator`.
- Produces (`token-rules.ts`): `tokenTypeRule: ValidationRule` (`rule: 'token-type'`), `tokenRules: ValidationRule[]`.

- [ ] **Step 1: Write failing tests.**
  - `tokens.test.ts` `flattenTokens`: inherited type (`{ space: { $type: 'dimension', sm: { $value: … } } }` → `{ path: 'space.sm', pointer: '/space/sm', type: 'dimension' }`); own type overrides group; name `a/b~c` → pointer `/a~1b~0c`; each of `$ref`, inner `{ $ref }`, `$extends`, `$root` → one `token-unsupported` problem at its pointer.
  - `token-rules.test.ts` `10. inherited $type`: variant setting `space.sm.$value` to `"12px"` under the inherited `dimension` → `[{ file: 'tokens/base.tokens.json', pointer: '/space/sm/$value', rule: 'token-type' }]` (pointer from Ajv, prefixed). A token with no `$type` anywhere and a non-alias value → one `token-type` at the token pointer, message `token has no $type`. An untyped alias token → no diagnostic.

- [ ] **Step 2: Run** `npm test -w cli -- tokens token-rules` — expected FAIL (module not found).

- [ ] **Step 3: Implement** `flattenTokens`, `validateDtcgToken`, `tokenTypeRule`. Only tokens whose own `$type` is absent and inherited type is present are re-validated (a copy with `$type` set); tokens with their own `$type` were already validated by the file schema. Register `rules = [...structureRules, ...tokenRules]` in `validate.ts`.

- [ ] **Step 4: Run** `npm test -w cli` — expected all PASS, including `references`/`valid` fixtures unchanged.

- [ ] **Step 5: Commit** `feat: 토큰 평탄화와 상속 $type 검사 (#32)`.

---

### Task 3: Resolver 펼치기와 `token-unsupported`·`resolver`

**Files:**
- Modify: `cli/src/tokens.ts`, `cli/src/token-rules.ts`
- Test: `cli/test/tokens.test.ts`, `cli/test/token-rules.test.ts`

**Interfaces:**
- Produces (`tokens.ts`):
  - `interface Combination { context: Array<[modifier: string, ctx: string]>; label: string; files: string[]; tokens: Map<string, FlatToken> }` — `files` in merge order (may repeat), `tokens` filled in Task 4.
  - `interface Resolution { tokensByFile: Map<string, FlatToken[]>; combinations: Combination[]; defaultIndex: number; problems: TokenProblem[]; blocked: boolean }` — `blocked` true when any `token-unsupported`/`resolver`/`token-path` problem exists.
  - `function resolveTokens(src: ValidSource): Resolution` — cached per `src` in a `WeakMap`.
- Produces (`token-rules.ts`): `tokenUnsupportedRule`, `resolverRule` — each returns `resolveTokens(src).problems` filtered by its rule.

- [ ] **Step 1: Write failing tests** in `token-rules.test.ts`, one per case, asserting `{file, pointer, rule}`:
  - `token-unsupported` at `tokens/resolver.json`: inline token source in a set (`/sets/base/sources/1`); inline set in `resolutionOrder` (`/resolutionOrder/0`); `$ref` `../x.tokens.json`, `https://e.com/a.json`, `sub/x.tokens.json`, `#/sets/base/sources` — each at its `…/$ref`.
  - `resolver`: tokens present but no `resolver.json` → `{ file: 'tokens/resolver.json', pointer: '' }`; missing file ref; `#/sets/nope`; `#/modifiers/nope`; set cycle (`a` → `#/sets/b` → `#/sets/a`, reported once at the ref that closes it); modifier twice in `resolutionOrder`; missing `default` (`/modifiers/theme`); `default` not a context key (`/modifiers/theme/default`); token file used only by a set not in `resolutionOrder` → `{ file: 'tokens/<that>.tokens.json', pointer: '' }`.
  - No token files and no resolver → both rules `[]`.
  - Combinations: in `tokens.test.ts`, a resolver with `theme` (light, dark) and `size` (sm, lg) in that `resolutionOrder` order gives labels `['theme=light, size=sm', 'theme=light, size=lg', 'theme=dark, size=sm', 'theme=dark, size=lg']` and `defaultIndex` of the defaults.

- [ ] **Step 2: Run** `npm test -w cli -- tokens token-rules` — expected FAIL.

- [ ] **Step 3: Implement** in `resolveTokens`: flatten every token file (Task 2), expand every set and modifier context (reached or not) to file lists, build combinations from the reached modifiers, mark used files from reached sets/contexts only. A `$ref` is a file ref when it matches `^[a-z0-9]+(-[a-z0-9]+)*\.tokens\.json$`; `#/sets/<name>` / `#/modifiers/<name>` with exactly one segment are internal refs (unescape `~1`/`~0`); anything else is `token-unsupported`.

- [ ] **Step 4: Run** `npm test -w cli` — expected all PASS.

- [ ] **Step 5: Commit** `feat: Resolver 펼치기와 resolver·token-unsupported 규칙 (#32)`.

---

### Task 4: 병합, `token-path`, 별칭 해석과 `token-alias`

**Files:**
- Modify: `cli/src/tokens.ts`, `cli/src/token-rules.ts`
- Test: `cli/test/tokens.test.ts`, `cli/test/token-rules.test.ts`

**Interfaces:**
- Produces (`tokens.ts`):
  - `type Resolved = { ok: true; token: FlatToken; type: TokenType; value: unknown } | { ok: false; reason: 'missing' | 'cycle' | 'untyped' }` — `value` has every alias (whole and inner) replaced by its resolved value; `type` of an untyped alias token is its target's.
  - `function resolveRef(c: Combination, ref: string): Resolved` — `ref` is `{a.b}`.
  - `function aliasSites(t: FlatToken): Array<{ pointer: string; ref: string; expected: TokenType }>` — pointer inside the token file; `expected` from the spec table "별칭 자리의 기대 타입" (whole-value alias → token's own effective type, or none if untyped).
- Produces (`token-rules.ts`): `tokenPathRule` (problems with `rule: 'token-path'`), `tokenAliasRule` (`rule: 'token-alias'`).

- [ ] **Step 1: Write failing tests.**
  - `tokens.test.ts`: merge override — `dark` combination resolves `{color.brand}` to the dark value; chain `{color.surface}` → `{color.brand}` resolves; cycle `a: {b}`, `b: {a}` → `reason: 'cycle'`; `aliasSites` on a shadow token returns `{ pointer: '/shadow/card/$value/color', ref: '{color.shadow}', expected: 'color' }`, on a shadow array item whole alias → `expected: 'shadow'`.
  - `token-rules.test.ts`:
    - `token-path`: `dark.tokens.json` adds `color.brand.hover` while base has token `color.brand` → one diagnostic at `dark.tokens.json` `/color/brand/hover`.
    - Same file listed in a set and in a context → no `token-path` (Review Focus 5).
    - `token-alias` missing only in dark: `dark.tokens.json` token aliasing `{color.nope}` defined in light only → message ends ` (theme=dark)`; missing in every combination → no suffix; cycle → message contains `cycle`; target type mismatch (shadow `color` → a `dimension` token) → `token-alias`.
    - Shadowed definition: base `color.bg: "{color.nope}"`, overridden in both light and dark → still one `token-alias` at base's pointer.
    - Any `token-unsupported` present → `tokenAliasRule` returns `[]`.

- [ ] **Step 2: Run** `npm test -w cli -- tokens token-rules` — expected FAIL.

- [ ] **Step 3: Implement.** Fill `Combination.tokens` by merging `files` in order (later wins); detect a path that is a token in one merged file and a prefix of a token path in another (not the same file). Alias checks run over every `FlatToken` of every file in the combination, resolved against that combination's map, deduped by `(file, pointer, message-without-suffix)` across combinations; checked combinations for a definition are those whose `files` include its file.

- [ ] **Step 4: Run** `npm test -w cli` — expected all PASS, `tokens` fixture still `[]`.

- [ ] **Step 5: Commit** `feat: 토큰 병합과 별칭 해석, token-path·token-alias 규칙 (#32)`.

---

### Task 5: 바인딩 수집

**Files:**
- Create: `cli/src/bindings.ts`
- Test: `cli/test/bindings.test.ts`

**Interfaces:**
- Consumes: `walkNodes`, `pointer` (`model.ts`).
- Produces (`bindings.ts`):
  - `interface Binding { file: string; pointer: string; key: string; ref: string; allowed: TokenType[] | null; original: { found: true; value: unknown } | { found: false } }` — `pointer` is `…/boundVariables/<key>`; `allowed` from the spec table "규칙 8" (`null` for `fontStyle`, `characters`, `visible`, `componentProperties` `value`); `original` from the spec table "원래 값 위치".
  - `function collectBindings(src: ValidSource): Binding[]` — sites: node, `style`, `styleOverrideTable[n]` (fallback to node `style` for the original), each Paint in `fills`/`strokes`/`styleOverrideTable[n].fills`, each gradient stop, each Effect, each `componentProperties[n]`. Order: `walkNodes` order, then pointer order.

- [ ] **Step 1: Write failing tests** on the `tokens` fixture: count of bindings equals the fixture's; spot checks — node `width` → original `absoluteBoundingBox.width`; `topLeftRadius` → `rectangleCornerRadii[0]`; `strokeTopWeight` → `individualStrokeWeights.top`; style `lineHeight` → `lineHeightPx` with `allowed: ['dimension']`; override entry without `fontSize` → original from node `style`; effect `offsetY` → `offset.y`; gradient stop pointer `/…/fills/0/gradientStops/1/boundVariables/color`; `componentProperties` binding → `allowed: null`; node `opacity` absent → `original.found === false`.

- [ ] **Step 2: Run** `npm test -w cli -- bindings` — expected FAIL.

- [ ] **Step 3: Implement** `collectBindings`.

- [ ] **Step 4: Run** `npm test -w cli -- bindings` — expected PASS.

- [ ] **Step 5: Commit** `feat: 화면·컴포넌트의 토큰 바인딩 수집 (#32)`.

---

### Task 6: `token-binding`(규칙 8)

**Files:**
- Modify: `cli/src/token-rules.ts`
- Test: `cli/test/token-rules.test.ts`

**Interfaces:**
- Consumes: `collectBindings`, `resolveTokens`, `resolveRef`.
- Produces: `tokenBindingRule` (`rule: 'token-binding'`).

- [ ] **Step 1: Write failing tests**, each asserting `{file, pointer, rule}` at `…/boundVariables/<key>`:
  - ref missing in every combination (no suffix); ref present only in `light.tokens.json` → suffix ` (theme=dark)`.
  - Paint `color` bound to a `dimension` token; `lineHeight` bound to a `number` token; `opacity` bound to a `dimension` token.
  - `fontStyle` bound (any token) → message names the key as having no DTCG type.
  - Binding to a token in a cycle → `tokenBindingRule` returns `[]` (Review Focus 3; the cycle is `token-alias`'s).
  - Bindings with no token files at all → `token-binding` "not found".
  - `resolution.blocked` → `[]`.

- [ ] **Step 2: Run** `npm test -w cli -- token-rules` — expected FAIL.

- [ ] **Step 3: Implement.** A binding is skipped when its target, in a given combination, is a token reported by `token-alias`/`token-type` (resolve to `cycle`/`untyped`, or the resolved token has its own alias problems).

- [ ] **Step 4: Run** `npm test -w cli` — expected all PASS.

- [ ] **Step 5: Commit** `feat: 바인딩 참조와 위치별 $type 검사 (#32)`.

---

### Task 7: `token-value`(규칙 9)

**Files:**
- Modify: `cli/src/token-rules.ts`
- Test: `cli/test/token-rules.test.ts`

**Interfaces:**
- Produces (`token-rules.ts`): `tokenValueRule` (`rule: 'token-value'`); exported helper `compareTokenValue(type: TokenType, resolved: unknown, original: unknown): { equal: boolean } | { uncomparable: string }`.

- [ ] **Step 1: Write failing tests.**
  - `compareTokenValue` unit cases: srgb `[0, 0.4, 1]` vs `{ r: 0, g: 0.401, b: 1, a: 1 }` equal (within 1/510); vs `g: 0.41` not equal; alpha missing = 1; `colorSpace: 'display-p3'` → uncomparable; component `'none'` → uncomparable; `{ value: 1, unit: 'rem' }` → uncomparable; `fontWeight: 'semi-bold'` vs `600` equal; `fontFamily: ['Inter', 'sans-serif']` vs `'Inter'` equal; number within `1e-6` equal.
  - Rule cases on the fixture, at the binding pointer: node `width` changed to differ → message contains both values and `(default context theme=light)`; bound `opacity` removed from the node → "original value missing" (Review Focus 4 also: a `fontSize` binding on a RECTANGLE's node `boundVariables` → original missing); `lineHeight` bound to `rem` token → uncomparable; a binding that fails `token-binding` (wrong type) → no `token-value`.
  - Changing only the `dark` value of a bound token → no `token-value` (only default context compared).

- [ ] **Step 2: Run** `npm test -w cli -- token-rules` — expected FAIL.

- [ ] **Step 3: Implement** using `resolution.combinations[resolution.defaultIndex]`; skip bindings that `token-binding` reports (missing, wrong type, `allowed === null`). The fontWeight name table and tolerances are in the spec "비교 방법".

- [ ] **Step 4: Run** `npm test -w cli` — expected all PASS; fixture still `[]`.

- [ ] **Step 5: Commit** `feat: 바인딩 원래 값과 기본 컨텍스트 해석값 비교 (#32)`.

---

### Task 8: 등록 확인과 문서

**Files:**
- Modify: `docs/architecture/data-schema.md`, `cli/test/token-rules.test.ts`
- Also per `propose-doc-update` skill: `docs/architecture/repository-structure.md` if it lists `cli/src` files.

- [ ] **Step 1: Test** `token rules are registered as default rules`: every member of `tokenRules` is in `rules`, `tokenRules` has 7 entries in the order `token-unsupported, resolver, token-path, token-type, token-alias, token-binding, token-value`. `references` and `valid` fixtures pass the default `rules` with `[]`.

- [ ] **Step 2: Run** `npm test -w cli` — expected all PASS.

- [ ] **Step 3: Update `data-schema.md`** "스키마 밖에서 `validate`가 검사할 것": add `(token-binding)`, `(token-value)`, `(token-type)` to items 8, 9, 10; add items for `token-unsupported`, `resolver`, `token-path`, `token-alias`; add "지원 범위", blocked binding keys, `lineHeight` dimension-only, and comparison rules under "토큰과 Resolver". Update the `related_code` front matter with `cli/src/token-rules.ts tokenRules`. Follow `propose-doc-update`: propose the ADR for "DTCG 부분 지원" to the user; write it only if accepted.

- [ ] **Step 4: Commit** `docs: 토큰 규칙의 rule 값과 지원 범위 문서화 (#32)`.
