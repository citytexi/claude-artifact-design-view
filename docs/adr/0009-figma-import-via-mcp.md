---
id: ADR-0009
title: Figma 가져오기는 Figma MCP 플러그인 API
status: accepted
date: 2026-12-03
deciders: claude-artifact-design-view
supersedes:
superseded_by:
related_adr: [ADR-0002, ADR-0003, ADR-0004, ADR-0011]
related_spec: docs/superpowers/specs/2026-12-03-design-view-kit-design.md (4.9, 4.11)
related_architecture: [data-contract]
tags: [adr, import, figma]
---

# ADR-0009: Figma 가져오기는 Figma MCP 플러그인 API

## 맥락
Figma 가져오기는 노드 트리뿐 아니라 변수(토큰)와 mode까지 읽어야 한다. Figma REST Variables API는 Enterprise 플랜 전용이라 대부분의 프로젝트가 쓸 수 없다.

## 결정
Figma 가져오기는 Figma MCP(`use_figma`, 플러그인 API)로 데이터를 읽는다.

- 가져오기가 맡는 변환: 노드 트리 → 저장 스키마, Figma Variables → DTCG 토큰 + Resolver, `boundVariables`의 변수 ID → DTCG 경로.
- 스킬이 MCP로 데이터를 받아 CLI(`import-figma`)에 넘기는 형태다(ADR-0011). CLI는 변환과 검증을 맡는다.

## 대안
- **Figma REST API** — MCP 없이 CI에서도 돌릴 수 있다. 그러나 Variables API가 Enterprise 플랜 전용이라 토큰과 mode를 읽을 수 없다.
  **→ 기각:** 정확성. 토큰 없이 가져오면 속성 패널이 해석값만 보여주게 된다.
- **Figma 플러그인을 따로 배포** — 플러그인 API를 직접 쓴다. 그러나 사용자가 플러그인을 설치하고 실행해야 하며, Claude 작업 흐름과 떨어진다.
  **→ 기각:** 확장성. Claude 스킬 흐름 안에서 끝나는 MCP를 쓴다.

## 영향

**긍정**

- 플랜과 무관하게 노드·변수·mode를 정확히 읽는다.

**트레이드오프**

- 가져오기는 Claude 작업 중에만 할 수 있다. CI에서 자동으로 돌릴 수 없다.

**위험·방어**

- 변환 결과는 `validate`를 통과해야 저장된다(ADR-0002).
