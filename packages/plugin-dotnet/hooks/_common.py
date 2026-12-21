"""Shared helpers for the autopm-dotnet hooks. Python 3 standard library only.

Output formats follow the Claude Code hooks reference (code.claude.com/docs/en/hooks):
- PreToolUse deny:  {"hookSpecificOutput": {"hookEventName": "PreToolUse",
                     "permissionDecision": "deny", "permissionDecisionReason": "..."}}
- PostToolUse/Stop block: {"decision": "block", "reason": "..."}
- systemMessage: a warning shown to the user; additionalContext: a note for Claude.
Every hook exits 0 and decides through the JSON it prints.
"""
from __future__ import annotations

import fnmatch
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

KIT_ROOT = Path(__file__).resolve().parent.parent
KIT_NAME = "autopm-dotnet"
CONFIG_REL = ".claude/autopm-dotnet.json"
DEFAULT_SCOPE_REL = ".claude/scope.md"
# Files a copy-install puts outside the kit directory; they count as kit files too.
KIT_COPY_PATHS = (
    ".claude/agents/dotnet-architect.md",
    ".claude/agents/xunit-tdd-tester.md",
    ".claude/agents/efcore-specialist.md",
    ".claude/agents/dotnet-reviewer.md",
    ".claude/skills/red-green-refactor/",
    ".claude/skills/write-adr/",
    ".claude/skills/reuse-first/",
    ".claude/skills/close-report/",
    ".claude/skills/dotnet-standards/",
    CONFIG_REL,
)
MODES = ("block", "warn", "off")


# ---------------------------------------------------------------- io
def read_event() -> dict:
    raw = sys.stdin.read()
    if not raw.strip():
        return {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def emit(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj))
    sys.stdout.write("\n")


def pre_deny(reason: str) -> None:
    emit({"hookSpecificOutput": {"hookEventName": "PreToolUse",
                                 "permissionDecision": "deny",
                                 "permissionDecisionReason": reason}})


def pre_warn(message: str) -> None:
    """No decision (normal permission flow) plus a visible warning."""
    emit({"systemMessage": message,
          "hookSpecificOutput": {"hookEventName": "PreToolUse", "additionalContext": message}})


def block(reason: str) -> None:
    """PostToolUse / Stop: decision block."""
    emit({"decision": "block", "reason": reason})


def note(event_name: str, message: str) -> None:
    emit({"systemMessage": message,
          "hookSpecificOutput": {"hookEventName": event_name, "additionalContext": message}})


def refuse(event: dict, hook: str, reason: str) -> None:
    """Deny (PreToolUse) or block (PostToolUse/Stop), honouring the hook's mode."""
    m = mode(hook, event)
    if m == "off":
        return
    name = event.get("hook_event_name") or "PreToolUse"
    if m == "warn":
        msg = f"[{KIT_NAME} {hook}: warn-only] {reason}"
        if name == "PreToolUse":
            pre_warn(msg)
        elif name in ("Stop", "SubagentStop"):
            # additionalContext on Stop keeps Claude working; warn-only must let it stop.
            emit({"systemMessage": msg})
        else:
            note(name, msg)
        return
    if name == "PreToolUse":
        pre_deny(f"[{KIT_NAME} {hook}] {reason}")
    else:
        block(f"[{KIT_NAME} {hook}] {reason}")


def run_main(fn) -> None:
    """Run a hook; an internal error never blocks work, it is shown as a warning."""
    try:
        fn(read_event())
    except Exception as exc:  # noqa: BLE001 - last-resort guard
        emit({"systemMessage": f"[{KIT_NAME}] hook error in {Path(sys.argv[0]).name}: {exc!r}"})
    sys.exit(0)


# ---------------------------------------------------------------- repo + paths
def repo_root(cwd: str | None) -> Path:
    base = Path(cwd or os.getcwd())
    try:
        out = subprocess.run(["git", "-C", str(base), "rev-parse", "--show-toplevel"],
                             capture_output=True, text=True, timeout=10)
        if out.returncode == 0 and out.stdout.strip():
            return Path(out.stdout.strip()).resolve()
    except (OSError, subprocess.SubprocessError):
        pass
    return base.resolve()


def resolve_path(p: str, base: Path) -> Path:
    path = Path(os.path.expanduser(p))
    if not path.is_absolute():
        path = base / path
    # resolve() on a non-existing file still normalises the existing parents.
    return path.resolve()


def is_within(path: Path, parent: Path) -> bool:
    try:
        path.relative_to(parent)
        return True
    except ValueError:
        return False


def temp_dirs() -> list[Path]:
    dirs = [Path(tempfile.gettempdir()).resolve()]
    extra = os.environ.get("AUTOPM_DOTNET_EXTRA_TMP", "")
    dirs += [Path(d).resolve() for d in extra.split(os.pathsep) if d]
    return dirs


def protected_paths(root: Path) -> list[Path]:
    paths = [KIT_ROOT]
    paths += [(root / rel).resolve() for rel in KIT_COPY_PATHS]
    return paths


def is_kit_file(path: Path, root: Path) -> bool:
    for prot in protected_paths(root):
        if path == prot or is_within(path, prot):
            return True
    return False


def target_file(event: dict) -> str | None:
    ti = event.get("tool_input") or {}
    for key in ("file_path", "notebook_path", "path"):
        if isinstance(ti.get(key), str) and ti[key]:
            return ti[key]
    return None


def is_test_path(path: Path | str) -> bool:
    """Test code: under a *Tests* / *.Tests project dir, a tests/ dir, or a *Tests.cs file."""
    parts = Path(path).parts
    for part in parts[:-1]:
        low = part.lower()
        if "tests" in low or low == "test":
            return True
    name = parts[-1] if parts else ""
    return bool(re.search(r"Tests?\.cs$", name))


# ---------------------------------------------------------------- config / mode
def load_config(root: Path) -> dict:
    cfg = root / CONFIG_REL
    try:
        data = json.loads(cfg.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def mode(hook: str, event: dict) -> str:
    """block|warn|off. Env AUTOPM_DOTNET_<HOOK> wins, then .claude/autopm-dotnet.json "modes"."""
    env = os.environ.get("AUTOPM_DOTNET_" + hook.upper())
    if env and env.lower() in MODES:
        return env.lower()
    cfg = load_config(repo_root(event.get("cwd")))
    val = str((cfg.get("modes") or {}).get(hook, "")).lower()
    return val if val in MODES else "block"


def cache_dir() -> Path:
    d = Path(os.environ.get("AUTOPM_DOTNET_CACHE_DIR") or Path.home() / ".cache" / KIT_NAME)
    d.mkdir(parents=True, exist_ok=True)
    return d


# ---------------------------------------------------------------- scope file
def scope_file(root: Path) -> Path:
    env = os.environ.get("AUTOPM_DOTNET_SCOPE_FILE")
    if env:
        return resolve_path(env, root)
    return (root / DEFAULT_SCOPE_REL).resolve()


def parse_scope(text: str) -> list[str] | None:
    """Entries of the first fenced block under '## Scope'. None if no such block."""
    lines = text.splitlines()
    in_section = False
    in_fence = False
    entries: list[str] = []
    for line in lines:
        stripped = line.strip()
        if not in_fence and re.match(r"^#{1,6}\s", stripped):
            if in_section:
                break
            in_section = bool(re.match(r"^##\s+scope\s*$", stripped, re.IGNORECASE))
            continue
        if not in_section:
            continue
        if stripped.startswith("```") or stripped.startswith("~~~"):
            if in_fence:
                return entries
            in_fence = True
            continue
        if in_fence and stripped and not stripped.startswith("#"):
            entries.append(stripped.lstrip("- ").strip())
    return None


def glob_to_regex(pattern: str) -> re.Pattern:
    i, out = 0, ""
    while i < len(pattern):
        c = pattern[i]
        if pattern.startswith("**/", i):
            out += "(?:.*/)?"
            i += 3
            continue
        if pattern.startswith("**", i):
            out += ".*"
            i += 2
            continue
        if c == "*":
            out += "[^/]*"
        elif c == "?":
            out += "[^/]"
        else:
            out += re.escape(c)
        i += 1
    return re.compile("^" + out + "$")


def scope_matches(rel: str, entries: list[str]) -> bool:
    for entry in entries:
        e = entry.strip()
        if e.startswith("./"):
            e = e[2:]
        if not e:
            continue
        if e.endswith("/"):
            if rel.startswith(e):
                return True
            continue
        if any(ch in e for ch in "*?["):
            if glob_to_regex(e).match(rel) or fnmatch.fnmatchcase(rel, e):
                return True
            continue
        if rel == e:
            return True
    return False


# ---------------------------------------------------------------- transcript
def iter_transcript(path: str | None):
    if not path:
        return
    try:
        with open(os.path.expanduser(path), encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    yield json.loads(line)
                except json.JSONDecodeError:
                    continue
    except OSError:
        return


def message_content(entry: dict) -> list:
    msg = entry.get("message") if isinstance(entry.get("message"), dict) else entry
    content = msg.get("content") if isinstance(msg, dict) else None
    if isinstance(content, list):
        return content
    if isinstance(content, str):
        return [{"type": "text", "text": content}]
    return []
