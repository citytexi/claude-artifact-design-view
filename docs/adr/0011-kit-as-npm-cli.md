---
id: ADR-0011
title: 키트를 npm 패키지(CLI)로 배포
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0001, ADR-0005, ADR-0007, ADR-0009]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.11)
related_architecture: [repository-structure, build-and-publish]
tags: [adr, distribution, cli]
---

# ADR-0011: 키트를 npm 패키지(CLI)로 배포

## 맥락
다른 프로젝트가 이 키트를 가져가 쓴다. 키트가 업데이트되거나 스키마가 바뀌면 그 변경이 각 프로젝트에 전파되어야 하고, 같은 입력에서 같은 결과가 나와야 한다.

## 결정
키트는 npm 패키지(CLI)로 배포한다. 프로젝트는 이 패키지를 의존성으로 설치하고 버전을 고정한다.

- 실행 예: `npx <패키지> build design/`.
- 명령: `validate`, `build`, `migrate`, `layout`(좌표 계산), `import-figma`(스킬이 MCP로 받은 데이터를 넘김).
- Claude 스킬(`.claude/skills/design-view/`)은 CLI 호출 순서, 데이터 작성 규칙, 댓글 반영 절차를 담는다.
- 패키지 이름과 레지스트리(공개 npm / GitHub Packages)는 배포 이슈에서 정한다.

## 대안
- **파일 복사 + Node 스크립트** — 패키지 배포가 필요 없다. 그러나 업데이트 전파가 수동이고, 프로젝트마다 복사본이 갈라진다.
  **→ 기각:** 확장성.
- **Claude가 빌드를 직접 수행** — 도구가 필요 없다. 그러나 같은 입력에서 같은 결과가 나온다는 보장이 없다.
  **→ 기각:** 정확성과 안정성. 결과를 재현할 수 없다.

## 영향

**긍정**

- 키트 업데이트와 `schemaVersion` 마이그레이션이 패키지 버전으로 전파된다.
- 같은 버전이면 같은 결과가 나온다.

**트레이드오프**

- 프로젝트에 Node 환경이 필요하다.

**위험·방어**

- 의존성은 lockfile로 고정한다.
