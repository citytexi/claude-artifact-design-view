# Architecture

디자인 뷰 키트의 구조와 규칙 문서를 모은다. (저장소 구조, 데이터 계약, 빌드·확인·게시 흐름)

> **참고** — 모든 주장은 **파일명 + 심볼명(함수/타입/필드)** 으로 근거를 표시하고, 추정은 **Assumption** 라벨을 붙인다.
>
> **라인번호와 수치(파일 수·진행률·사용 횟수)는 적지 않는다.** 커밋마다 바뀌어 금방 거짓이 된다.
>
> `architecture/`는 "어떻게/어디"(구현 가이드)를, `adr/`는 "왜"(결정·대안)를 다룬다. 서로 보완한다.
>
> **현재 상태:** 코드가 아직 없다. 아래 문서는 설계 문서와 이슈에서 정해진 범위만 적었고, "구현 전" 표시가 있는 절은 구현하면서 코드와 대조해 고친다.

| 문서 | 내용 | 관련 ADR |
|------|------|------|
| [repository-structure.md](repository-structure.md) | 최상위 디렉토리와 역할, 다른 프로젝트가 가져가는 것 | 0005, 0007, 0011, 0012 |
| [data-contract.md](data-contract.md) | `design/` 폴더 형식, 파일별 역할, 스키마 규칙, 출처별 변환기 | 0001, 0002, 0003, 0004, 0008, 0009 |
| [data-schema.md](data-schema.md) | 파일별 필드 명세, 1차 지원 노드 타입, 토큰 바인딩, Figma와 다른 점, `validate`가 검사할 파일 사이 규칙 | 0001, 0003, 0004, 0008, 0013 |
| [build-and-publish.md](build-and-publish.md) | CLI 명령, `build` 단계, 확인 구조, 아티팩트 게시와 댓글 | 0005, 0006, 0007, 0010, 0011, 0012 |

ADR과 architecture 문서는 서로 링크한다. 문서 frontmatter의 `related_adr`와 ADR의 `related_architecture`(문서 `id`)를 함께 고친다. 문서 `id`를 바꾸면 그 id를 적은 ADR도 고친다.

새 디렉토리나 새 영역(뷰어 구조, 스키마 상세 등)이 코드로 생기면 문서를 추가한다. 코드가 없는 영역의 문서를 미리 만들지 않는다. 언제 무엇을 추가할지는 `.claude/skills/propose-doc-update/SKILL.md`가 제안한다.

## Frontmatter (필수)

모든 architecture 문서는 YAML frontmatter를 단다(형식 권위: [`template.md`](template.md)). 필드: `id` · `title` · `category`(=architecture) · `status`(**living / superseded / deprecated**) · `verified`(코드 대조일, 대조할 코드가 없으면 비움) · `related_spec` · `related_adr` · `related_architecture` · `related_code`(심볼명, 라인번호 금지) · `tags`.
