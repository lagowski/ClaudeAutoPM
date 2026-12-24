---
description: Scan all project markdown files and inject [[wikilinks]] for Obsidian Graph View.
allowed-tools: Bash, Read, Write, Glob, Grep
---

# Obsidian Link

Scan all project markdown files and inject `[[wikilinks]]` for Obsidian Graph View.

## Usage

```
/obsidian:link [--dry-run]
```

Options:
- `--dry-run` — Show what would be linked without modifying files

## Instructions

### 1. Run the link script

Run this in the root folder of the project. Add `--dry-run` if the user asked for it, and then skip step 2.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/obsidian/link-vault.js"
```

### 2. After linking, run a sync to push changes to the vault

```bash
bash "${CLAUDE_PLUGIN_ROOT}/scripts/obsidian/sync-to-obsidian.sh"
```

If the sync exits 1, show its error and do not report the sync as completed.

### 3. Output

```
[link]  Linked: issues/123.md (3 links)
[link]  Linked: .claude/epics/auth/001.md (2 links)

42 files linked (87 links) out of 150 scanned

Sync completed. Open Obsidian to see the updated Graph View.
```
