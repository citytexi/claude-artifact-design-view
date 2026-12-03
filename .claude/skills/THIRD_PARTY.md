# 외부 스킬 출처

이 폴더와 `.claude/agents/`의 일부 파일은 외부 저장소에서 가져왔다. 플러그인으로 설치하면 모든 프로젝트에 적용되므로, 이 저장소에서만 쓰도록 파일을 복사해 두었다.

| 스킬 | 원본 저장소 | 커밋 | 라이선스 | 원본 경로 | 이 저장소 경로 |
| --- | --- | --- | --- | --- | --- |
| hallmark | https://github.com/Nutlope/hallmark | `04977e15f3dfd6ee4b74c887dac3eb52665d6c92` | MIT (`hallmark/LICENSE`) | `skills/hallmark/` | `.claude/skills/hallmark/` |
| impeccable | https://github.com/pbakaus/impeccable | `1f09754570b3c56441a3a6af2dfb7b8e7fbe7d56` | Apache-2.0 (`impeccable/LICENSE`, `impeccable/NOTICE.md`) | `.claude/skills/impeccable/` | `.claude/skills/impeccable/` |
| impeccable 에이전트 | https://github.com/pbakaus/impeccable | 위와 같음 | Apache-2.0 | `.claude/agents/impeccable-*.md` | `.claude/agents/impeccable-*.md` |

## 수정 사항

원본 파일은 고치지 않았다. 다음만 다르다.

- impeccable 저장소 루트의 `LICENSE`, `NOTICE.md`를 `impeccable/` 스킬 폴더에 추가했다.
- impeccable 저장소의 `.claude/settings.json` 훅(SessionStart, PostToolUse, Stop)은 가져오지 않았다. 이 훅은 편집할 때마다 내려받은 바이너리를 실행한다. 필요하면 따로 추가한다.

## 업데이트

원본 저장소의 새 커밋을 받아 같은 경로에 덮어쓴 뒤, 위 표의 커밋을 바꾼다.

```bash
git clone --depth 1 https://github.com/Nutlope/hallmark.git /tmp/hallmark
rm -rf .claude/skills/hallmark && cp -R /tmp/hallmark/skills/hallmark .claude/skills/hallmark

git clone --depth 1 https://github.com/pbakaus/impeccable.git /tmp/impeccable
rm -rf .claude/skills/impeccable && cp -R /tmp/impeccable/.claude/skills/impeccable .claude/skills/impeccable
cp /tmp/impeccable/LICENSE /tmp/impeccable/NOTICE.md .claude/skills/impeccable/
cp /tmp/impeccable/.claude/agents/impeccable-*.md .claude/agents/
```
