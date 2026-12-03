---
id: ADR-0005
title: 원본은 각 프로젝트 저장소, 수정은 PR
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0006, ADR-0007, ADR-0010, ADR-0011]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (1, 4.5)
related_architecture: [repository-structure, build-and-publish]
tags: [adr, workflow]
---

# ADR-0005: 원본은 각 프로젝트 저장소, 수정은 PR

## 맥락
이 저장소는 키트(틀)다. 실제 디자인 데이터는 각 프로젝트에 속한다. 디자이너가 수정 의견을 내고 반영하는 경로가 여러 개면 무엇이 최신인지 알 수 없다.

## 결정
디자인 데이터의 원본은 각 프로젝트 저장소의 `design/` 폴더다. 수정은 저장소 파일 → PR → 재빌드·재게시로만 반영한다.

- 뷰어 페이지 안에서 디자인을 편집하지 않는다.
- 디자이너의 수정 의견은 댓글(ADR-0006)로 남기고, Claude나 개발자가 그 의견을 저장소 파일 수정으로 옮긴다.
- 이 저장소에는 키트와 예시 데이터(`examples/sample/design/`)만 둔다.

## 대안
- **페이지 안 편집을 원본으로** — 디자이너가 바로 고칠 수 있다. 그러나 아티팩트에는 서버가 없어 편집 결과가 저장소와 어긋나고, 리뷰를 거치지 않는다.
  **→ 기각:** 정확성과 안정성.
- **Figma를 원본으로 두고 write-back** — 디자이너에게 익숙하다. 그러나 Claude 작성 데이터와 충돌하고, 실시간 동기화가 필요하다.
  **→ 기각:** 비목표. 원본은 저장소 파일 하나다.

## 영향

**긍정**

- 디자인 변경도 코드처럼 리뷰와 CI를 거친다.
- 원본이 한 곳이라 무엇이 최신인지 분명하다.

**트레이드오프**

- 디자이너의 수정이 바로 보이지 않는다. 재빌드·재게시 사이클이 필요하다.

**위험·방어**

- 댓글이 어느 데이터 버전에 달렸는지 `dataVersion`으로 구분한다(ADR-0006).
