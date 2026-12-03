---
id: ADR-0006
title: 댓글은 아티팩트 db 기반 자체 구현
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0005, ADR-0010]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.6)
related_architecture: [build-and-publish]
tags: [adr, comments, artifact]
---

# ADR-0006: 댓글은 아티팩트 `db` 기반 자체 구현

## 맥락
디자이너와 기획자는 화면을 보며 수정 의견을 남긴다. 아티팩트 shell의 `comments` 기능은 화면 위치에 고정되어, 레이아웃이 바뀌면 핀이 다른 요소를 가리킬 수 있다. 페이지가 댓글 목록이나 필터를 그릴 수도 없다.

## 결정
댓글은 아티팩트 런타임의 `db`로 직접 만든다.

- 레코드: `id`, `screenId`, `nodeId`, `dataVersion`(빌드 시 데이터 해시), `role`(개발/디자인/기획), `body`, `status`(open/resolved), 작성자(`user` 기능), 작성 시각, 답글.
- 위치가 아니라 노드(`screenId` + `nodeId`)에 단다.
- 다른 `dataVersion`에 달린 댓글은 "이전 버전 댓글"로 표시하고, 노드가 사라졌으면 그 사실을 표시한다.
- Claude는 db 도구로 댓글을 읽어 저장소 파일 수정에 쓴다(ADR-0005).
- 댓글 본문은 마크업으로 넣지 않는다(`textContent` 또는 이스케이프).
- 로컬 HTML이나 기능을 받지 못한 보기에서는 댓글 UI를 숨기지 않고 "아티팩트에서만 사용 가능"으로 표시한다.

## 대안
- **shell `comments`** — 구현이 필요 없다. 그러나 위치 고정이라 레이아웃 변경 뒤 엉뚱한 요소를 가리키고, 목록·필터·역할 구분을 페이지가 그릴 수 없다.
  **→ 기각:** 정확성.
- **GitHub 이슈·PR 댓글** — 저장소와 가깝다. 그러나 화면의 노드에 연결할 수 없고, 디자이너가 뷰어를 떠나야 한다.
  **→ 기각:** 정확성과 사용 흐름.

## 영향

**긍정**

- 댓글이 노드를 따라가므로 레이아웃이 바뀌어도 대상이 유지된다.
- 데이터 버전이 바뀐 댓글을 구분할 수 있다.

**트레이드오프**

- 아티팩트 밖(로컬 HTML)에서는 댓글을 쓸 수 없다.
- 재게시해도 db가 이어지도록 같은 slug로 게시해야 한다(ADR-0010).

**위험·방어**

- 런타임 기능은 없을 수 있다(`claude.use()`가 `null`). 없으면 숨기지 않고 사용 불가를 표시한다.
- 외부 입력을 마크업으로 넣지 않아 스크립트 삽입을 막는다.
