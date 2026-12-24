#!/usr/bin/env python3
"""PreToolUse (Bash): refuse risky git/rm commands and writes to the kit.

Refused (mode block|warn|off via AUTOPM_DOTNET_COMMAND_GUARD or .claude/autopm-dotnet.json):
- git push whose destination is main/master (explicit refspec, --all/--mirror, or a bare
  `git push` while the current branch is main/master); `HEAD` and `@` count as the current
  branch;
- --no-verify (and `git commit -n`);
- force pushes: --force, -f, --force-with-lease, --force-if-includes, +refspec;
- `git rm` / `rm` of test files (*Test(s).cs, a *Tests* dir, tests/) and a `git commit` whose
  staged deletions include test files, unless the command contains "test-removal:".
Always refused, whatever the mode:
- a write (rm, mv, cp target, tee, touch, sed -i, chmod, redirect >, git checkout/restore, ...)
  whose target is a kit file.
The command is tokenised with shlex and split on && || ; | & and newlines; it is a
deterministic heuristic, not a shell parser (e.g. writes from inside `python -c` are not seen).
"""
from __future__ import annotations

import os
import re
import shlex
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import _common as c  # noqa: E402

HOOK = "command_guard"
SEPARATORS = {"&&", "||", ";", "|", "&", "\n", ";;", "|&"}
REDIRECTS = {">", ">>", ">|", "&>", "&>>"}
PROTECTED_BRANCHES = {"main", "master"}
WRITE_CMDS = {"rm", "mv", "tee", "touch", "truncate", "chmod", "chown", "ln", "unlink",
              "rmdir", "mkdir", "dd", "install", "rsync", "cp"}
GIT_WRITE_SUBS = {"rm", "mv", "checkout", "restore", "apply", "clean", "reset"}
REASON_TAG = "test-removal:"


def tokenize(command: str) -> list[list[str]]:
    lex = shlex.shlex(command.replace("\n", " ; "), posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    try:
        tokens = list(lex)
    except ValueError:
        tokens = command.split()
    segments, cur = [], []
    for tok in tokens:
        if tok in SEPARATORS or (set(tok) <= set("&|;") and tok not in REDIRECTS and tok):
            if cur:
                segments.append(cur)
            cur = []
        else:
            cur.append(tok)
    if cur:
        segments.append(cur)
    return segments


def strip_prefix(seg: list[str]) -> list[str]:
    """Drop env assignments, sudo, command/exec wrappers."""
    i = 0
    while i < len(seg) and (re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", seg[i])
                            or seg[i] in {"sudo", "command", "exec", "env", "nohup", "time"}):
        i += 1
    return seg[i:]


def git_sub(seg: list[str]) -> tuple[str | None, list[str]]:
    """('push', args) for `git [-C dir] [-c k=v] push args`."""
    if not seg or Path(seg[0]).name != "git":
        return None, []
    i = 1
    while i < len(seg) and seg[i].startswith("-"):
        i += 2 if seg[i] in {"-C", "-c", "--git-dir", "--work-tree", "--namespace"} else 1
    if i >= len(seg):
        return None, []
    return seg[i], seg[i + 1:]


def is_test_target(arg: str) -> bool:
    p = Path(arg.rstrip("/"))
    if re.search(r"Tests?\.cs$", p.name):
        return True
    return any("tests" in part.lower() or part.lower() == "test" for part in p.parts)


def current_branch(cwd: str) -> str:
    try:
        out = subprocess.run(["git", "-C", cwd, "symbolic-ref", "--short", "HEAD"],
                             capture_output=True, text=True, timeout=10)
        return out.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def staged_deletions(cwd: str) -> list[str]:
    try:
        out = subprocess.run(["git", "-C", cwd, "diff", "--cached", "--name-only",
                              "--diff-filter=D"], capture_output=True, text=True, timeout=10)
        return [l for l in out.stdout.splitlines() if l.strip()]
    except (OSError, subprocess.SubprocessError):
        return []


def check_push(args: list[str], cwd: str) -> list[str]:
    problems = []
    flags = [a for a in args if a.startswith("-")]
    positional = [a for a in args if not a.startswith("-")]
    for f in flags:
        if f in {"--force", "--force-if-includes"} or f.startswith("--force-with-lease") or \
                (re.match(r"^-[A-Za-z]+$", f) and "f" in f):
            problems.append(f"force push ({f}) is not allowed")
        if f in {"--all", "--mirror"}:
            problems.append(f"git push {f} would push main/master")
    refspecs = positional[1:]
    for spec in refspecs:
        if spec.startswith("+"):
            problems.append(f"force refspec ({spec}) is not allowed")
        dst = spec.lstrip("+").split(":")[-1]
        dst = dst[len("refs/heads/"):] if dst.startswith("refs/heads/") else dst
        dst = current_branch(cwd) if dst in {"HEAD", "@"} else dst
        if dst in PROTECTED_BRANCHES:
            problems.append(f"push to {dst} is not allowed; push a branch and open a PR")
    if not refspecs and current_branch(cwd) in PROTECTED_BRANCHES:
        problems.append(f"bare git push from {current_branch(cwd)} is not allowed")
    return problems


def write_targets(seg: list[str]) -> list[str]:
    """Arguments of this segment that the segment writes to."""
    targets = []
    for i, tok in enumerate(seg):
        if tok in REDIRECTS and i + 1 < len(seg):
            targets.append(seg[i + 1])
    core = strip_prefix(seg)
    if not core:
        return targets
    name = Path(core[0]).name
    args = [a for a in core[1:] if not a.startswith("-") and a not in REDIRECTS]
    if name == "cp":
        targets += args[-1:]
    elif name in WRITE_CMDS:
        targets += args
    elif name in {"sed", "perl"} and any(a.startswith("-i") for a in core[1:]):
        targets += args
    else:
        sub, gargs = git_sub(core)
        if sub in GIT_WRITE_SUBS:
            targets += [a for a in gargs if not a.startswith("-")]
    return targets


def main(event: dict) -> None:
    command = (event.get("tool_input") or {}).get("command") or ""
    if not command.strip():
        return
    cwd = event.get("cwd") or os.getcwd()
    root = c.repo_root(cwd)
    segments = tokenize(command)

    # Kit protection: always deny.
    for seg in segments:
        for tgt in write_targets(seg):
            if "CLAUDE_PLUGIN_ROOT" in tgt:
                hit = True
            else:
                hit = c.is_kit_file(c.resolve_path(tgt, Path(cwd)), root)
            if hit:
                c.pre_deny(f"[{c.KIT_NAME} {HOOK}] the command writes to a kit file ({tgt}); "
                           "the kit is never changed from a session.")
                return

    problems: list[str] = []
    has_reason = REASON_TAG in command
    for seg in segments:
        core = strip_prefix(seg)
        if not core:
            continue
        sub, args = git_sub(core)
        if "--no-verify" in core:
            problems.append("--no-verify is not allowed; fix what the hook reports")
        if sub == "push":
            problems += check_push(args, cwd)
        elif sub == "commit":
            if any(re.match(r"^-[A-Za-z]+$", a) and "n" in a and not a.startswith("--")
                   for a in args):
                problems.append("git commit -n (no-verify) is not allowed")
            deleted = [d for d in staged_deletions(cwd) if is_test_target(d)]
            if deleted and not has_reason:
                problems.append("the commit deletes test files (" + ", ".join(deleted[:5]) +
                                f"); put '{REASON_TAG} <why>' in the commit message")
        rm_args = None
        if sub == "rm":
            rm_args = args
        elif Path(core[0]).name == "rm":
            rm_args = core[1:]
        if rm_args is not None and not has_reason:
            tests = [a for a in rm_args if not a.startswith("-") and is_test_target(a)]
            if tests:
                problems.append("removing test files (" + ", ".join(tests[:5]) +
                                f") needs a '{REASON_TAG} <why>' in the command or commit message")
    if problems:
        uniq = list(dict.fromkeys(problems))
        c.refuse(event, HOOK, "; ".join(uniq))


if __name__ == "__main__":
    c.run_main(main)
