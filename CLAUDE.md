# claude-artifact-design-view

## 브랜치 정책: git flow

- `main`: 배포된 코드. 릴리스·핫픽스 머지와 `vX.Y.Z` 태그만 들어간다.
- `develop`: 통합 브랜치이자 GitHub 기본 브랜치. 새 PR은 기본으로 여기로 간다.
- 모든 변경은 작업 브랜치에서 PR로 들어간다. 그래야 변경마다 리뷰와 CI를 거치고, `main`에는 릴리스 단위로만 코드가 들어간다.
- PR이 머지되면 원격 head 브랜치는 자동 삭제된다(저장소 설정).

브랜치를 만들거나, 커밋·PR·릴리스·핫픽스·태그 작업을 하기 전에 `git-flow` 스킬(`.claude/skills/git-flow/SKILL.md`)을 따른다. PR을 머지하거나 머지 뒤 이슈를 현행화할 때는 `merge-pr` 스킬(`.claude/skills/merge-pr/SKILL.md`)을 따른다.

## 문서

- 구조 결정(왜)은 `docs/adr/`, 현재 구조와 규칙(어떻게/어디)은 `docs/architecture/`에 있다. 작업 전에 관련 문서를 읽는다.
- 스키마, 의존성, 최상위 디렉토리, CLI 명령, 빌드·게시 방식, 설계 결정을 바꾸면 `propose-doc-update` 스킬(`.claude/skills/propose-doc-update/SKILL.md`)을 따른다. 문서는 제안만 하고, 사용자가 받아들이면 쓴다.

## 커밋

- Conventional Commits 형식: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`.
- 푸시, PR 생성, 머지, 태그 푸시는 다른 사람에게 보이고 되돌리기 어렵다. 사용자가 요청한 범위까지만 한다.
