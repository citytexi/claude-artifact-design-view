---
id: build-and-publish
title: 빌드·확인·게시 흐름
category: architecture
status: living
verified: 2026-12-03
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (3, 4.5–4.7, 4.10–4.12), docs/superpowers/specs/2026-12-03-cli-foundation-design.md
related_adr: [ADR-0005, ADR-0006, ADR-0007, ADR-0010, ADR-0011, ADR-0012, ADR-0014]
related_architecture: [repository-structure, data-contract]
related_code: [cli/src/bin.ts main, cli/src/validate.ts validateDesign, cli/src/build.ts buildDesign, cli/src/build.ts buildPayload, cli/src/build.ts DEFAULT_LIMITS, cli/src/diagnostics.ts formatText]
tags: [architecture, build, publish, testing]
---

# 빌드·확인·게시 흐름

> 상시 갱신되는 **구현 가이드**다. 결정 근거는 `../adr/`, 구현 직전 설계는 `../superpowers/specs/`.
> 근거는 파일명 + 심볼명으로만 쓴다. 변동 수치는 적지 않는다.

CLI의 `validate`와 `build`는 `cli/`에 있다. 토큰 참조 검사(#31, #32), 나머지 명령, 갤러리, 게시 절차는 아직 없다. 구현하면 명령 이름과 심볼을 대조하고 `verified`를 갱신한다.

## 전체 흐름

```
design/ (프로젝트 저장소의 원본)
  → validate          스키마 검증, 토큰 참조 해석, 지원하지 않는 노드 타입 보고
  → build             dist/index.html + dist/assets/
  → 아티팩트 게시      같은 slug로 재게시 (design/artifact.json)
  → 댓글 (db)         Claude가 읽어 design/ 수정 → PR → 다시 build·게시
```

원본 수정은 항상 저장소 파일 → PR이다. 뷰어 안에서 편집하지 않는다(ADR-0005).

## CLI 명령

실행 파일 이름은 `design-view`다. 이 이름은 임시이고 #18에서 확정한다.

| 명령 | 하는 일 | 상태 | 관련 ADR |
|---|---|---|---|
| `validate <design-dir> [--json]` | JSON Schema 검증, 지원하지 않는 필드·노드 타입 보고, 폴더 구조 검사. 토큰 참조 해석 검사는 #31, #32에서 더한다 | 구현 | 0001, 0002, 0014 |
| `build <design-dir> [--out <dir>] [--json]` | 검증 후 `<out>/index.html`과 `<out>/assets/` 생성 (아래 단계). `--out` 기본값은 현재 폴더 기준 `dist` | 구현 | 0007, 0014 |
| `layout` | 오토 레이아웃 속성에서 `absoluteBoundingBox`를 결정적으로 계산 | 계획 | 0008 |
| `migrate` | `schemaVersion` 사이 데이터 변환 | 계획 | 0001 |
| `import-figma` | 스킬이 Figma MCP로 받은 데이터를 저장 스키마로 변환 | 계획 | 0009 |

### 출력과 종료 코드

| 종료 코드 | 뜻 |
|---|---|
| 0 | 통과. `validate`는 `OK`, `build`는 만든 경로와 `dataVersion`을 stdout에 쓴다 |
| 1 | 디자인 데이터에 문제가 있다(진단이 하나 이상) |
| 2 | 실행 오류: 잘못된 인자, 템플릿을 읽지 못함, 출력 폴더 거부 등 |

- 진단 하나는 `{file, pointer, message, rule}`이다. `file`은 design 폴더 기준 `/` 구분 경로, `pointer`는 JSON Pointer다.
- 기본 출력은 stderr에 진단마다 `file:pointer: message` 한 줄(포인터가 비면 `file: message`), 끝에 `N errors`(하나면 `1 error`). 순서는 파일, 포인터, 메시지 순이다(`sortDiagnostics`).
- `--json`이면 진단 배열을 stdout에 JSON으로 쓴다. 통과해도 빈 배열을 쓴다.
- design 폴더 안의 `.`으로 시작하는 항목은 어디서나 건너뛴다. 폴더 안의 심볼릭 링크는 `unexpected entry`로 보고한다. 인자로 준 design 폴더 자체는 링크여도 된다.

## `build` 단계

1. 출력 폴더 위치를 검사한다. `design/` 자신이거나 그 안이면, 또는 `design/`이 출력의 `index.html`·`assets/` 안에 있으면 실행 오류로 멈춘다. 비교는 실제 경로(`realpathSync.native`)로 한다.
2. `validate`와 같은 검증. 진단이 있으면 아무것도 쓰지 않는다.
3. payload를 만든다(아래). 키를 정렬한 JSON으로 직렬화하고 `<`는 `\u003c`로 바꿔, 템플릿 `cli/templates/viewer.html`의 `<!--DESIGN_DATA-->` 자리에 `<script type="application/json" id="design-data">`로 넣는다.
4. 한도를 검사한다(`DEFAULT_LIMITS`): HTML 16 MiB, 자산 파일당 32 MiB, 파일 수 256개(`index.html` 포함), 전체 64 MiB. 넘으면 진단(종료 코드 1)으로 멈추고 아무것도 쓰지 않는다. 출력 폴더에 따로 있던 파일과 소유 표시는 세지 않는다.
5. 소유 표시를 확인한다. `<out>/.design-view-build`가 없는데 `index.html`이나 `assets/`가 있으면, 또는 표시가 일반 파일이 아니면 실행 오류로 멈춘다.
6. 기존 `index.html`과 `assets/`를 지우고, 새 `index.html`을 쓰고, `design/assets/`의 자산을 `<out>/assets/` 아래 같은 상대 경로로 복사한 뒤, 소유 표시를 쓴다. 출력 폴더의 다른 파일은 건드리지 않는다.

### payload 계약

뷰어(#7)는 `#design-data`에서 아래 객체를 읽는다(`Payload`, `cli/src/build.ts`).

| 키 | 값 |
|---|---|
| `dataVersion` | 아래 해시 |
| `document` | `document.json` 내용 |
| `screens` | 화면 파일 이름(확장자 뺌) → 화면 내용 |
| `components` | 컴포넌트 파일 이름(확장자 뺌) → 컴포넌트 내용 |
| `tokens` | 토큰 파일 이름(확장자 포함) → 토큰 내용 |
| `resolver` | Resolver 문서, 없으면 `null` |
| `assets` | `design/assets/` 기준 자산 경로 목록(코드 단위 순). 실제 파일은 `<out>/assets/<경로>` |

`dataVersion`은 `dataVersion`을 뺀 payload의 정렬된 JSON에 이어, 자산마다 `경로 + NUL + 파일 바이트`를 경로 순으로 넣은 SHA-256의 앞 16진수 12자다. 데이터나 자산이 하나라도 바뀌면 달라지고, 같은 입력이면 같다.

같은 `dist/`가 로컬 `file://`과 아티팩트에서 똑같이 동작해야 한다(ADR-0007).

## 확인 구조

| 수단 | 언제 | 무엇을 | 관련 ADR |
|---|---|---|---|
| 검증 갤러리 (`gallery/`, `fixtures/`) | 작업 중, 로컬과 미리보기 | 경우별 렌더 결과, 데이터 값, DOM 측정값을 나란히 놓고 통과/실패 표시 | 0012 |
| Playwright (`tests/`) | PR마다 CI | 갤러리와 같은 값 비교 + 스크린샷 회귀 | 0012 |
| 미리보기 아티팩트 | 작업 중 Claude가 게시 | 예시 데이터와 갤러리. 고정 slug, 링크를 PR 본문에 | 0012 |

뷰어 기능 작업의 완료 조건: 해당 fixture 추가, 갤러리 통과, 미리보기 링크.

## 아티팩트 게시

- 프로젝트당 아티팩트 하나. 데이터가 바뀌면 같은 slug로 재게시한다. slug는 `design/artifact.json`에 기록한다(ADR-0010).
- `dist/`를 여러 파일 아티팩트로 게시한다.
- 게시는 Claude 작업 중 MCP로 한다. CI에서는 게시할 수 없다.

## 댓글

- 아티팩트 런타임 `db`에 저장한다. 레코드 필드는 ADR-0006.
- 노드(`screenId` + `nodeId`)에 달고, 다른 `dataVersion`에 달린 댓글은 "이전 버전 댓글"로 표시한다.
- 런타임 기능은 `claude.use()`로 얻으며 `null`일 수 있다. 로컬 HTML에서는 항상 없다. 없으면 UI를 숨기지 않고 "아티팩트에서만 사용 가능"으로 표시한다.
- 댓글 본문은 `textContent`로 넣거나 이스케이프한다. 마크업으로 넣지 않는다.
