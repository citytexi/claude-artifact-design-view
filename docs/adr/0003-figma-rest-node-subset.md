---
id: ADR-0003
title: 스키마는 Figma REST API 노드 구조의 부분집합
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0002, ADR-0004, ADR-0008, ADR-0009, ADR-0013]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.3)
related_architecture: [data-contract, data-schema]
tags: [adr, data, schema, figma]
---

# ADR-0003: 스키마는 Figma REST API 노드 구조의 부분집합

## 맥락
Figma 가져오기가 우선 출처다(ADR-0002). 저장 스키마의 필드 이름이나 의미가 Figma와 다르면 가져오기에서 의미가 바뀌는 변환이 생기고, 속성 패널이 Figma Dev Mode와 다른 값을 보여준다.

## 결정
화면·컴포넌트 스키마는 Figma REST API 노드 구조의 부분집합이다. 필드 이름과 의미를 Figma에 맞춘다.

- 노드 필드: `type`, `absoluteBoundingBox`, `layoutMode`, `itemSpacing`, `padding*`, `fills`, `strokes`, `effects`, `style`, `boundVariables`, `componentProperties` 등.
- 토큰 참조는 `boundVariables` 자리에 Figma 변수 ID 대신 DTCG 경로(`{color.primary}`)를 둔다. 토큰 원본이 DTCG 파일이기 때문이다(ADR-0004).
- 프로토타입 흐름도 Figma 구조를 따른다: 노드의 `interactions`(트리거 + 액션 `NAVIGATE`·`BACK`·`OVERLAY` 등 + 전환)와 페이지의 `flowStartingPoints`.
- 1차로 지원할 노드 타입 범위는 ADR-0013과 스키마 명세에서 정한다. 지원하지 않는 타입은 검증에서 오류로 알린다.

## 대안
- **자체 노드 모델** — 뷰어에 맞게 단순하게 만들 수 있다. 그러나 Figma에서 가져올 때마다 이름과 의미를 옮기는 변환이 생기고, 그 변환이 값을 바꿀 수 있다.
  **→ 기각:** 정확성.
- **흐름을 별도 `flows.json`으로 저장** — 흐름만 한눈에 볼 수 있다. 그러나 Figma와 1:1이 아니라 가져오기에서 재구성이 필요하다.
  **→ 기각:** 정확성. Figma 구조(`interactions`, `flowStartingPoints`)를 그대로 쓴다.

## 영향

**긍정**

- Figma 가져오기가 대부분 필드 복사로 끝난다.
- 속성 패널이 Figma Dev Mode의 Inspect와 같은 이름으로 값을 보여준다.

**트레이드오프**

- Claude 작성 데이터도 Figma 필드 이름을 따라야 한다. 작성 규칙(Claude 작성 지원)이 이를 안내한다.

**위험·방어**

- Figma API가 필드를 바꾸면 스키마도 따라가야 한다. `schemaVersion`과 `migrate`로 옮긴다.
