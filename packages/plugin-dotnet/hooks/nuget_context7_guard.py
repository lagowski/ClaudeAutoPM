#!/usr/bin/env python3
"""PreToolUse (Edit|Write|MultiEdit) on *.csproj / Directory.Packages.props:
a NEW PackageReference/PackageVersion needs the package's docs read through Context7 first.

New package = an Include="X" in the new text that is not in the replaced text nor already in
the file (version bumps of a package already referenced are not new).
Allowed when, for every new package, either
- <cache>/context7-seen.tsv has it from the last 7 days (package<TAB>epoch<TAB>session), or
- the session transcript (transcript_path, JSONL) has a Context7 tool call
  (tool name containing "context7" and resolve-library-id / query-docs) whose input or result
  mentions the package (case-insensitive); it is then added to context7-seen.tsv.
Otherwise denied. Mode: AUTOPM_DOTNET_NUGET_CONTEXT7_GUARD=block|warn|off.
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _common as c  # noqa: E402

HOOK = "nuget_context7_guard"
TTL_SECONDS = 7 * 24 * 3600
PKG = re.compile(r"<\s*Package(?:Reference|Version)\b[^>]*?\bInclude\s*=\s*[\"']([^\"']+)[\"']",
                 re.IGNORECASE | re.DOTALL)
C7_TOOLS = ("resolve-library-id", "resolve_library_id", "query-docs", "query_docs",
            "get-library-docs", "get_library_docs")


def packages(text: str) -> set[str]:
    return {m.group(1).strip().lower() for m in PKG.finditer(text or "")}


def new_packages(event: dict, target: Path) -> set[str]:
    ti = event.get("tool_input") or {}
    try:
        existing = packages(target.read_text(encoding="utf-8", errors="replace"))
    except OSError:
        existing = set()
    tool = event.get("tool_name")
    pairs = []
    if tool == "Write":
        pairs.append(("", ti.get("content") or ""))
    elif tool == "MultiEdit":
        for e in ti.get("edits") or []:
            pairs.append((e.get("old_string") or "", e.get("new_string") or ""))
    else:
        pairs.append((ti.get("old_string") or "", ti.get("new_string") or ""))
    found: set[str] = set()
    for old, new in pairs:
        found |= packages(new) - packages(old)
    return found - existing


def seen_file() -> Path:
    return c.cache_dir() / "context7-seen.tsv"


def load_seen(now: float) -> dict[str, tuple[float, str]]:
    seen: dict[str, tuple[float, str]] = {}
    try:
        for line in seen_file().read_text(encoding="utf-8").splitlines():
            parts = line.split("\t")
            if len(parts) >= 2:
                try:
                    ts = float(parts[1])
                except ValueError:
                    continue
                if now - ts <= TTL_SECONDS:
                    seen[parts[0].lower()] = (ts, parts[2] if len(parts) > 2 else "")
    except OSError:
        pass
    return seen


def save_seen(seen: dict[str, tuple[float, str]]) -> None:
    lines = [f"{pkg}\t{int(ts)}\t{sess}" for pkg, (ts, sess) in sorted(seen.items())]
    seen_file().write_text("\n".join(lines) + "\n", encoding="utf-8")


def context7_text(transcript_path: str | None) -> str:
    """Inputs and results of the Context7 doc tools found in the transcript, lower-cased."""
    ids: set[str] = set()
    chunks: list[str] = []
    entries = list(c.iter_transcript(transcript_path))
    for entry in entries:
        for item in c.message_content(entry):
            if not isinstance(item, dict) or item.get("type") != "tool_use":
                continue
            name = str(item.get("name") or "").lower()
            if "context7" in name and any(t in name for t in C7_TOOLS):
                ids.add(str(item.get("id")))
                chunks.append(json.dumps(item.get("input") or {}))
    for entry in entries:
        for item in c.message_content(entry):
            if isinstance(item, dict) and item.get("type") == "tool_result" \
                    and str(item.get("tool_use_id")) in ids:
                chunks.append(json.dumps(item.get("content")))
    return "\n".join(chunks).lower()


def mentions(text: str, pkg: str) -> bool:
    return re.search(r"(?<![a-z0-9.])" + re.escape(pkg) + r"(?![a-z0-9])", text) is not None


def main(event: dict) -> None:
    raw = c.target_file(event)
    if not raw:
        return
    name = Path(raw).name
    if not (name.endswith(".csproj") or name == "Directory.Packages.props"):
        return
    root = c.repo_root(event.get("cwd"))
    target = c.resolve_path(raw, Path(event.get("cwd") or root))
    pkgs = new_packages(event, target)
    if not pkgs:
        return
    now = time.time()
    seen = load_seen(now)
    missing = [p for p in sorted(pkgs) if p not in seen]
    if missing:
        text = context7_text(event.get("transcript_path"))
        for p in list(missing):
            if text and mentions(text, p):
                seen[p] = (now, str(event.get("session_id") or ""))
                missing.remove(p)
        save_seen(seen)
    if missing:
        c.refuse(event, HOOK, "new package(s) " + ", ".join(missing) + " added without reading "
                 "their docs. Run Context7 resolve-library-id and query-docs for each package "
                 "first (and the reuse-first check: is it needed at all?).")


if __name__ == "__main__":
    c.run_main(main)
