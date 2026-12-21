#!/usr/bin/env python3
"""PreToolUse (Edit|Write|MultiEdit|NotebookEdit): edits only to files in the issue's scope.

Decision, in order:
1. Target is a kit file (kit dir, copy-installed agents/skills, .claude/autopm-dotnet.json)
   -> deny, always (no mode can turn this off).
2. Target is the scope file itself -> deny (the brief is not widened by the agent).
3. Target under the system temp dir -> allow.
4. No scope file (AUTOPM_DOTNET_SCOPE_FILE or .claude/scope.md) -> allow with a warning.
5. Scope file without a fenced block under '## Scope' -> deny (scope is unreadable).
6. Target (relative to git repo root) matches an entry -> allow; else deny.
   Entries: exact path, 'dir/' prefix, or glob ('*', '?', '**').
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _common as c  # noqa: E402

HOOK = "scope_guard"


def main(event: dict) -> None:
    raw = c.target_file(event)
    if not raw:
        return
    root = c.repo_root(event.get("cwd"))
    target = c.resolve_path(raw, Path(event.get("cwd") or root))

    if c.is_kit_file(target, root):
        c.pre_deny(f"[{c.KIT_NAME} {HOOK}] {target} is a kit file; the kit is never edited "
                   "from a session. Change it in the kit repository.")
        return

    sf = c.scope_file(root)
    if sf.exists() and target == sf:
        c.refuse(event, HOOK, f"{target} is the issue scope file; ask the owner to widen the scope.")
        return

    if any(c.is_within(target, t) for t in c.temp_dirs()):
        return

    if not sf.exists():
        c.pre_warn(f"[{c.KIT_NAME} {HOOK}] no scope file ({sf}); edits are not scope-checked.")
        return

    entries = c.parse_scope(sf.read_text(encoding="utf-8", errors="replace"))
    if entries is None:
        c.refuse(event, HOOK, f"{sf} has no fenced block under '## Scope'; cannot tell which "
                              "files are in scope.")
        return

    if not c.is_within(target, root):
        c.refuse(event, HOOK, f"{target} is outside the repository {root} and not in the temp dir.")
        return

    rel = target.relative_to(root).as_posix()
    if c.scope_matches(rel, entries):
        return
    listed = "\n".join(f"  {e}" for e in entries) or "  (empty)"
    c.refuse(event, HOOK, f"{rel} is not in the issue scope ({sf.name}). In scope:\n{listed}\n"
                          "Stay in scope, or report the needed file under LEFT.")


if __name__ == "__main__":
    c.run_main(main)
