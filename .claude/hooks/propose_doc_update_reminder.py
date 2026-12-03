#!/usr/bin/env python3
"""PostToolUse hook: remind Claude to run the propose-doc-update skill after a structural edit.

Structural files:
- schema/*.schema.json (the kit's data contract)
- package.json (new dependency or tool; node_modules excluded)
- .github/workflows/ (verification and CI)
- docs/superpowers/specs/ (design decisions)
- any file under a top-level directory that docs/architecture/repository-structure.md does not list

It only adds context; it never blocks the edit. Each file reminds at most once per session,
so a long edit loop on the same file does not repeat the message.

Stdlib only. Any error exits 0 without output: a broken reminder must not break editing.
"""
import json
import os
import re
import sys
import tempfile
from pathlib import Path

STRUCTURAL = (
    re.compile(r"(^|/)schema/[^/]+\.schema\.json$"),
    re.compile(r"^(?!.*(^|/)node_modules/)(.*/)?package\.json$"),
    re.compile(r"^\.github/workflows/"),
    re.compile(r"^docs/superpowers/specs/"),
)

# Top-level directories listed in docs/architecture/repository-structure.md, plus build output
# and tool working directories. A file under any other top-level directory is a new directory.
KNOWN_TOP_LEVEL = {
    "schema",
    "viewer",
    "cli",
    "fixtures",
    "gallery",
    "tests",
    "examples",
    "docs",
    ".claude",
    ".github",
    ".git",
    "node_modules",
    "dist",
    ".impeccable",
    ".superpowers",
}

MESSAGE = (
    "Structural file changed: {path} ({reason}). Before finishing, follow the `propose-doc-update` "
    "skill: check whether this change needs a new ADR (docs/adr/) or an architecture doc update "
    "(docs/architecture/). Propose only; do not write the docs until the user agrees. "
    "Skip silently if it is only a version bump or a change that follows an existing pattern."
)


def relative_path(file_path: str, project_dir: str) -> str:
    try:
        return Path(file_path).resolve().relative_to(Path(project_dir).resolve()).as_posix()
    except ValueError:
        return ""


def structural_reason(rel: str) -> str:
    if any(p.search(rel) for p in STRUCTURAL):
        return "structural file"
    if "/" in rel and rel.split("/", 1)[0] not in KNOWN_TOP_LEVEL:
        return "new top-level directory"
    return ""


def already_reminded(session_id: str, rel: str) -> bool:
    safe_session = re.sub(r"[^A-Za-z0-9_-]", "_", session_id) or "unknown"
    marker = Path(tempfile.gettempdir()) / f"design-view-doc-reminder-{safe_session}"
    seen = set(marker.read_text().splitlines()) if marker.exists() else set()
    if rel in seen:
        return True
    with marker.open("a") as f:
        f.write(rel + "\n")
    return False


def main() -> None:
    payload = json.load(sys.stdin)
    tool_input = payload.get("tool_input") or {}
    file_path = tool_input.get("file_path") or tool_input.get("notebook_path")
    if not file_path:
        return
    project_dir = os.environ.get("CLAUDE_PROJECT_DIR") or payload.get("cwd") or os.getcwd()
    rel = relative_path(file_path, project_dir)
    if not rel:
        return  # outside the project
    reason = structural_reason(rel)
    if not reason:
        return
    if already_reminded(str(payload.get("session_id", "")), rel):
        return
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PostToolUse",
                    "additionalContext": MESSAGE.format(path=rel, reason=reason),
                }
            }
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception:  # noqa: BLE001 - a reminder must never fail the tool call
        pass
    sys.exit(0)
