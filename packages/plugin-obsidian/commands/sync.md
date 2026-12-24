---
description: "Sync project markdown to an Obsidian vault (unidirectional: project → vault)."
allowed-tools: Bash, Read
---

# Obsidian Sync

Sync project markdown to an Obsidian vault (unidirectional: project → vault).

## Usage

```
/obsidian:sync [--watch] [--check] [--safe-mode]
```

Options:
- `--watch` — Continuous sync on file changes (inotifywait on Linux/WSL, fswatch on macOS)
- `--check` — Dry-run: show what would be synced without creating files
- `--safe-mode` — Never delete vault files (omits `--delete` from rsync)

Options can be combined: `--watch --safe-mode`

## Instructions

### 1. Run Sync

Run this in the project, or in any folder below it. The script finds the project from the current folder.

```bash
# Build flags from the user's arguments
set --
case "$ARGUMENTS" in *--watch*) set -- "$@" --watch ;; esac
case "$ARGUMENTS" in *--check*) set -- "$@" --check ;; esac
case "$ARGUMENTS" in *--safe-mode*) set -- "$@" --safe-mode ;; esac

# Prefer the shell script, fall back to Node
if command -v bash >/dev/null 2>&1; then
  bash "${CLAUDE_PLUGIN_ROOT}/scripts/obsidian/sync-to-obsidian.sh" "$@"
else
  node "${CLAUDE_PLUGIN_ROOT}/scripts/obsidian/sync-to-obsidian.js" "$@"
fi
```

### 2. Output

On success (exit code 0):

```
✅ Sync complete
  Vault: {vault_path}
  Prefix: {vault_prefix}
  Files synced: {count}

Next: Open vault in Obsidian to see changes
```

On watch mode:

```
👁️ Watching for changes... (Ctrl+C to stop)
  Vault: {vault_path}
```

On failure (exit code 1), never report success. Show the error of the script:

- **Could not find project root**, or **obsidian.vault_path not set** — Obsidian is not configured for this project. Run `/obsidian:setup`
- **Sync incomplete** — The named folders were not copied completely, the others were. Fix the `rsync` error above that line (for example a full disk), then sync again
