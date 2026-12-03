---
id: data-contract
title: 데이터 계약
category: architecture
status: living
verified:
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.1–4.4, 4.8, 4.9, 5)
related_adr: [ADR-0001, ADR-0002, ADR-0003, ADR-0004, ADR-0008, ADR-0009, ADR-0013]
related_architecture: [repository-structure, build-and-publish, data-schema]
related_code:
tags: [architecture, data, schema]
---

# 데이터 계약

> 상시 갱신되는 **구현 가이드**다. 결정 근거는 `../adr/`, 구현 직전 설계는 `../superpowers/specs/`.
> 근거는 파일명 + 심볼명으로만 쓴다. 변동 수치는 적지 않는다.

이 문서는 개요다. 필드 단위 명세는 [data-schema.md](data-schema.md), 기계가 읽는 계약은 `schema/`의 JSON Schema다.

## `design/` 폴더 형식

모든 프로젝트와 예시 데이터(`examples/sample/design/`)가 같은 형식을 쓴다.

```
design/
  document.json              # schemaVersion, 이름, 페이지 목록, 페이지별 flowStartingPoints
  screens/<screenId>.json    # 화면 노드 트리
  components/<id>.json       # 컴포넌트·컴포넌트 세트, variant, componentProperties
  tokens/*.tokens.json       # DTCG 2025.10 토큰
  tokens/resolver.json       # DTCG Resolver 2025.10 모드 정의
  assets/                    # 이미지·폰트
  artifact.json              # 게시한 아티팩트 slug (build-and-publish.md)
```

## 규칙

| 규칙 | 내용 | 관련 ADR |
|---|---|---|
| 형식 | 모든 데이터는 JSON. 파일마다 JSON Schema로 검증. YAML 금지 | 0001 |
| 버전 | `document.json`의 `schemaVersion`. 스키마가 바뀌면 `migrate`로 옮긴다 | 0001 |
| 노드 구조 | Figma REST API 노드 구조의 부분집합. 필드 이름과 의미를 Figma에 맞춘다 | 0003 |
| 좌표 | 모든 노드에 `absoluteBoundingBox` 필수. 오토 레이아웃 속성은 정보용 | 0008 |
| 인스턴스 | 하위 트리를 펼쳐 저장하고 `componentId`와 override 정보를 함께 둔다 | 0008 |
| 토큰 참조 | `boundVariables`에 DTCG 경로(`{color.primary}`). 모든 참조가 해석되어야 한다 | 0003, 0004 |
| 흐름 | 노드 `interactions`와 페이지 `flowStartingPoints`. 별도 흐름 파일 없음 | 0003 |
| 지원 범위 | 지원하지 않는 노드 타입·필드는 조용히 버리지 않고 검증 오류로 알린다. 1차 범위는 [data-schema.md](data-schema.md) | 0002, 0003, 0013 |

## 출처별 변환기

저장 스키마는 하나이고, 출처마다 이 스키마로 넣는 변환기가 있다(ADR-0002). 모든 변환 결과는 `validate`를 통과해야 저장된다.

| 출처 | 경로 | 비고 |
|---|---|---|
| Figma 가져오기 | 스킬이 Figma MCP(`use_figma`)로 읽음 → CLI `import-figma` | Variables → DTCG 토큰 + Resolver, 변수 ID → DTCG 경로 (ADR-0009) |
| Claude 작성 | 작성 규칙에 따라 작성 → `layout`으로 좌표 계산 → `validate` | 값을 지어내지 않는다. 토큰 참조 우선 |
| 코드 추출 | 후순위 | |
