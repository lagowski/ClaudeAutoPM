---
description: Run diagnostics on the Obsidian integration and suggest fixes for common problems.
allowed-tools: Bash, Read
---

# Obsidian Doctor

Run diagnostics on the Obsidian integration and suggest fixes for common problems.

## Usage

```
/obsidian:doctor
```

## Instructions

### 1. Run Diagnostics

Run this in the project, or in any folder below it. The script finds the project from the current folder.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/obsidian/doctor.js"
```

If it cannot find the project root, or `obsidian.vault_path` is not set, Obsidian is not configured for this project: run `/obsidian:setup`.

### 2. Output

On success (all checks pass or only warnings):

```
Obsidian Doctor
════════════════════════════════════════════════════════════

✅  rsync                    installed    /usr/bin/rsync
⚠️  inotify-tools            missing      Install: sudo apt install inotify-tools
✅  Vault path               ok           /path/to/vault
✅  Issues location          ok           issues/
✅  Dataview prefix          correct      my-project
✅  Symlink                  ok           .claude/issues -> issues

════════════════════════════════════════════════════════════
Result: 5 passed, 1 warning
```

On failure (any check has an error):

```
Result: 3 passed, 1 warning, 2 errors
```

Exit code 0 means all checks passed (warnings are OK). Exit code 1 means at least one check failed.
