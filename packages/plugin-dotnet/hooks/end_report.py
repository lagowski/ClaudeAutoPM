#!/usr/bin/env python3
"""Stop: when working an issue (a scope file exists), the last assistant message must carry
the fixed report sections DONE, TESTS, LEFT, CAN CLOSE (each at the start of a line,
optionally as a Markdown heading or bold). Otherwise block stopping with the list of missing
sections. No scope file -> no check. The last message is `last_assistant_message`, falling
back to the last assistant text in transcript_path. Claude Code ends the turn anyway after 8
consecutive stop-hook continuations. Mode: AUTOPM_DOTNET_END_REPORT=block|warn|off.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _common as c  # noqa: E402

HOOK = "end_report"
SECTIONS = ("DONE", "TESTS", "LEFT", "CAN CLOSE")


def has_section(text: str, name: str) -> bool:
    pat = r"(?m)^[ \t>]*(?:#{1,6}[ \t]*)?(?:\*\*|__)?" + re.escape(name).replace(r"\ ", r"[ \t]+") \
          + r"(?:\*\*|__)?[ \t]*(?::|$|\*\*:|—|-)"
    return re.search(pat, text) is not None


def last_text_from_transcript(path: str | None) -> str:
    last = ""
    for entry in c.iter_transcript(path):
        role = entry.get("type") or (entry.get("message") or {}).get("role")
        if role != "assistant":
            continue
        texts = [i.get("text", "") for i in c.message_content(entry)
                 if isinstance(i, dict) and i.get("type") == "text"]
        if any(t.strip() for t in texts):
            last = "\n".join(texts)
    return last


def main(event: dict) -> None:
    root = c.repo_root(event.get("cwd"))
    if not c.scope_file(root).exists():
        return
    text = event.get("last_assistant_message")
    if not isinstance(text, str) or not text.strip():
        text = last_text_from_transcript(event.get("transcript_path"))
    missing = [s for s in SECTIONS if not has_section(text or "", s)]
    if missing:
        c.refuse(event, HOOK, "the final report is missing: " + ", ".join(missing) +
                 ". End with the close-report format:\nDONE: ...\nTESTS: ...\nLEFT: ...\n"
                 "CAN CLOSE: yes|no — why")


if __name__ == "__main__":
    c.run_main(main)
