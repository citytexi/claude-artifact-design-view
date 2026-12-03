---
id: <kebab-case-id>            # 예: repository-structure
title: <사람이 읽는 제목>
category: architecture
status: living                 # living | superseded | deprecated
verified:                      # 코드와 대조 확인한 날짜 (YYYY-MM-DD). 대조할 코드가 없으면 비운다
related_spec:
related_adr:
related_architecture:
related_code:                  # 파일명#심볼 (라인번호·변동 수치 금지)
tags: [architecture]
---

# [문서 제목]

> 상시 갱신되는 **구현 가이드**("어떻게/어디")다. 결정 근거(왜)는 `../adr/`, 구현 직전 설계는 `../superpowers/specs/`.
> 근거는 파일명 + 심볼명으로만 쓴다. 라인번호·파일 개수 같은 변동 수치는 적지 않는다([`../adr/README.md`](../adr/README.md)).

## [섹션]
…

<!--
사용법 (작성 후 이 주석 삭제):
- `docs/architecture/<id>.md`로 저장하고, frontmatter를 채우고, `docs/architecture/README.md` 표에 한 줄 추가한다.
- `status: living` = 상시 갱신 문서. 코드와 대조하면 `verified`를 그날 날짜로 바꾼다.
- 아직 코드가 없는 설계를 적으면 해당 절에 "구현 전" 표시를 남기고 `verified`를 비운다.
- 대체·폐기 시 `status: superseded | deprecated`.
-->
