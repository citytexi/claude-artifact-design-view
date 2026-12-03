# CLI 1/3 — 패키지 기반, 스키마 검증, build (#30)

상위 이슈 #6. 후속: #31(파일 사이 구조 규칙), #32(토큰 해석 규칙).
관련 문서: ADR-0001, 0002, 0007, 0011, 0012 / `docs/architecture/build-and-publish.md`, `data-contract.md`, `data-schema.md`.

## 의도

다른 프로젝트가 `design/` 폴더를 검증하고 단일 HTML로 묶을 CLI의 골격을 만든다. 이후 단계(#31, #32)와 뷰어(#7), 갤러리(#8)가 기댈 두 가지를 이 단계에서 고정한다.

1. **검증 골격:** 파일 로딩, 스키마 검증, 오류 형식, 종료 코드. #31·#32는 규칙 함수만 더한다.
2. **빌드 결과 형식:** `dist/` 구조와 HTML 안 데이터(payload)의 모양. 뷰어는 이 계약만 보고 만든다.

## 목표

- `validate <design-dir>`: `design/` 폴더 구조 검사 + 파일마다 JSON Schema 검증. 실패하면 모든 오류를 파일·JSON 경로·이유로 출력하고 종료 코드 1.
- `build <design-dir> [--out <dir>]`: `validate`와 같은 검증을 통과하면 `dist/index.html`과 `dist/assets/`를 만든다.
- 같은 입력이면 같은 출력(바이트 단위). `dataVersion`이 같은 데이터면 같다.
- 게시 한도를 넘으면 빌드에서 실패한다.

## 비목표

- 파일 사이 규칙(`data-schema.md`의 1–12): #31, #32.
- 실제 뷰어: #7. 이 단계의 HTML 틀은 임시다.
- npm 배포, 패키지 이름: #18. 이 단계는 `private: true`.
- `layout`, `migrate`, `import-figma`.

## 반목표 (돌아가도 실패인 것)

- 오류를 첫 개만 보여주거나, 스키마 오류를 조용히 걸러 데이터가 통과하는 것.
- 이 저장소 경로에 고정되어 다른 디렉토리·프로젝트에서 깨지는 것(스키마를 상대 경로 `../schema`로 찾는 등).
- 실행 시점·OS·파일 시스템 나열 순서에 따라 출력이 달라지는 것.
- 검증이 네트워크에 기대는 것.

## 제약

- Node 20 이상. 개발 환경은 Node 26에서도 동작해야 한다.
- 스키마 원본은 저장소 최상위 `schema/` 하나다(ADR-0002). 패키지는 복사본을 담지만 원본을 고치지 않는다.
- 키트 스키마는 JSON Schema 2020-12, DTCG 공식 스키마는 draft-07이다. 검증기를 따로 둔다.
- 키트 스키마로 검증하는 파일(`document.json`, `screens/`, `components/`)의 `$schema` 필드는 오류다(스키마가 닫혀 있음). DTCG 파일(`tokens/*.tokens.json`, `tokens/resolver.json`)은 공식 스키마가 `$schema`를 허용하므로 통과한다. 공식 스키마를 따르고 별도 규칙을 더하지 않는다. *(내 판단)*

## 접근 방식

| 방식 | 장점 | 단점 |
|---|---|---|
| **A. TypeScript + `tsc` + Vitest + Ajv (선택)** | 2천 줄이 넘는 노드 정의와 trait 조합을 다루는 #31·#32 규칙 코드의 실수를 타입이 잡는다. `layout`·`migrate`가 같은 타입을 재사용한다. 배포물은 JS라 런타임 의존성이 늘지 않는다 | 컴파일 단계 |
| B. 순수 JS(ESM) + JSDoc + `node:test` | 빌드 단계 없음, 의존성 최소 | 타입 검사가 약해 규칙 코드 실수를 놓친다 |
| C. 스키마에서 타입 생성 + A | 스키마와 타입이 늘 같다 | `unevaluatedProperties`·trait 조합의 생성 결과가 부정확할 수 있고 의존성이 는다 |

사용자가 A를 골랐다. 이유: 정확성(타입 검사)과 확장성(후속 명령의 타입 재사용).

## 설계

### 저장소 배치

```
package.json            # npm workspaces 루트(private). workspaces: ["cli"]
package-lock.json       # 의존성 고정 (루트 하나)
cli/
  package.json          # private, type: module, bin: { "design-view": "dist/bin.js" }, engines node>=20
  tsconfig.json
  src/
    bin.ts              # 진입점: util.parseArgs로 명령 분기, 종료 코드
    load.ts             # design/ 폴더 읽기 → DesignSource
    schemas.ts          # Ajv 2020 + Ajv draft-07 등록, 파일 종류별 검증 함수
    validate.ts         # 구조 검사 + 스키마 검사 → Diagnostic[]; 규칙 함수 목록(#31·#32가 추가)
    diagnostics.ts      # Diagnostic 타입, 출력 형식
    build.ts            # payload 구성, dataVersion, HTML 생성, 자산 복사, 한도 검사
    canonical.ts        # 키 정렬 JSON 직렬화
  templates/viewer.html # 임시 HTML 틀
  scripts/copy-schema.mjs # 빌드 때 ../schema → cli/schema 복사
  schema/               # (생성물, git 무시) 패키지에 포함되는 스키마 복사본
  test/
    fixtures/           # CLI 테스트용 작은 design/ 폴더들 (갤러리용 최상위 fixtures/와 별개)
    *.test.ts
```

- 최상위 디렉토리 추가: 루트 `package.json`, `package-lock.json`, `cli/`. 뒤에 `viewer/`, `gallery/`도 같은 workspaces에 들어간다.
- 스키마 위치: 실행 중 `import.meta.url` 기준 `../schema`(= 패키지 안 `cli/schema/`)에서 읽는다. 저장소 최상위 경로에 기대지 않는다. `npm run build`가 `copy-schema` → `tsc` 순서로 돈다. 테스트도 이 복사본으로 돈다(배포 형태 그대로 검증).
- 실행: 저장소에서 `npm run build -w cli` 후 `node cli/dist/bin.js validate <dir>` 또는 `npx design-view validate <dir>`(workspace bin). 명령 이름 `design-view`는 임시이고 #18에서 패키지 이름과 함께 확정한다.

### 의존성

- 런타임: `ajv`(2020·draft-07 둘 다 이 패키지에 있음), `ajv-formats`(DTCG 스키마가 `uri-reference`, `json-pointer-uri-fragment` format을 쓴다).
- 개발: `typescript`, `vitest`, `@types/node`.
- 명령 파싱은 `node:util`의 `parseArgs`. 그 밖의 런타임 의존성은 넣지 않는다.

### `design/` 폴더 구조 검사 (load + validate)

허용하는 항목:

| 경로 | 필수 | 스키마 |
|---|---|---|
| `document.json` | 예 | `document.schema.json` |
| `screens/*.json` | 아니요 | `screen.schema.json` |
| `components/*.json` | 아니요 | `component.schema.json` |
| `tokens/*.tokens.json` | 아니요 | DTCG `format.json` |
| `tokens/resolver.json` | 아니요 | DTCG `resolver.json` |
| `assets/**` | 아니요 | 없음(파일 존재만) |
| `artifact.json` | 아니요 | 이 단계에서는 검사하지 않고 payload에도 넣지 않는다 (#16에서 형식 확정) |

- 이 밖의 파일·디렉토리는 오류(`unexpected entry`). 조용히 무시하지 않는다.
- 예외: `design/` 아래 어디서든(`assets/` 안 포함) 이름이 `.`으로 시작하는 파일과 디렉토리(`.DS_Store`, `._a.png`, `.git/`)는 건너뛴다. 나열·검증·payload `assets`·`dataVersion`·복사 어디에도 들어가지 않는다. *(내 판단: OS·편집기가 만드는 파일 때문에 검증이 깨지거나 출력이 OS마다 달라지지 않게)*
- `screens/`·`components/` 파일 이름은 `document.schema.json`의 `fileId` 패턴(`^[a-z0-9]+(-[a-z0-9]+)*$`)을 따라야 한다. 아니면 오류.
- JSON 파싱 실패는 그 파일의 오류로 보고하고 다른 파일 검증은 계속한다.
- 파일 나열은 항상 이름순 정렬(코드 단위 순). 파일 시스템 순서에 기대지 않는다.
- 토큰이 있는데 `resolver.json`이 없어도 이 단계에서는 오류가 아니다. 토큰·Resolver 사이 규칙은 #32가 정한다. *(내 판단)*

### 스키마 검증

- `Ajv2020`에 키트 스키마 4개를, `Ajv`(draft-07)에 `schema/vendor/dtcg/2025.10/` 아래 모든 파일을 등록한다(`$id`로 해석). 둘 다 `allErrors: true`, `strict` 설정은 스키마가 오류 없이 컴파일되는 선에서 기본값 유지.
- 오류 정리: Ajv는 `if/then` 분기에서 `"must match \"then\" schema"` 같은 감싼 오류를 함께 낸다. 이런 `if` 키워드 오류는 실제 원인 오류가 같은 경로 아래 있을 때만 빼고, 그 밖의 오류는 하나도 버리지 않는다.
- `unevaluatedProperties` 오류는 이유에 필드 이름을 넣는다(`unsupported field "rotation"`). 지원하지 않는 노드 타입은 `type` 경로의 enum 오류로 나온다(`unsupported node type "SECTION"`).

### Diagnostic과 출력

```ts
interface Diagnostic {
  file: string;     // design-dir 기준 상대 경로, '/' 구분 (예: screens/home.json)
  pointer: string;  // JSON Pointer (예: /children/0/type). 파일 단위 오류면 ''
  message: string;  // 사람이 읽는 이유
  rule: string;     // 'schema' | 'structure' | 'json' | 'limit' ... (#31·#32가 규칙 id 추가)
}
```

- 출력(표준 오류): 한 줄에 하나, `file:pointer: message`. pointer가 비면 `file: message`. 파일·pointer 순 정렬. 마지막 줄에 `N errors`.
- `--json` 옵션: `Diagnostic[]`을 표준 출력에 JSON으로. Claude·CI가 파싱한다.
- 종료 코드: 0 통과, 1 검증 실패(또는 한도 초과), 2 사용법 오류·입력 폴더 없음 같은 실행 오류.

### 규칙 확장 지점

```ts
type Rule = (src: ValidSource) => Diagnostic[];
```

`validate.ts`는 구조·스키마 검사를 모두 통과한 데이터에만 규칙 목록을 돌린다(스키마가 틀린 데이터에서 규칙이 엉뚱한 오류를 내지 않게). 이 단계의 목록은 비어 있다. #31·#32가 여기에 더한다.

### build

1. 검증. 오류가 하나라도 있으면 `validate`와 같은 형식으로 출력하고 종료 코드 1, 아무것도 쓰지 않는다.
2. payload 구성 (뷰어와의 계약):

```jsonc
{
  "dataVersion": "3f9a1c0b7e2d",       // 아래 4
  "document": { ... },                 // document.json 그대로
  "screens": { "<fileId>": { ... } },   // 키는 파일 id, 이름순
  "components": { "<fileId>": { ... } },
  "tokens": { "<file>.tokens.json": { ... } }, // 키는 tokens/ 기준 파일 이름
  "resolver": { ... } | null,
  "assets": ["fonts/x.woff2", "img/a.png"]     // assets/ 기준 상대 경로, 이름순
}
```

   데이터 값은 원본 그대로 넣는다. 변환·기본값 채우기를 하지 않는다.
3. HTML: `templates/viewer.html`의 자리표시자 `<!--DESIGN_DATA-->`를 `<script type="application/json" id="design-data">…</script>`로 바꾼다. 직렬화는 키 정렬 JSON이고 `<`를 `<`로 바꾼다. 자리표시자가 정확히 하나가 아니면 실행 오류. 이미지는 뷰어가 `assets/<imageRef>`로 연다.
4. `dataVersion`: payload에서 `dataVersion`을 뺀 키 정렬 JSON(UTF-8)과, 자산마다 `경로\0바이트`를 이름순으로 이어 SHA-256을 만들고 16진수 앞 12자를 쓴다.
5. 출력 폴더(`--out`, 기본은 현재 디렉토리의 `dist`): `index.html`과 `assets/`만 지우고 새로 쓴다. 그 밖의 파일은 건드리지 않는다. `--out`이 `design-dir` 안이면 실행 오류. *(내 판단: 사용자 파일을 지우지 않게)*
6. 한도: 아래 중 하나라도 넘으면 넘은 것마다 `limit` 오류를 내고 종료 코드 1. 검사는 쓰기 전에 하고, 초과하면 아무것도 쓰지 않는다. 한도 값은 상수 하나에 모으고 테스트에서 주입할 수 있게 한다.
   - `index.html` 16 MiB 초과 (ADR-0007)
   - 자산 하나 32 MiB 초과 (ADR-0007)
   - `dist/` 전체 파일 수 256개 초과 *(추가, 내 판단)*
   - `dist/` 전체 크기 64 MiB 초과 *(추가, 내 판단)*

   뒤의 두 개는 여러 파일 아티팩트 게시 한 번의 한도다. 이것을 검사하지 않으면 빌드는 통과하고 게시에서 실패한다. ADR-0007이 막으려던 경우다. MiB = 1024×1024 바이트. ADR-0007과 `build-and-publish.md`에 이 두 한도를 더하자고 제안한다.

### 임시 HTML 틀

`templates/viewer.html`: 외부 리소스 없는 HTML 한 장. 스크립트가 `#design-data`를 읽어 문서 이름, `dataVersion`, 페이지별 화면 수, 컴포넌트 수, 토큰 파일 수, 자산 수를 `textContent`로 보여준다. "임시 뷰어 — #7에서 교체" 문구를 표시한다. `file://`에서 그대로 열린다.

### 테스트 (Vitest)

- 통과: 최소 유효 폴더(문서 + 화면 하나 + 컴포넌트 하나 + 토큰 + resolver + 자산 하나).
- 통과: 토큰 파일의 `$schema`, `assets/` 안과 최상위의 숨김 파일(payload·`dataVersion`에 들어가지 않음도 확인).
- 실패, 경우마다 Diagnostic의 file·pointer·rule 확인: 문서 없음, JSON 파싱 오류, 알 수 없는 파일, 잘못된 파일 이름, 화면 파일의 `$schema`, 지원하지 않는 노드 타입, 닫힌 필드 위반(`rotation`), DTCG 토큰 오류, resolver 오류, 오류 여러 개가 모두 보고됨.
- build: payload 모양, `</script>`가 든 문자열이 이스케이프됨, 같은 입력 두 번 빌드 시 바이트 동일, 자산 바이트가 바뀌면 `dataVersion`이 바뀜, 자산 복사, 한도 네 가지 각각 초과(작은 한도를 주입해 확인), 실패 시 출력 폴더를 건드리지 않음.
- 진입점: 종료 코드 0/1/2, `--json` 출력.
- CLI 실행 테스트는 `tsc` 결과(`dist/bin.js`)를 하위 프로세스로 돌린다.

CI(GitHub Actions)는 #9 범위다. 이 단계는 로컬 `npm test`로 확인한다.

### 문서 갱신 (propose-doc-update로 제안)

- `repository-structure.md`: 루트 `package.json`, `cli/` 실제 구조, `verified`.
- ADR-0007: 게시 한도에 파일 수 256개, 전체 64 MiB 추가.
- `build-and-publish.md`: 한도 네 가지, 명령 사용법, 종료 코드, payload 계약, `dataVersion` 계산, `related_code`, `verified`.
- `.gitignore`: `node_modules/`, `cli/dist/`, `cli/schema/`, 테스트 산출물.

## 빌더에게 맡기는 것

- 모듈 내부 구조와 함수 이름(위 파일 배치는 출발점).
- 오류 메시지 문구(형식은 위를 따른다).
- 임시 HTML의 모양.
