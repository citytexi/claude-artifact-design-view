---
id: repository-structure
title: 저장소 구조
category: architecture
status: living
verified: 2026-12-03
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (5)
related_adr: [ADR-0005, ADR-0007, ADR-0011, ADR-0012, ADR-0014]
related_architecture: [data-contract, build-and-publish]
related_code: [package.json workspaces, cli/package.json bin, cli/src/token-rules.ts tokenRules]
tags: [architecture, structure]
---

# 저장소 구조

> 상시 갱신되는 **구현 가이드**다. 결정 근거는 `../adr/`, 구현 직전 설계는 `../superpowers/specs/`.
> 근거는 파일명 + 심볼명으로만 쓴다. 변동 수치는 적지 않는다.

## 이 저장소가 담는 것

이 저장소는 **키트(틀)** 다. 실제 디자인 데이터의 원본은 각 프로젝트 저장소에 있다(ADR-0005). 이 저장소는 그 데이터를 검증하고 뷰어 HTML로 묶는 도구와, 그 흐름을 Claude가 수행하게 하는 스킬을 만든다.

## 최상위 디렉토리

아래 표에서 `schema/`, `cli/`, `docs/`, `.claude/`, `.github/`, 루트 `package.json` 외에는 아직 없다. 디렉토리를 만들면 이 표와 대조하고 `verified`를 갱신한다.

| 경로 | 역할 | 관련 ADR |
|---|---|---|
| `schema/` | JSON Schema. 이 키트의 데이터 계약(`document.schema.json`, `screen.schema.json`, `component.schema.json`, 공통 노드 정의 `node.schema.json`)과 `vendor/dtcg/`(DTCG 공식 스키마 복사본). 필드 명세: [data-schema.md](data-schema.md) | 0001, 0003, 0013 |
| `viewer/` | 뷰어 소스. 캔버스, 레이어 패널, 속성 패널, 디자인 시스템 뷰, 프로토타입 모드, 댓글 | 0006, 0008 |
| `package.json`, `package-lock.json` | 루트 npm workspaces. 패키지(`cli/`, 이후 `viewer/`)의 의존성을 lockfile 하나로 고정한다. 루트 `npm test`, `npm run build`는 `cli` 작업 공간으로 넘긴다 | 0014 |
| `cli/` | npm 패키지 `design-view-cli`(실행 파일 `design-view`). 명령: [build-and-publish.md](build-and-publish.md#cli-명령). 구성은 아래 | 0007, 0011, 0014 |
| `fixtures/` | 검증 갤러리용 경우별 데이터와 기대값 | 0012 |
| `gallery/` | 검증 갤러리 페이지 | 0012 |
| `tests/` | Playwright 값 비교·스크린샷 회귀 테스트 | 0012 |
| `examples/sample/design/` | 예시 데이터 프로젝트. 다른 프로젝트의 `design/` 형식과 같다 | 0005 |
| `.claude/skills/design-view/` | 다른 프로젝트가 가져가는 Claude 스킬 | 0011 |
| `.claude/skills/`(그 밖) | 이 저장소 작업용 스킬(`git-flow`, `merge-pr`, `propose-doc-update` 등) | |
| `.claude/hooks/` | 이 저장소 작업용 훅(`propose_doc_update_reminder.py`) | |
| `docs/adr/` | 구조 결정(왜) | |
| `docs/architecture/` | 현재 구조와 규칙(어떻게/어디) | |
| `docs/superpowers/` | 설계 문서(`specs/`)와 구현 계획(`plans/`) | |

### `cli/` 안

| 경로 | 역할 |
|---|---|
| `cli/src/` | TypeScript 소스. `bin.ts`(인자·출력·종료 코드), `load.ts`(폴더 읽기), `schemas.ts`(Ajv 검증기와 오류 정리), `model.ts`(검증을 통과한 데이터의 타입 `ValidSource`와 노드 순회), `structure.ts`(파일 사이 구조 규칙), `tokens.ts`(토큰 평탄화·Resolver 해석·별칭 해석), `bindings.ts`(화면·컴포넌트의 토큰 바인딩 수집), `token-rules.ts`(토큰 규칙 7개와 `tokenRules`), `validate.ts`, `build.ts`, `diagnostics.ts`, `canonical.ts`(키 정렬 JSON) |
| `cli/templates/viewer.html` | `build`가 데이터를 넣는 뷰어 템플릿. 뷰어(#7)가 생기면 그 빌드 결과로 바뀐다 |
| `cli/scripts/copy-schema.mjs` | 패키지 빌드 때 최상위 `schema/`를 `cli/schema/`로 복사한다. 복사본과 `cli/dist/`는 커밋하지 않는다 |
| `cli/test/` | Vitest 테스트. `cli/test/fixtures/`는 CLI 단위 테스트용 design 폴더이고, 검증 갤러리용 최상위 `fixtures/`와 별개다 |

새 최상위 디렉토리를 만들면 이 표에 한 줄 추가한다. 새 종류의 구성 요소면 ADR이 필요한지 `propose-doc-update` 스킬로 확인한다.

## 다른 프로젝트가 가져가는 것

- `design/` 폴더 형식: [data-contract.md](data-contract.md).
- CLI 패키지: 의존성으로 설치하고 버전을 고정한다(ADR-0011).
- `design-view` 스킬: CLI 호출 순서, 데이터 작성 규칙, 게시와 댓글 반영 절차.

이 저장소에서만 동작하고 다른 프로젝트로 옮기면 깨지는 구조는 반목표다. 경로나 설정을 이 저장소에 고정하지 않는다.
