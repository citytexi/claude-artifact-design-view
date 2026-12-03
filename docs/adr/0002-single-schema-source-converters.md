---
id: ADR-0002
title: 원본 스키마 하나와 출처별 변환기
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0003, ADR-0008, ADR-0009]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.2)
related_architecture: [data-contract]
tags: [adr, data, schema, import]
---

# ADR-0002: 원본 스키마 하나와 출처별 변환기

## 맥락
디자인 데이터는 여러 곳에서 온다: Figma 가져오기, Claude 작성, 이후 코드 추출. 출처마다 저장 형식이 다르면 뷰어와 CLI가 출처별 분기를 갖게 되고, 같은 화면이 출처에 따라 다르게 그려질 수 있다.

## 결정
저장 스키마는 출처와 무관하게 하나다. 각 출처는 이 스키마로 데이터를 넣는 변환기다.

- 변환기: Figma 가져오기(우선), Claude 작성 지원, 코드 추출(후순위).
- 모든 출처가 같은 `validate`를 통과해야 저장된다.
- 뷰어와 CLI는 출처를 모른다. 저장 스키마만 읽는다.

## 대안
- **출처별 저장 형식 + 뷰어의 출처별 로더** — 출처 형식을 그대로 둘 수 있다. 그러나 뷰어가 출처마다 다른 해석을 하게 되고, 새 출처마다 뷰어를 고쳐야 한다.
  **→ 기각:** 정확성과 확장성. 해석이 갈라지는 지점을 뷰어 밖으로 뺀다.

## 영향

**긍정**

- 새 출처는 변환기 하나만 추가하면 된다. 뷰어와 CLI는 바뀌지 않는다.
- 검증 규칙이 한 곳에 있다.

**트레이드오프**

- 출처에만 있는 정보는 스키마에 자리가 없으면 버려진다. 필요한 정보는 스키마 변경(`schemaVersion`)으로 넣는다.

**위험·방어**

- 변환기가 값을 바꾸는 위험은 변환기 단위 테스트와 `validate`로 막는다. 지원하지 않는 노드 타입은 조용히 버리지 않고 검증에서 알린다.
