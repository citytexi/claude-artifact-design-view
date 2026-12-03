---
id: ADR-0014
title: CLI는 TypeScript + Ajv + Vitest, 루트 npm workspaces
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0004, ADR-0007, ADR-0011, ADR-0013]
related_spec: docs/superpowers/specs/2026-12-03-cli-foundation-design.md
related_architecture: [build-and-publish, repository-structure]
tags: [adr, build, cli]
---

# ADR-0014: CLI는 TypeScript + Ajv + Vitest, 루트 npm workspaces

## 맥락
ADR-0011은 키트를 npm CLI로 배포한다는 것까지만 정했다. 설계 문서는 구현 언어, 검증 라이브러리, 테스트 도구를 빌더에게 맡겼다. CLI는 키트 스키마(JSON Schema 2020-12)와 DTCG 공식 스키마(draft-07)를 함께 검증해야 하고, 오류는 파일·JSON Pointer·이유로 사람이 읽을 수 있게 나와야 한다. 다른 프로젝트가 버전을 고정해 쓰므로(ADR-0011) 같은 입력에 같은 결과가 나와야 한다.

## 결정
CLI는 TypeScript로 쓰고 `tsc`로만 컴파일한다. 스키마 검증은 Ajv, 테스트는 Vitest로 하고, 저장소 루트의 npm workspaces 아래 `cli/` 패키지로 둔다.

- 키트 스키마는 Ajv 2020 인스턴스, `schema/vendor/dtcg/`의 DTCG 스키마는 draft-07 Ajv 인스턴스로 검증한다. 한 인스턴스에 두 초안을 섞지 않는다. `ajv-formats`를 쓴다.
- Ajv의 원시 오류는 그대로 내보내지 않는다. `cleanErrors`(`cli/src/schemas.ts`)가 같은 경로에 더 구체적인 오류가 있으면 `if`·`allOf`·`anyOf`·`oneOf` 감싸기 오류를 걷어 내고, `unevaluatedProperties`와 노드 `type` enum 실패를 각각 "unsupported field", "unsupported node type" 문장으로 바꾼다.
- 번들러는 쓰지 않는다. 출력은 NodeNext ESM이고 Node 20 이상에서 돈다.
- 스키마의 원본은 최상위 `schema/` 하나다. 패키지 빌드(`scripts/copy-schema.mjs`)가 이를 `cli/schema/`로 복사하고, 실행 중에는 `import.meta.url` 기준으로 찾는다. 복사본은 커밋하지 않는다.
- 의존성 고정은 루트 `package-lock.json` 하나로 한다. 뷰어 등 이후 패키지도 같은 workspaces에 들어간다.

## 대안
- **순수 JavaScript + JSDoc, `node:test`** — 컴파일 단계와 개발 의존성이 없다. 그러나 JSDoc 타입은 검사가 느슨해서 진단 형식이나 payload 같은 계약이 깨져도 드러나지 않는다.
  **→ 기각:** 정확성. 뷰어(#7)가 payload 형태에 기대므로 계약은 컴파일러가 지켜야 한다.
- **스키마에서 TypeScript 타입 생성(json-schema-to-typescript 등)** — 스키마와 코드 타입이 자동으로 맞는다. 그러나 `unevaluatedProperties`, `if`/`then` 같은 2020-12 구성을 정확히 옮기지 못해 생성 타입이 실제 검증과 어긋난다.
  **→ 기각:** 안정성. 검증 결과의 정본은 Ajv이고, 코드 타입은 검증을 통과한 데이터에 대한 최소 가정만 둔다.
- **다른 검증기(`@cfworker/json-schema`, Hyperjump 등)** — 2020-12를 지원한다. 그러나 오류 객체에 `instancePath`·`keyword`·`params`가 Ajv만큼 일정하게 붙지 않아 오류 정리 규칙을 세우기 어렵고, draft-07과 2020-12를 함께 다루는 사례가 적다.
  **→ 기각:** 정확성. 오류 위치와 이유를 결정적으로 뽑아야 한다.
- **`cli/`만 독립 패키지(루트 `package.json` 없음)** — 구조가 단순하다. 그러나 뷰어와 갤러리가 생기면 lockfile과 도구 버전이 패키지마다 갈라진다.
  **→ 기각:** 확장성.

## 영향

**긍정**

- 진단 형식, payload, 한도 같은 계약이 타입으로 고정되고 테스트가 실제 스키마 파일로 돈다.
- 스키마 원본이 하나라 키트 스키마를 고치면 CLI가 바로 따른다.

**트레이드오프**

- 패키지를 쓰려면 `npm run build`(스키마 복사 + `tsc`)가 먼저 돌아야 한다. `prepack`과 `test` 스크립트가 이를 대신한다.
- Ajv 오류 정리 규칙은 Ajv 오류 구조에 기댄다. Ajv 메이저 버전을 올리면 `cleanErrors` 테스트로 확인해야 한다.

**위험·방어**

- 스키마 복사본이 낡을 수 있다: 복사본을 커밋하지 않고 매 빌드에서 지우고 다시 복사한다.
- 오류 정리가 진짜 원인을 지울 수 있다: `cli/test/schemas.test.ts`가 `oneOf`·`then: false` 같은 경우에 원인 오류가 남는지 확인한다.
