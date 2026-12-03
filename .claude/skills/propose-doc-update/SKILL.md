---
name: propose-doc-update
description: Use when a change in the claude-artifact-design-view repo edits `schema/*.schema.json` or `schemaVersion`, adds a dependency or tool to a `package.json`, adds a top-level directory, adds/renames/removes a CLI command, changes build steps, publish limits or artifact publishing, changes the comment record or `design/` folder format, picks a rendering or build approach left open in the spec, reverses a decision in `docs/superpowers/specs/`, or when a hook reminds you about structural files. Proposes a new ADR or an architecture doc update; it never writes them without approval. Keywords - ADR 추가, 문서 갱신, 문서 현행화, 구조 결정, 의존성 추가, 라이브러리 도입, 스키마 변경, 새 디렉토리, CLI 명령.
---

# Propose Doc Update

## Overview

구조 결정은 코드보다 문서가 먼저 낡는다. 이 스킬은 작업 중 구조 신호를 보면 기존 ADR과 architecture 문서를 찾아 읽고, 무엇을 새로 쓰거나 고쳐야 하는지 **제안만** 한다.

- ADR(`docs/adr/`)은 "왜"다: 결정, 대안, 트레이드오프.
- architecture(`docs/architecture/`)는 "어떻게/어디"다: 현재 구조와 규칙. 디렉토리 표, `design/` 형식, CLI 명령 표의 단일 출처다.
- 사용자가 받아들이기 전에는 문서를 쓰지 않는다. 결정의 주인은 사용자다. Claude가 혼자 쓴 ADR은 사용자가 내리지 않은 결정을 기록으로 굳힌다.

## Signals

아래 중 하나라도 보이면 이 스킬을 쓴다.

| 신호 | 보통 필요한 것 |
|---|---|
| `schema/*.schema.json` 필드 추가·삭제·의미 변경, `schemaVersion` 올림 | `data-contract.md` 갱신. Figma와 다른 이름·의미를 쓰면 ADR-0003 대조, 새 결정이면 ADR |
| `design/` 폴더 형식(파일 이름·위치) 변경 | `data-contract.md` 갱신 + 이식 영향 확인(다른 프로젝트가 따르는 형식이다) |
| `package.json`에 새 의존성·도구(검증 라이브러리, 번들러, 프레임워크, 테스트 도구) | 대안이 있던 선택이면 새 ADR. 기존 의존성 버전 올림은 필요 없음 |
| 설계 문서 §7 "빌더에게 맡기는 것"을 정함(뷰어 렌더링 방식, 빌드 도구, 1차 지원 노드 타입) | 새 ADR + 관련 architecture 문서 |
| 최상위 디렉토리 추가 | `repository-structure.md` 디렉토리 표에 한 줄. 새 종류의 구성 요소면 ADR. 훅의 `KNOWN_TOP_LEVEL`도 같이 고친다 |
| CLI 명령 추가·이름 변경·삭제 | `build-and-publish.md` CLI 표. ADR-0011 명령 목록과 어긋나면 ADR-0011 갱신 |
| `build` 단계, 게시 한도, 자산 처리 방식 변경 | `build-and-publish.md` + ADR-0007 |
| 아티팩트 게시 단위·slug 기록 방식 변경 | `build-and-publish.md` + ADR-0010 |
| 댓글 레코드 필드, 댓글 저장 위치 변경 | `build-and-publish.md` 댓글 절 + ADR-0006 |
| 확인 구조(갤러리, CI, 미리보기) 변경 | `build-and-publish.md` 확인 구조 표 + ADR-0012 |
| `docs/superpowers/specs/`의 결정을 번복하거나 이슈가 설계와 다르게 정함 | 해당 ADR 본문을 최종 상태로 갱신하거나 supersede |

신호가 아닌 것: 버그 수정, 기존 패턴을 따르는 새 화면·fixture·명령 내부 구현, 버전 올림, 오타. 이런 변경은 제안하지 않는다. 제안이 잦으면 무시당한다.

코드가 생겨 "구현 전" 표시가 있는 절과 맞춰 볼 수 있게 되면, 그 문서의 `verified`·`related_code` 채우기도 함께 제안한다.

## Procedure

1. **기존 문서를 찾는다.** 새로 쓰기 전에 이미 다룬 문서가 있는지 본다.

   ```bash
   sed -n '/^| \[/p' docs/adr/README.md                # ADR 인덱스
   grep -rln '<키워드>' docs/adr docs/architecture docs/superpowers/specs
   ```

   ADR frontmatter의 `related_architecture`와 architecture 문서의 `related_adr`로 짝을 따라간다.

2. **어느 경우인지 고른다.**
   - 기존 결정 안의 변경: architecture 문서만 고친다.
   - 기존 결정을 보강하거나 번복: 그 ADR 본문을 최종 상태로 고친다. 이력을 쌓지 않는다(`docs/adr/template.md` 작성 규칙).
   - 기존 결정을 대체: 새 ADR + 구 ADR `status: superseded`, `superseded_by`.
   - 새 결정: 새 ADR + 관련 architecture 문서.

3. **제안을 보여 준다.** 쓰지 않고 아래 형식으로 사용자에게 묻는다. 신호가 여럿이면 신호마다 한 블록.

   ```
   문서 갱신 제안
   - 신호: <무엇을 바꿨나>
   - 기존 문서: <ADR-NNNN, architecture/<id>.md 또는 "없음">
   - 제안: <새 ADR "NNNN-<slug>" | ADR-NNNN 본문 갱신 | architecture/<id>.md의 <절> 갱신>
   - 담을 내용: <결정 한 문장, 검토한 대안, 바뀌는 규칙>
   - 지금 쓸까요, 이 PR 뒤로 미룰까요?
   ```

   결정 자체가 아직 안 정해졌으면 쓰지 말고, 사용자에게 결정을 묻거나 GitHub 이슈로 남길지 묻는다.

4. **받아들이면 쓴다.**
   - 새 ADR: `docs/adr/template.md`를 복사한다. 번호는 인덱스의 마지막 번호 + 1. `docs/adr/README.md` 인덱스에 같은 커밋으로 한 줄 추가한다.
   - architecture 문서: `docs/architecture/template.md` frontmatter를 따른다. 코드와 대조했으면 `verified`를 오늘 날짜로 바꾼다. 새 문서면 `docs/architecture/README.md` 표에 한 줄 추가한다.
   - 양쪽 frontmatter를 함께 고친다: 문서의 `related_adr`, ADR의 `related_architecture`(문서 `id`).
   - 짝이 맞는지 확인한다. 아래가 아무것도 출력하지 않아야 한다.

     ```bash
     for f in docs/adr/0*.md; do id=$(sed -n 's/^id: //p' "$f")
       for a in $(sed -n 's/^related_architecture: \[\(.*\)\]/\1/p' "$f" | tr -d ' ' | tr ',' ' '); do
         grep -q "$id" "docs/architecture/$a.md" 2>/dev/null || echo "$id -> $a 짝 없음"; done; done
     ```

## Writing rules

- 근거는 파일명 + 심볼명으로 쓴다. 라인번호, 파일 개수, 사용 횟수, 진행률은 쓰지 않는다(`docs/adr/README.md`).
- 표의 단일 출처는 architecture 문서다. ADR에 디렉토리 표나 명령 표를 복사하지 않고 링크한다.
- `deciders`에 실명을 쓰지 않는다. 공개 저장소다.
- 코드에서 바로 나오는 사실은 쓰지 않는다. 왜 그렇게 했는지, 무엇을 하지 않기로 했는지를 쓴다.
- 대안을 기각하는 근거는 정확성, 확장성, 안정성이다. 구현 난도는 근거가 아니다.
