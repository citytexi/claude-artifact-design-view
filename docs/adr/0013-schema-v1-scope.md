---
id: ADR-0013
title: 스키마 1차 범위는 닫힌 필드, 제한된 노드 타입, 정수 버전
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0003, ADR-0004, ADR-0008]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (7)
related_architecture: [data-schema, data-contract]
tags: [adr, data, schema]
---

# ADR-0013: 스키마 1차 범위는 닫힌 필드, 제한된 노드 타입, 정수 버전

## 맥락
설계 문서 §7은 "Figma 노드 타입 중 어디까지 1차로 지원할지"를 빌더에게 맡겼고, ADR-0003은 지원하지 않는 타입을 검증 오류로 알린다고만 정했다. 스키마를 쓰려면 지원 범위, 모르는 필드를 다루는 방식, 버전 표기, 검증에 쓸 JSON Schema 초안과 DTCG 스키마를 얻는 방법을 정해야 한다.

## 결정
스키마는 모든 객체의 필드를 닫고, 뷰어가 Figma와 같은 값으로 그릴 수 있는 타입과 필드만 1차로 연다. 나머지는 버리지 않고 검증 오류로 알린다.

- **닫힌 필드:** 모든 객체가 정의된 필드만 허용한다. 노드는 Figma mixin처럼 trait를 조합하고 JSON Schema 2020-12의 `unevaluatedProperties: false`로 닫는다(`schema/node.schema.json`의 `*Trait`, `*Node`).
- **1차 노드 타입:** `FRAME`, `GROUP`, `RECTANGLE`, `ELLIPSE`, `LINE`, `VECTOR`, `STAR`, `REGULAR_POLYGON`, `BOOLEAN_OPERATION`, `TEXT`, `COMPONENT`, `COMPONENT_SET`, `INSTANCE`. 벡터류와 `BOOLEAN_OPERATION`은 저장된 `fillGeometry`로 그리고 모양을 다시 계산하지 않는다.
- **1차에서 뺀 것:** 회전(`rotation`, `relativeTransform`), `layoutMode: GRID`, `SLOT` 속성, 노이즈·텍스처·글래스 효과, 점진 블러, 미디어·변수 인터랙션. 목록과 필드 단위 범위는 [data-schema.md](../architecture/data-schema.md)가 단일 출처다.
- **버전:** `schemaVersion`은 정수이고 스키마를 바꿀 때마다 올린다. 필드를 더하는 변경도 올린다.
- **DTCG 스키마:** 공식 Format·Resolver 스키마를 커밋을 고정해 `schema/vendor/dtcg/`에 복사한다. Resolver `version`은 공식 스키마의 값(`"2025.10"`)을 따른다.
- **파일 사이 규칙:** id 유일성, 참조 대상 존재, 토큰 해석과 `$type` 일치처럼 JSON Schema가 볼 수 없는 규칙은 CLI `validate`가 검사한다. 목록은 data-schema.md의 "스키마 밖에서 `validate`가 검사할 것".

## 대안
- **열린 필드(`additionalProperties` 허용)** — Figma 필드를 더 받아도 깨지지 않는다. 그러나 오타와 뷰어가 모르는 필드가 조용히 통과해, 데이터에 있는 값을 뷰어가 그리지 않는다.
  **→ 기각:** 정확성. 반목표인 "잘못된 데이터를 조용히 무시"에 해당한다.
- **Figma 노드 타입 전부 허용** — 가져오기가 실패하지 않는다. 그러나 회전·그리드·슬롯 등을 뷰어가 Figma와 같게 그리기 전까지는 데이터와 다른 화면을 보여준다.
  **→ 기각:** 정확성. 지원을 넓힐 때 `schemaVersion`을 올려 하나씩 연다.
- **semver 문자열 버전(`"1.2.0"`)** — 필드 추가를 minor로 구분할 수 있다. 그러나 필드가 닫혀 있어 필드 추가도 이전 키트에는 깨지는 변경이라 minor가 뜻을 잃는다.
  **→ 기각:** 안정성. 모든 변경에 같은 `migrate` 경로를 쓰는 정수가 맞다.
- **DTCG 스키마를 URL로 참조** — 복사본을 관리하지 않아도 된다. 그러나 게시된 `resolver.json`의 하위 `$ref`가 게시되어 있지 않아 검증할 수 없고, 원격 스키마가 바뀌면 같은 데이터의 검증 결과가 달라진다.
  **→ 기각:** 안정성.
- **Resolver `version`을 스펙 본문 값으로** — 스펙 본문이 `2025-10-01`과 `2025-11-01`로 서로 다르다.
  **→ 기각:** 정확성. 기계로 검사하는 공식 스키마 값을 따른다.

## 영향

**긍정**

- 스키마를 통과한 데이터는 뷰어가 모든 필드를 이해한다. 검증 갤러리가 데이터 값과 그린 값을 빠짐없이 비교할 수 있다(ADR-0012).
- 지원 범위가 스키마 하나로 드러나, Figma 가져오기와 Claude 작성 지원이 같은 기준을 쓴다(ADR-0002).

**트레이드오프**

- 회전된 노드, 그리드 레이아웃, 슬롯이 있는 Figma 파일은 지원을 넓히기 전까지 가져오기가 오류로 멈춘다.
- 필드 하나를 더해도 `schemaVersion`과 `migrate`를 거친다.
- 검증기가 JSON Schema 두 초안(이 키트 2020-12, DTCG draft-07)을 함께 다룬다.

**위험·방어**

- 범위를 넓힐 때 스키마만 열고 뷰어를 빠뜨릴 수 있다. 새 타입·필드는 fixture와 갤러리 통과를 완료 조건으로 둔다(ADR-0012).
- DTCG 공식 스키마는 그룹에서 상속된 `$type`을 검사하지 않는다. `validate`가 상속을 풀어 다시 검사한다.
