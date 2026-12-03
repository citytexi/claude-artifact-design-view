---
id: ADR-0004
title: 토큰은 DTCG 2025.10 + Resolver 모듈
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0003, ADR-0009, ADR-0013]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.4), docs/superpowers/specs/2026-12-03-validate-token-rules-design.md
related_architecture: [data-contract, data-schema]
tags: [adr, data, tokens]
---

# ADR-0004: 토큰은 DTCG 2025.10 + Resolver 모듈

## 맥락
속성 패널은 토큰이 걸린 값을 토큰 이름과 해석된 값으로 함께 보여줘야 하고, 뷰어는 라이트/다크 같은 모드를 전환해야 한다. 토큰 형식과 모드 정의를 자체로 만들면 다른 도구와 주고받을 때 변환이 생긴다.

## 결정
토큰은 DTCG Format Module 2025.10, 모드는 DTCG Resolver Module 2025.10으로 정의한다.

- 토큰 파일: `tokens/*.tokens.json`. DTCG 공식 JSON Schema로 검증한다.
- 모드: `tokens/resolver.json`. Figma Variables의 mode에 해당한다.
- 화면 노드는 `boundVariables`에서 DTCG 경로로 토큰을 참조하고(ADR-0003), 뷰어는 현재 모드로 해석해 그린다.
- 빌드는 토큰 참조가 모두 해석되는지 검사한다.
- 두 모듈은 일부만 지원하고, 나머지 기능은 버리지 않고 `token-unsupported` 오류로 알린다. 지원하는 것은 토큰·그룹, 그룹 `$type` 상속, 중괄호 별칭(값 전체와 복합 값 안), Resolver의 `sets`·`modifiers`·`resolutionOrder`와 그 안의 파일 참조·`#/sets/<이름>`·`#/modifiers/<이름>` 참조다. 오류로 알리는 것은 토큰 `$ref`와 값 안의 JSON Pointer 참조, 그룹 `$extends`, `$root`, Resolver의 인라인 토큰 소스와 인라인 set·modifier, `tokens/` 밖을 가리키는 `$ref`다. 범위 표와 규칙은 [data-schema.md](../architecture/data-schema.md)의 "토큰과 Resolver"가 단일 출처다.
- 바인딩된 필드의 원래 값은 Resolver 기본 컨텍스트의 해석값과 같아야 한다. 색은 `srgb`, 치수는 `px`일 때만 비교하고, 비교할 수 없는 값은 오류다.

## 대안
- **자체 토큰 형식** — 뷰어에 맞게 단순하게 만들 수 있다. 그러나 다른 디자인 도구·토큰 도구와 주고받으려면 변환기가 필요하다.
  **→ 기각:** 확장성. 표준이 있으면 표준을 쓴다.
- **Figma 변수 ID로 참조** — Figma 가져오기가 쉽다. 그러나 Figma 밖에서 작성한 데이터에는 ID가 없고, 사람이 읽을 수 없다.
  **→ 기각:** 정확성과 확장성. 토큰 원본이 DTCG 파일이므로 DTCG 경로로 참조한다.
- **DTCG 두 모듈 전체 지원** — 외부 DTCG 파일을 고치지 않고 받는다. 그러나 해석기가 커지고, 아직 이 기능을 쓰는 데이터가 없어 맞게 해석하는지 확인할 수단이 없다.
  **→ 기각:** 정확성. 확인하지 못한 해석이 조용히 다른 값을 내는 것보다 오류가 낫다(ADR-0013과 같은 원칙). 필요해지면 기능 하나씩 지원을 연다.

## 영향

**긍정**

- 토큰 파일을 다른 DTCG 도구(Style Dictionary 등)와 그대로 주고받을 수 있다.
- 속성 패널이 토큰 이름, 해석값, 현재 모드를 함께 보여줄 수 있다.

**트레이드오프**

- Figma 가져오기가 Figma Variables를 DTCG 토큰 + Resolver로 바꾸는 변환을 맡는다(ADR-0009).
- `$extends`·`$ref`·인라인 소스를 쓰는 외부 DTCG 파일은 지원 범위로 풀어 쓴 뒤에야 받을 수 있다.
- DTCG에 문자열·불리언 타입이 없어 `fontStyle`, `characters`, `visible`, `componentProperties` 값의 바인딩은 오류다.

**위험·방어**

- 해석되지 않는 참조는 `validate`와 `build`에서 실패시킨다. 뷰어가 기본값으로 대체해 그리지 않는다.
- Resolver의 모든 컨텍스트 조합에서 참조와 `$type`을 검사한다(`cli/src/token-rules.ts` `tokenRules`). 한 조합에서만 깨지는 참조도 잡힌다.
