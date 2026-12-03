# Architecture Decision Records

이 디렉토리는 디자인 뷰 키트의 주요 구조 결정을 기록한다.

> ADR 형식: [Michael Nygard의 경량 ADR](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) 기반
>
> 형식 권위 출처: [`template.md`](template.md)

| ADR | Title | Status | Date | Postscript |
|-----|-------|--------|------|-----------|
| [0001](0001-json-and-json-schema.md) | 데이터 형식은 JSON + JSON Schema | accepted | 2026-12-03 | |
| [0002](0002-single-schema-source-converters.md) | 원본 스키마 하나와 출처별 변환기 | accepted | 2026-12-03 | |
| [0003](0003-figma-rest-node-subset.md) | 스키마는 Figma REST API 노드 구조의 부분집합 | accepted | 2026-12-03 | |
| [0004](0004-dtcg-tokens-and-resolver.md) | 토큰은 DTCG 2025.10 + Resolver 모듈 | accepted | 2026-12-03 | |
| [0005](0005-source-of-truth-in-project-repo.md) | 원본은 각 프로젝트 저장소, 수정은 PR | accepted | 2026-12-03 | |
| [0006](0006-comments-on-artifact-db.md) | 댓글은 아티팩트 `db` 기반 자체 구현 | accepted | 2026-12-03 | |
| [0007](0007-split-source-single-html-build.md) | 원본은 파일 분리, 빌드에서 단일 HTML | accepted | 2026-12-03 | |
| [0008](0008-absolute-coordinates-required.md) | 배치 기준은 절대 좌표, 필수 | accepted | 2026-12-03 | |
| [0009](0009-figma-import-via-mcp.md) | Figma 가져오기는 Figma MCP 플러그인 API | accepted | 2026-12-03 | |
| [0010](0010-one-artifact-per-project.md) | 프로젝트당 아티팩트 하나, 같은 slug로 재게시 | accepted | 2026-12-03 | |
| [0011](0011-kit-as-npm-cli.md) | 키트를 npm 패키지(CLI)로 배포 | accepted | 2026-12-03 | |
| [0012](0012-verification-gallery-tests-preview.md) | 확인 구조는 검증 갤러리 + 자동 테스트 + 미리보기 | accepted | 2026-12-03 | |
| [0013](0013-schema-v1-scope.md) | 스키마 1차 범위는 닫힌 필드, 제한된 노드 타입, 정수 버전 | accepted | 2026-12-03 | |
| [0014](0014-cli-typescript-ajv-vitest.md) | CLI는 TypeScript + Ajv + Vitest, 루트 npm workspaces | accepted | 2026-12-03 | |

## 작성 가이드

- 파일명: `NNNN-kebab-case-title.md` (예: `0001-json-and-json-schema.md`)
- 번호는 4자리, 순차 증가
- Status: `proposed` / `accepted` / `superseded` / `deprecated`
- 결정이 다른 ADR을 대체하면 Postscript에 supersede 관계를 적는다
- 새 ADR을 추가하면 위 인덱스 표에 한 줄 등록한다 (ADR 파일과 README 인덱스는 같은 커밋)
- 짝이 되는 architecture 문서를 frontmatter `related_architecture`(문서 `id`)에 적고, 그 문서의 `related_adr`에도 이 ADR을 적는다
- 작업 중 구조 변경에서 ADR을 제안하는 절차는 `.claude/skills/propose-doc-update/SKILL.md`가 맡는다
- 추천·결정 기준은 정확성, 확장성, 안정성이다. 구현 난도로 대안을 고르거나 기각하지 않는다

## 라인번호·수치 금지 규칙 (가장 중요)

이 디렉토리는 **"왜 이렇게 결정했는가"** 만 기록한다. 코드와 함께 바뀌어 금방 거짓이 되는 정보는 적지 않는다.

**적지 말 것:**
- **라인번호**: `build.ts:34` 같은 `:NN`. 리팩터링 한 번에 전부 어긋난다.
- **파일·화면·노드 개수**: "fixture 40개", "노드 타입 12종".
- **진행률·비율**: "약 70% 구현".
- **사용 횟수**: "특정 함수 20회 호출".

**적을 것 (안정적):**
- **파일명 + 심볼명**: `cli/src/build.ts`의 `buildBundle`. 심볼명은 라인보다 훨씬 오래 산다.
- **설계 결정·대안·트레이드오프**: ADR의 본질. 결정이 바뀌지 않는 한 유효하다.
- **방향성**: "A에서 B로 수렴", 수치 없이.

현재 수치가 필요하면 코드에서 직접 잰다.

```bash
# fixture 수
find fixtures -name '*.json' | wc -l
# 특정 함수 사용 횟수
grep -rE '\bbuildBundle\b' cli | wc -l
```

**왜:** 한 번 거짓이 된 수치가 섞이면 문서 전체를 믿을 수 없게 된다. 검증할 수 없는 라인번호 대신 검증할 수 있는 심볼명만 남긴다.

## Frontmatter (필수)

모든 ADR은 YAML frontmatter를 단다(형식 권위: [`template.md`](template.md)). 필드: `id`(ADR-NNNN) · `title` · `status`(**proposed / accepted / superseded / deprecated**) · `date` · `deciders`(팀/역할, **실명 금지**) · `supersedes` · `superseded_by` · `related_adr` · `related_spec` · `related_architecture` · `tags`. 대체하면 구 문서에 `superseded` + `superseded_by`, 신 문서에 `supersedes`를 적는다.
