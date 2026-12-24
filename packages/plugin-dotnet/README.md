# @claudeautopm/plugin-dotnet (`dotnet`)

A Claude Code authoring plugin for .NET teams. It makes Claude Code write .NET code in a defined
way: **test first** (xUnit, red → green → refactor), **scope discipline** (only the files the
issue names), **ADRs** when architecture changes, **reuse before writing** (solution, BCL,
NuGet, docs through Context7), and **build + format checks after every edit**.

It installs as a Claude Code **plugin** or by **copying** into a repository's `.claude/`.

Version: see `VERSION` (0.1.0). Changes: `CHANGELOG.md`.

## Contents

| Path | What |
|---|---|
| `.claude-plugin/plugin.json` | plugin manifest; listed in the repo's marketplace as `dotnet` |
| `agents/` | `dotnet-architect`, `xunit-tdd-tester`, `efcore-specialist`, `dotnet-reviewer` |
| `skills/` | `dotnet-standards` (the rules), `red-green-refactor`, `write-adr`, `reuse-first`, `close-report` |
| `hooks/*.py`, `hooks/hooks.json` | the guards (Python 3, standard library only) and their plugin wiring |
| `settings.snippet.json` | the same wiring for the copy install (`.claude/settings.json`) |
| `templates/` | `Directory.Build.props`, `.editorconfig`, `docs/adr/` (MADR template + index), `.github/pull_request_template.md`, `.github/workflows/quality.yml`, NetArchTest sample, `stryker-config.json`, `guardian.yml`, `.claude/scope.example.md`, `.claude/autopm-dotnet.json` |
| `tests/` | unit tests for every hook (`unittest`) |

## Requirements

- Claude Code with plugin support (checked with 2.1.353).
- `python3` 3.9+ on PATH (hooks use the standard library only).
- .NET SDK 8 or later (`dotnet build`, `dotnet format`, `dotnet test`). Without it,
  `check_edit` skips with a note instead of blocking.
- `git` (repo root, branch and staged-deletion checks).
- The Context7 MCP server, for `nuget_context7_guard` (it reads Context7 calls from the transcript).

## Install as a plugin

```bash
# inside a Claude Code session
/plugin marketplace add lagowski/ClaudeAutoPM
/plugin install dotnet@claudeautopm

# or from a shell
claude plugin marketplace add lagowski/ClaudeAutoPM
claude plugin install dotnet@claudeautopm --scope project
```

`--scope project` records the plugin in the repo's `.claude/settings.json` so the whole team
gets it; the default scope is `user`. Run `/reload-plugins` (or restart) after installing.
The rules ship as the `dotnet-standards` skill. To make them always-on, paste
`skills/dotnet-standards/SKILL.md` (without its front matter) into the repo's CLAUDE.md.

## Install by copy

```bash
KIT=/path/to/ClaudeAutoPM/packages/plugin-dotnet   # a clone of lagowski/ClaudeAutoPM
cd /path/to/your-repo
mkdir -p .claude/autopm-dotnet .claude/agents .claude/skills
cp -R "$KIT/hooks" "$KIT/VERSION" .claude/autopm-dotnet/
cp "$KIT"/agents/*.md .claude/agents/
cp -R "$KIT"/skills/* .claude/skills/
# hooks: if the repo has no .claude/settings.json yet
cp "$KIT/settings.snippet.json" .claude/settings.json
# otherwise merge the "hooks" object of settings.snippet.json into .claude/settings.json
```

The snippet runs `python3 "$CLAUDE_PROJECT_DIR/.claude/autopm-dotnet/hooks/<hook>.py"`.

Templates (both install paths) are copied by hand where they fit:

```bash
cp "$KIT/templates/Directory.Build.props" "$KIT/templates/.editorconfig" "$KIT/templates/guardian.yml" .
mkdir -p docs/adr .github/workflows
cp "$KIT/templates/docs/adr/"* docs/adr/
cp "$KIT/templates/.github/pull_request_template.md" .github/
cp "$KIT/templates/.github/workflows/quality.yml" .github/workflows/
cp -R "$KIT/templates/tests/ArchitectureTests" tests/      # rename Shop.* to your projects
cp "$KIT/templates/stryker-config.json" tests/<Your>.Domain.Tests/
```

## Configuration

| Setting | Where | Default |
|---|---|---|
| Issue scope file | env `AUTOPM_DOTNET_SCOPE_FILE` (absolute, or relative to the git root) | `.claude/scope.md` |
| Hook mode `block` / `warn` / `off` | env `AUTOPM_DOTNET_<HOOK>` (e.g. `AUTOPM_DOTNET_TEST_FIRST_GUARD=warn`), else `.claude/autopm-dotnet.json` `{"modes": {"test_first_guard": "warn"}}` | `block` |
| State cache (red runs, Context7 packages) | env `AUTOPM_DOTNET_CACHE_DIR` | `~/.cache/autopm-dotnet` |
| dotnet binary for `check_edit` | env `AUTOPM_DOTNET_DOTNET` | `dotnet` on PATH |
| Per-command timeout of `check_edit` | env `AUTOPM_DOTNET_CHECK_TIMEOUT` (seconds) | 240 (hook timeout 600) |
| Extra dirs treated as temp by `scope_guard` | env `AUTOPM_DOTNET_EXTRA_TMP` (path-separated) | none |

Hook names for modes: `scope_guard`, `test_first_guard`, `check_edit`, `nuget_context7_guard`,
`command_guard`, `end_report`.

### Turning a guard to warn-only

```bash
export AUTOPM_DOTNET_TEST_FIRST_GUARD=warn          # this shell / CI job only
```

or, for the repo (the owner edits this file by hand; the kit refuses edits to it from a session):

```json
{ "modes": { "test_first_guard": "warn", "check_edit": "block" } }
```

in `.claude/autopm-dotnet.json`. `warn` lets the action through and shows the reason as a
`systemMessage`; `off` skips the check. Kit-file protection ignores modes.

### Scope file

The fenced block under `## Scope` lists what may be edited, one entry per line, relative to the
git root: an exact path, a directory ending in `/`, or a glob (`*`, `?`, `**`). Example:
`templates/.claude/scope.example.md`.

## How each hook decides

All hooks read the event JSON on stdin and exit 0; the decision is the JSON they print
(`hookSpecificOutput.permissionDecision: "deny"` for PreToolUse, `decision: "block"` for
PostToolUse/Stop, `systemMessage` for warnings). An internal hook error never blocks: it is
shown as a warning.

| Hook | Event / matcher | Decision |
|---|---|---|
| `scope_guard.py` | PreToolUse `Edit\|Write\|MultiEdit\|NotebookEdit` | Kit file → deny always. The scope file itself → deny. Under the system temp dir → allow. No scope file → allow + warning. Scope file without a fenced block under `## Scope` → deny. Path (from git root) matches an entry → allow, else deny (outside the repo → deny). |
| `test_first_guard.py` | PreToolUse `Edit\|Write\|MultiEdit`; PostToolUse `Bash` | Post: a `dotnet test` command whose output shows failing tests (xUnit `[FAIL]`, VSTest `Failed!  - Failed: N` / `Failed X [`, MTP `failed: N`, or a missing-type/member compile error CS0246/CS0103/CS1061/CS0117/CS0234/CS1729/CS7036 in a test file) writes `<cache>/<session_id>.json` with `red: true`. Pre: a production `.cs` file (not under a dir containing `Tests`/`tests`, not `*Test(s).cs`) is denied until that state exists for the session. |
| `check_edit.py` | PostToolUse `Edit\|Write\|MultiEdit` on `.cs`/`.csproj` | Nearest `.csproj` (walking up to the git root). `dotnet build <proj> -nologo -clp:ErrorsOnly`, then for `.cs` `dotnet format <proj> --verify-no-changes --include <file>` (run in the project dir). Failure → block with the first 20 lines. No dotnet, no project, timeout → note, no block. |
| `nuget_context7_guard.py` | PreToolUse `Edit\|Write\|MultiEdit` on `*.csproj`, `Directory.Packages.props` | New `PackageReference`/`PackageVersion Include` (not in the replaced text nor the file) → allowed only if `context7-seen.tsv` has it from the last 7 days, or the transcript has a Context7 `resolve-library-id`/`query-docs` call whose input or result names it (then it is remembered). Else deny. |
| `command_guard.py` | PreToolUse `Bash` | Deny: push to main/master (refspec, `--all`/`--mirror`, bare push on main/master; `HEAD` and `@` count as the current branch); `--no-verify`, `git commit -n`; `--force`, `-f`, `--force-with-lease`, `+refspec`; `rm`/`git rm` of test files and `git commit` with staged test deletions unless the command has `test-removal:`; any write (rm, mv, cp target, tee, touch, `sed -i`, redirect, git checkout/restore, …) to a kit file — always. Tokenised with `shlex`; a heuristic, not a shell. |
| `session_probe.py` | SessionStart | Prints `kit <VERSION> hooks <sha256 of hooks/>` (context for Claude, visible in CI logs) and appends it with time, session id and source to `<git root>/.claude/kit-sessions.log`. |
| `end_report.py` | Stop | Only if a scope file exists: the last assistant message (`last_assistant_message`, else transcript) must have lines starting with `DONE`, `TESTS`, `LEFT`, `CAN CLOSE`; else block with what is missing. Claude Code's 8-continuation cap still ends a stuck loop. |

"Kit files": the kit directory (plugin root or `.claude/autopm-dotnet/`), the copied
agents/skills/rules (`.claude/agents/<kit agent>.md`, `.claude/skills/<kit skill>/`,
`.claude/skills/dotnet-standards/`) and `.claude/autopm-dotnet.json`.

### Proving the kit ran (CI)

Run Claude Code headless in CI and grep the probe line, or check `.claude/kit-sessions.log`:

```bash
grep -E '^.*kit [0-9.]+ hooks [0-9a-f]{64}$' .claude/kit-sessions.log
python3 -c "import sys; sys.path.insert(0, 'hooks'); import session_probe; print(session_probe.probe_line())"   # expected value
```

## Development

```bash
python3 -m unittest discover -s tests      # hook tests (no dotnet needed: check_edit uses a fake)
claude plugin validate .                   # manifest, marketplace, agents, skills
```

## Docs read while building it

Claude Code docs (code.claude.com, via Context7 `/websites/code_claude`): plugins
(components, manifest reference, marketplace / publish, CLI reference), hooks (input fields,
exit codes, JSON output, PreToolUse `permissionDecision`, PostToolUse and Stop `decision`,
SessionStart output, `last_assistant_message`, `stop_hook_active`, plugin `hooks/hooks.json`,
`${CLAUDE_PLUGIN_ROOT}`), subagents (frontmatter), skills (SKILL.md frontmatter),
`.claude` directory reference. `claude plugin validate --help`, `claude plugin install --help`.
Tools: NetArchTest.Rules (`/benmorris/netarchtest`), Stryker.NET configuration
(`/stryker-mutator/stryker-net`), .NET docs (`/dotnet/docs`: MSBuild analysis properties,
`dotnet format`, `dotnet test` TRX and coverlet), GitHub actions `actions/setup-dotnet`,
`actions/upload-artifact` (and `actions/checkout` version from their examples).

## Limits

- `command_guard` sees the command text only; writes done inside `python -c`, scripts, or
  after `cd` into another directory are not resolved.
- `test_first_guard` unlocks the whole session after one red run; it does not pair each
  production change with its own test.
- `nuget_context7_guard` trusts the transcript; the transcript may lag the in-memory session.
- Templates were not built against a real solution here (no .NET SDK on the build machine).
- The hooks were tested with sample events on stdin (79 unittest cases), not yet inside a live
  Claude Code session on a real .NET repository; `check_edit` was tested with a fake `dotnet`.
