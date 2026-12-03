---
id: ADR-0007
title: 원본은 파일 분리, 빌드에서 단일 HTML
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0005, ADR-0010, ADR-0011]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (3, 4.7)
related_architecture: [build-and-publish, repository-structure]
tags: [adr, build]
---

# ADR-0007: 원본은 파일 분리, 빌드에서 단일 HTML

## 맥락
아티팩트에는 서버가 없어 데이터가 페이지에 들어 있어야 한다. 한편 원본은 리뷰하기 쉽게 화면·컴포넌트·토큰 파일로 나뉘어 있어야 한다. 같은 결과물이 로컬 HTML(`file://`)과 아티팩트에서 똑같이 동작해야 한다.

## 결정
원본은 `design/` 아래 파일로 나누고, `build`가 데이터를 뷰어 HTML 한 장에 넣는다.

- `build` 순서: 스키마 검증 → 토큰 참조 검사 → 데이터를 `<script type="application/json">`로 뷰어에 넣어 `dist/index.html` 생성. JSON 안의 `<`는 `<`로 바꾼다.
- 이미지·폰트는 `dist/assets/`에 별도 파일로 복사하고, `dist/`를 여러 파일 아티팩트로 게시한다.
- 빌드 결과에 데이터 해시(`dataVersion`)를 넣는다(ADR-0006).
- 게시 한도(HTML 16 MiB, 파일당 32 MiB)를 넘으면 빌드에서 명확한 오류로 실패한다.

## 대안
- **여러 파일 아티팩트에서 실행 중 JSON 불러오기** — 데이터와 뷰어를 따로 바꿀 수 있다. 그러나 로컬 `file://`에서 `fetch`가 실패한다.
  **→ 기각:** 안정성. 로컬과 아티팩트에서 다르게 동작한다.
- **데이터를 아티팩트 `db`에 넣기** — 재게시 없이 데이터를 바꿀 수 있다. 그러나 저장소와 db가 어긋나고, ADR-0005와 충돌한다.
  **→ 기각:** 정확성.
- **이미지·폰트를 data URI로 HTML에 넣기** — 파일 하나로 끝난다. 그러나 자산이 많으면 HTML 한도(16 MiB)에 빨리 닿는다.
  **→ 기각:** 확장성. 자산은 파일당 한도가 큰 별도 파일로 둔다.

## 영향

**긍정**

- 같은 `dist/`가 로컬과 아티팩트에서 똑같이 동작한다.
- 원본은 파일 단위로 리뷰된다.

**트레이드오프**

- 데이터를 바꾸면 다시 빌드하고 게시해야 한다.

**위험·방어**

- JSON을 `<script>`에 넣을 때 `</script>`로 끊기지 않도록 `<`를 이스케이프한다.
- 한도 초과는 게시 단계가 아니라 빌드 단계에서 잡는다.
