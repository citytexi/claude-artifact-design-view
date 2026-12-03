---
id: ADR-0008
title: 배치 기준은 절대 좌표, 필수
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0002, ADR-0003, ADR-0013]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.8)
related_architecture: [data-contract, data-schema]
tags: [adr, data, layout, viewer]
---

# ADR-0008: 배치 기준은 절대 좌표, 필수

## 맥락
Figma 노드에는 절대 좌표(`absoluteBoundingBox`)와 오토 레이아웃 속성이 함께 있다. 뷰어가 오토 레이아웃을 브라우저 flex로 다시 배치하면 Figma와 계산 규칙이 달라 값이 어긋난다. Claude 작성 데이터에는 처음부터 좌표가 없을 수 있다.

## 결정
모든 노드는 `absoluteBoundingBox`가 필수다. 뷰어는 이 좌표로 그린다.

- 오토 레이아웃 속성(`layoutMode`, `itemSpacing`, `padding*` 등)은 속성 패널에 보여주는 정보다. 뷰어 배치에 쓰지 않는다.
- Claude 작성·코드 추출 데이터는 저장 전에 레이아웃 계산기(`layout` 명령)로 좌표를 채운다. 계산기는 오토 레이아웃 속성에서 좌표를 결정적으로 계산한다.
- 컴포넌트 인스턴스는 Figma처럼 하위 트리를 펼쳐 저장하고 `componentId`와 override 정보를 함께 둔다. 뷰어는 인스턴스를 다시 계산하지 않는다.

## 대안
- **뷰어가 flex로 재배치** — 좌표 없이 작성할 수 있다. 그러나 브라우저 flex와 Figma 오토 레이아웃의 규칙 차이로 값이 어긋난다.
  **→ 기각:** 정확성.
- **인스턴스를 참조만 저장하고 뷰어가 펼침** — 데이터가 작다. 그러나 override 적용을 뷰어가 다시 계산하게 되어 Figma와 어긋날 수 있다.
  **→ 기각:** 정확성.

## 영향

**긍정**

- 뷰어가 그리는 위치와 크기가 데이터 값과 같다. 검증 갤러리가 DOM 측정값과 데이터 값을 그대로 비교할 수 있다(ADR-0012).

**트레이드오프**

- 좌표가 없는 데이터는 저장 전에 `layout`을 거쳐야 한다.
- 인스턴스를 펼쳐 저장하므로 데이터가 커진다.

**위험·방어**

- 좌표 누락은 `validate`에서 실패시킨다.
- 레이아웃 계산기의 결과는 fixture와 테스트로 확인한다.
