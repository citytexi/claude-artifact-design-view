---
id: ADR-0004
title: 토큰은 DTCG 2025.10 + Resolver 모듈
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0003, ADR-0009, ADR-0013]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.4)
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

## 대안
- **자체 토큰 형식** — 뷰어에 맞게 단순하게 만들 수 있다. 그러나 다른 디자인 도구·토큰 도구와 주고받으려면 변환기가 필요하다.
  **→ 기각:** 확장성. 표준이 있으면 표준을 쓴다.
- **Figma 변수 ID로 참조** — Figma 가져오기가 쉽다. 그러나 Figma 밖에서 작성한 데이터에는 ID가 없고, 사람이 읽을 수 없다.
  **→ 기각:** 정확성과 확장성. 토큰 원본이 DTCG 파일이므로 DTCG 경로로 참조한다.

## 영향

**긍정**

- 토큰 파일을 다른 DTCG 도구(Style Dictionary 등)와 그대로 주고받을 수 있다.
- 속성 패널이 토큰 이름, 해석값, 현재 모드를 함께 보여줄 수 있다.

**트레이드오프**

- Figma 가져오기가 Figma Variables를 DTCG 토큰 + Resolver로 바꾸는 변환을 맡는다(ADR-0009).

**위험·방어**

- 해석되지 않는 참조는 `validate`와 `build`에서 실패시킨다. 뷰어가 기본값으로 대체해 그리지 않는다.
