#!/usr/bin/env python3
"""Test first: production .cs edits wait for a recorded red test run.

Two events, one script:
- PostToolUse (Bash): a command matching `dotnet test` whose output shows failing tests
  records "red" in <cache>/<session_id>.json (cache: AUTOPM_DOTNET_CACHE_DIR or
  ~/.cache/autopm-dotnet). Failing tests are seen from: xUnit "[FAIL]", VSTest
  "Failed!  - Failed: N" / "Failed <Test> [", Microsoft.Testing.Platform "failed: N", or a
  compile error for a missing type/member (CS0246, CS0103, CS1061, CS0117, CS0234, CS1729,
  CS7036) located in a test file: "red by compilation" for a type that does not exist yet.
- PreToolUse (Edit|Write|MultiEdit) on a production .cs file (not under a *Tests* dir,
  tests/ dir, or a *Test(s).cs file): denied until this session recorded red.
Mode: AUTOPM_DOTNET_TEST_FIRST_GUARD=block|warn|off or .claude/autopm-dotnet.json "modes".
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _common as c  # noqa: E402

HOOK = "test_first_guard"
DOTNET_TEST = re.compile(r"(^|[\s;&|(])dotnet(\.exe)?\s+test\b")
RED_PATTERNS = [
    re.compile(r"\[FAIL\]"),
    re.compile(r"Failed!\s+-\s+Failed:\s*[1-9]"),
    re.compile(r"^\s*Failed\s+\S+\s+\[", re.MULTILINE),
    re.compile(r"^\s*failed:\s*[1-9]", re.MULTILINE | re.IGNORECASE),
    re.compile(r"\bFailed:\s*[1-9]\d*\s*,\s*Passed:"),
]
MISSING_SYMBOL = re.compile(
    r"^\s*(?P<file>[^\s(][^(]*?\.cs)\(\d+,\d+\):\s*error\s+(CS0246|CS0103|CS1061|CS0117|CS0234|"
    r"CS1729|CS7036)\b", re.MULTILINE)


def state_path(session_id: str) -> Path:
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", session_id or "no-session")
    return c.cache_dir() / f"{safe}.json"


def response_text(resp) -> str:
    if isinstance(resp, str):
        return resp
    if isinstance(resp, dict):
        parts = [str(resp.get(k) or "") for k in ("stdout", "stderr", "output", "error")]
        return "\n".join(parts)
    return json.dumps(resp) if resp is not None else ""


def red_evidence(output: str) -> str | None:
    for pat in RED_PATTERNS:
        m = pat.search(output)
        if m:
            line_start = output.rfind("\n", 0, m.start()) + 1
            line_end = output.find("\n", m.end())
            return output[line_start:line_end if line_end != -1 else None].strip()
    for m in MISSING_SYMBOL.finditer(output):
        if c.is_test_path(m.group("file").strip()):
            return m.group(0).strip()
    return None


def on_post_bash(event: dict) -> None:
    command = (event.get("tool_input") or {}).get("command") or ""
    if not DOTNET_TEST.search(command):
        return
    evidence = red_evidence(response_text(event.get("tool_response")))
    if not evidence:
        return
    path = state_path(event.get("session_id", ""))
    state = {"session_id": event.get("session_id"), "red": True,
             "red_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
             "command": command[:300], "evidence": evidence[:300]}
    path.write_text(json.dumps(state, indent=1), encoding="utf-8")
    c.emit({"hookSpecificOutput": {"hookEventName": "PostToolUse",
                                   "additionalContext": f"[{c.KIT_NAME}] red test run recorded: "
                                                        f"{evidence[:200]}"}})


def on_pre_edit(event: dict) -> None:
    raw = c.target_file(event)
    if not raw or not raw.endswith(".cs"):
        return
    root = c.repo_root(event.get("cwd"))
    target = c.resolve_path(raw, Path(event.get("cwd") or root))
    rel = target.relative_to(root) if c.is_within(target, root) else target
    if c.is_test_path(rel):
        return
    try:
        state = json.loads(state_path(event.get("session_id", "")).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        state = {}
    if state.get("red"):
        return
    c.refuse(event, HOOK, f"{rel} is production code and this session has no failing test yet. "
                          "Write the test first, run `dotnet test` and see it fail (red), then "
                          "change production code.")


def main(event: dict) -> None:
    name = event.get("hook_event_name")
    if name == "PostToolUse" and event.get("tool_name") == "Bash":
        on_post_bash(event)
    elif name == "PreToolUse":
        on_pre_edit(event)


if __name__ == "__main__":
    c.run_main(main)
