"""Test helpers: run a hook as Claude Code does (JSON event on stdin) and read its decision."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

KIT = Path(__file__).resolve().parent.parent
HOOKS = KIT / "hooks"


class HookResult:
    def __init__(self, proc: subprocess.CompletedProcess):
        self.code = proc.returncode
        self.stdout = proc.stdout
        self.stderr = proc.stderr
        self.json = None
        out = proc.stdout.strip()
        if out.startswith("{"):
            self.json = json.loads(out.splitlines()[0])

    @property
    def denied(self) -> bool:
        hso = (self.json or {}).get("hookSpecificOutput") or {}
        return hso.get("permissionDecision") == "deny"

    @property
    def blocked(self) -> bool:
        return (self.json or {}).get("decision") == "block"

    @property
    def warned(self) -> bool:
        return bool((self.json or {}).get("systemMessage")) and not self.denied and not self.blocked

    @property
    def silent(self) -> bool:
        return self.stdout.strip() == ""

    @property
    def reason(self) -> str:
        j = self.json or {}
        hso = j.get("hookSpecificOutput") or {}
        return (hso.get("permissionDecisionReason") or j.get("reason")
                or j.get("systemMessage") or hso.get("additionalContext") or "")


class HookTestCase(unittest.TestCase):
    """Each test gets a git repo outside the hook's temp dir and its own cache dir."""

    hook: str = ""

    def setUp(self):
        self.base = Path(tempfile.mkdtemp(prefix="stgkit-")).resolve()
        self.repo = self.base / "repo"
        self.repo.mkdir()
        subprocess.run(["git", "init", "-q", "-b", "feature/x", str(self.repo)], check=True)
        self.hook_tmp = self.base / "hooktmp"   # TMPDIR seen by the hook
        self.hook_tmp.mkdir()
        self.cache = self.base / "cache"
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("AUTOPM_DOTNET_")}
        self.env.update({"TMPDIR": str(self.hook_tmp), "AUTOPM_DOTNET_CACHE_DIR": str(self.cache)})

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def write(self, rel: str, text: str) -> Path:
        p = self.repo / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p

    def run_hook(self, event: dict, hook: str | None = None, env: dict | None = None) -> HookResult:
        event = {"session_id": "sess-1", "cwd": str(self.repo), **event}
        full_env = dict(self.env)
        full_env.update(env or {})
        proc = subprocess.run([sys.executable, str(HOOKS / (hook or self.hook))],
                              input=json.dumps(event), capture_output=True, text=True,
                              env=full_env, cwd=str(self.repo), timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return HookResult(proc)


def edit_event(path: str, tool: str = "Edit", **extra) -> dict:
    ti = {"file_path": path}
    if tool == "Edit":
        ti.update({"old_string": "a", "new_string": "b"})
    elif tool == "Write":
        ti.update({"content": extra.pop("content", "x")})
    ti.update(extra)
    return {"hook_event_name": "PreToolUse", "tool_name": tool, "tool_input": ti}


def bash_event(command: str, event: str = "PreToolUse", response=None) -> dict:
    ev = {"hook_event_name": event, "tool_name": "Bash", "tool_input": {"command": command}}
    if response is not None:
        ev["tool_response"] = response
    return ev
