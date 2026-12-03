---
id: ADR-0001
title: 데이터 형식은 JSON + JSON Schema
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0002, ADR-0003, ADR-0004, ADR-0013]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.1)
related_architecture: [data-contract, data-schema]
tags: [adr, data, schema]
---

# ADR-0001: 데이터 형식은 JSON + JSON Schema

## 맥락
디자인 데이터(화면, 컴포넌트, 토큰)는 사람이 리뷰하고 Claude가 작성하며, 뷰어와 CLI가 읽는다. 저장 형식이 값을 바꾸면 뷰어가 데이터와 다른 값을 보여주게 되고, 이는 이 키트의 반목표다.

## 결정
모든 디자인 데이터는 JSON으로 저장하고, JSON Schema로 검증한다.

- 파일마다 JSON Schema(`schema/*.schema.json`)를 둔다. 토큰은 DTCG 공식 스키마를 쓴다(ADR-0004).
- 문서 루트(`document.json`)에 `schemaVersion`을 두고, 스키마 변경은 이 버전과 `migrate` 명령으로 관리한다.
- 검증은 CLI `validate`와 `build`에서 강제한다. 검증을 통과하지 못한 데이터는 빌드되지 않는다.

## 대안
- **YAML** — 사람이 읽고 쓰기 편하고 주석을 달 수 있다. 그러나 암묵적 타입 해석이 디자인 값을 바꾼다: `no`는 `false`, `1.10`은 `1.1`이 되고, 따옴표 없는 `#FF0000`은 주석이 된다.
  **→ 기각:** 정확성. 값이 조용히 바뀌는 형식은 쓸 수 없다.
- **JSON5 / JSONC** — 주석과 끝 쉼표를 쓸 수 있다. 그러나 Figma API, DTCG, 아티팩트 `db`가 모두 표준 JSON이라 변환 단계가 하나 더 생기고, 도구 지원이 좁다.
  **→ 기각:** 확장성과 안정성. 표준 JSON이면 출처와 저장 사이에 변환이 없다.

## 영향

**긍정**

- Figma API, DTCG 토큰, 아티팩트 `db`와 같은 형식이라 변환 없이 오간다.
- JSON Schema로 CI와 CLI에서 같은 규칙을 검증한다.

**트레이드오프**

- 데이터 파일에 주석을 달 수 없다. 설명이 필요하면 스키마의 `description`이나 문서에 둔다.

**위험·방어**

- 스키마가 바뀌면 기존 데이터가 깨질 수 있다. `schemaVersion`과 `migrate` 명령으로 옮긴다.
