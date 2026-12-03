---
id: ADR-0010
title: 프로젝트당 아티팩트 하나, 같은 slug로 재게시
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0005, ADR-0006, ADR-0007]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.10)
related_architecture: [build-and-publish]
tags: [adr, publish, artifact]
---

# ADR-0010: 프로젝트당 아티팩트 하나, 같은 slug로 재게시

## 맥락
댓글은 아티팩트 `db`에 있다(ADR-0006). 데이터가 바뀔 때마다 새 아티팩트를 만들면 댓글이 끊기고, 공유 링크도 바뀐다.

## 결정
프로젝트마다 아티팩트 하나를 두고, 데이터가 바뀌면 같은 slug로 재게시한다.

- slug는 각 프로젝트 저장소에 기록한다(`design/artifact.json`).
- 재게시 후에도 `db`의 댓글이 이어지고, `dataVersion`으로 이전 버전 댓글을 구분한다.
- 작업 중 미리보기는 이 아티팩트와 별도의 미리보기 전용 아티팩트를 쓴다(ADR-0012).

## 대안
- **버전마다 새 아티팩트** — 버전별 화면을 따로 남길 수 있다. 그러나 댓글이 버전마다 끊기고 링크가 계속 바뀐다.
  **→ 기각:** 안정성.

## 영향

**긍정**

- 링크 하나로 최신 디자인과 그동안의 댓글을 본다.

**트레이드오프**

- 이전 버전 화면은 아티팩트에서 볼 수 없다. 이전 버전은 저장소 이력으로 본다.

**위험·방어**

- slug를 저장소에 기록해 다른 사람이나 다른 세션도 같은 아티팩트에 재게시하게 한다.
