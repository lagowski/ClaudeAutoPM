#!/usr/bin/env python3
"""PostToolUse (Edit|Write|MultiEdit) on *.cs / *.csproj: build and format-check the project.

1. Find the nearest .csproj (the file itself, or walking up from the .cs file to the repo root).
2. `dotnet build <proj> -nologo -clp:ErrorsOnly`  -> on failure: block with the first 20 lines.
3. For .cs files: `dotnet format <proj> --verify-no-changes --include <file>` (run from the
   project dir, file path relative to it) -> on failure: block with the first 20 lines.
Skips with a note (never blocks) when dotnet is not installed, no project is found, or a
command times out (AUTOPM_DOTNET_CHECK_TIMEOUT seconds per command, default 240).
dotnet binary: AUTOPM_DOTNET_DOTNET or `dotnet` on PATH. Mode: AUTOPM_DOTNET_CHECK_EDIT=block|warn|off.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _common as c  # noqa: E402

HOOK = "check_edit"
MAX_LINES = 20


def find_project(target: Path, root: Path) -> Path | None:
    if target.suffix == ".csproj":
        return target
    d = target.parent
    while True:
        projs = sorted(d.glob("*.csproj"))
        if projs:
            return projs[0]
        if d == root or d.parent == d or not c.is_within(d, root):
            return None
        d = d.parent


def first_lines(text: str) -> str:
    lines = [l for l in text.splitlines() if l.strip()]
    out = "\n".join(lines[:MAX_LINES])
    if len(lines) > MAX_LINES:
        out += f"\n... ({len(lines) - MAX_LINES} more lines)"
    return out


def run(cmd: list[str], cwd: Path, timeout: int):
    return subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True, timeout=timeout)


def main(event: dict) -> None:
    raw = c.target_file(event)
    if not raw or not (raw.endswith(".cs") or raw.endswith(".csproj")):
        return
    if c.mode(HOOK, event) == "off":
        return
    root = c.repo_root(event.get("cwd"))
    target = c.resolve_path(raw, Path(event.get("cwd") or root))
    dotnet = os.environ.get("AUTOPM_DOTNET_DOTNET") or shutil.which("dotnet")
    if not dotnet:
        c.note("PostToolUse", f"[{c.KIT_NAME} {HOOK}] dotnet SDK not found; build/format "
                              "check skipped.")
        return
    proj = find_project(target, root)
    if not proj:
        c.note("PostToolUse", f"[{c.KIT_NAME} {HOOK}] no .csproj found for {raw}; check skipped.")
        return
    timeout = int(os.environ.get("AUTOPM_DOTNET_CHECK_TIMEOUT", "240"))
    try:
        build = run([dotnet, "build", str(proj), "-nologo", "-clp:ErrorsOnly"], proj.parent, timeout)
        if build.returncode != 0:
            c.refuse(event, HOOK, f"dotnet build {proj.name} failed:\n"
                                  + first_lines(build.stdout + "\n" + build.stderr))
            return
        if target.suffix == ".cs":
            include = os.path.relpath(target, proj.parent)
            fmt = run([dotnet, "format", str(proj), "--verify-no-changes", "--include", include],
                      proj.parent, timeout)
            if fmt.returncode != 0:
                c.refuse(event, HOOK, f"dotnet format --verify-no-changes failed for {include} "
                                      f"(run `dotnet format {proj.name} --include {include}`):\n"
                                      + first_lines(fmt.stdout + "\n" + fmt.stderr))
                return
    except subprocess.TimeoutExpired as exc:
        c.note("PostToolUse", f"[{c.KIT_NAME} {HOOK}] timed out after {timeout}s "
                              f"({' '.join(map(str, exc.cmd[:2]))}); check skipped.")
        return
    except OSError as exc:
        c.note("PostToolUse", f"[{c.KIT_NAME} {HOOK}] could not run dotnet: {exc}; check skipped.")
        return


if __name__ == "__main__":
    c.run_main(main)
