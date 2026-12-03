---
id: build-and-publish
title: 빌드·확인·게시 흐름
category: architecture
status: living
verified:
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (3, 4.5–4.7, 4.10–4.12)
related_adr: [ADR-0005, ADR-0006, ADR-0007, ADR-0010, ADR-0011, ADR-0012]
related_architecture: [repository-structure, data-contract]
related_code:
tags: [architecture, build, publish, testing]
---

# 빌드·확인·게시 흐름

> 상시 갱신되는 **구현 가이드**다. 결정 근거는 `../adr/`, 구현 직전 설계는 `../superpowers/specs/`.
> 근거는 파일명 + 심볼명으로만 쓴다. 변동 수치는 적지 않는다.

구현 전: CLI, 갤러리, 게시 절차가 아직 없다. 구현하면 명령 이름과 심볼을 대조하고 `verified`를 채운다.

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

| 명령 | 하는 일 | 관련 ADR |
|---|---|---|
| `validate <design-dir>` | JSON Schema 검증, 토큰 참조 해석 검사, 지원하지 않는 노드 타입 보고. 실패하면 파일·경로·이유를 출력하고 0이 아닌 코드로 끝난다 | 0001, 0002 |
| `build <design-dir>` | 검증 후 `dist/index.html` 생성 (아래 단계) | 0007 |
| `layout` | 오토 레이아웃 속성에서 `absoluteBoundingBox`를 결정적으로 계산 | 0008 |
| `migrate` | `schemaVersion` 사이 데이터 변환 | 0001 |
| `import-figma` | 스킬이 Figma MCP로 받은 데이터를 저장 스키마로 변환 | 0009 |

## `build` 단계

1. `validate`와 같은 검증. 실패하면 빌드하지 않는다.
2. 데이터를 `<script type="application/json">`로 뷰어 HTML에 넣는다. JSON 안의 `<`는 `<`로 바꾼다.
3. 이미지·폰트는 `dist/assets/`에 별도 파일로 복사한다.
4. 데이터 해시를 `dataVersion`으로 넣는다(댓글 버전 구분).
5. 게시 한도(HTML 16 MiB, 파일당 32 MiB)를 넘으면 명확한 오류로 실패한다.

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
