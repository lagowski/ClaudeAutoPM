#!/usr/bin/env python3
"""SessionStart: print "kit <VERSION> hooks <sha256>" and append it to .claude/kit-sessions.log.

The hash covers every file under hooks/ (sorted relative path + NUL + bytes + NUL), skipping
__pycache__ and *.pyc, so CI can prove which kit version and which hook code ran.
Plain stdout on SessionStart is added to Claude's context.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _common as c  # noqa: E402


def hooks_sha256(hooks_dir: Path) -> str:
    h = hashlib.sha256()
    files = sorted(p for p in hooks_dir.rglob("*")
                   if p.is_file() and "__pycache__" not in p.parts and p.suffix != ".pyc")
    for p in files:
        h.update(p.relative_to(hooks_dir).as_posix().encode())
        h.update(b"\0")
        h.update(p.read_bytes())
        h.update(b"\0")
    return h.hexdigest()


def probe_line() -> str:
    try:
        version = (c.KIT_ROOT / "VERSION").read_text(encoding="utf-8").strip()
    except OSError:
        version = "unknown"
    return f"kit {version} hooks {hooks_sha256(c.KIT_ROOT / 'hooks')}"


def main(event: dict) -> None:
    line = probe_line()
    print(line)
    root = c.repo_root(event.get("cwd"))
    log = root / ".claude" / "kit-sessions.log"
    try:
        log.parent.mkdir(parents=True, exist_ok=True)
        stamp = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
        with log.open("a", encoding="utf-8") as fh:
            fh.write(f"{stamp}\t{event.get('session_id', '')}\t{event.get('source', '')}\t{line}\n")
    except OSError as exc:
        print(f"[{c.KIT_NAME}] could not write {log}: {exc}")


if __name__ == "__main__":
    c.run_main(main)
