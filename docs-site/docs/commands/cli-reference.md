---
title: CLI Reference
description: Every command of the `autopm` terminal CLI, taken from its --help output
---

# CLI Reference

`autopm` is the terminal CLI installed by `npm install -g claude-autopm` (or run with
`npx claude-autopm`). It installs, updates, checks and configures the framework in a project. Since v5.0.0 it has
no PM subcommands: the PM workflow lives in Claude Code.

The AI-driven workflow runs inside Claude Code as slash commands such as `/pm:prd-new` and
`/pm:issue-start`. Those are not terminal commands; see [PM Commands](./pm-commands.md).

This page follows `autopm --help` and `autopm <command> --help` for v4.0.0. When in doubt,
the CLI's own help is authoritative.

## Commands

| Command | Purpose |
|---------|---------|
| `autopm install` | Install the framework into the current project |
| `autopm update` | Update an installed framework to the current version |
| `autopm validate` | Check the installation and configuration (alias `doctor`) |
| `autopm config <action>` | Show or change configuration and provider settings |

### Global options

| Option | Effect |
|--------|--------|
| `--help` | Show help (for a command: `autopm <command> --help`) |
| `--version`, `-v` | Print the installed version |
| `--verbose` | Verbose logging |
| `--debug` | Debug output |

The short form `-h` works only at the top level and for: `install`, `update`, `config`, `validate`.

## Framework

### `autopm install`

Run in the project root. Without options it asks which scenario to install.

```bash
autopm install                      # interactive scenario selection
autopm install --scenario=lite      # skip the prompt
autopm install --force              # overwrite existing framework files
```

| Option | Effect |
|--------|--------|
| `--scenario=<name>` | `lite`, `github`, `azure`, `docker`, `full`, `full-azure`, `performance`, `obsidian` |
| `--force` | Overwrite existing files |

The help also lists a numeric `[preset]` argument; the installer does not read it, so use
`--scenario`. Scenario contents: [Installation](../getting-started/installation.md).

### `autopm update`

```bash
autopm update                       # back up .claude/ then update
autopm update --no-backup           # skip the .claude-backup-<timestamp> copy
autopm update --force               # update even if the project structure differs
```

| Option | Default | Effect |
|--------|---------|--------|
| `--backup` / `--no-backup` | on | Copy `.claude/` to `.claude-backup-<timestamp>` first |
| `--preserve-config` / `--no-preserve-config` | on | Keep existing configuration files |
| `--force` | off | Update even if the project structure differs |

### `autopm validate`

Checks the installation, configuration and provider tokens (it reads `.claude/.env`).

```bash
autopm validate
autopm validate --verbose
```

## Configuration

### `autopm config <action> [key] [value]`

Actions: `show`, `set`, `get`, `validate`, `switch`, `toggle`, `init`.

```bash
autopm config show
autopm config set provider github
autopm config set github.owner <username>
autopm config set github.repo <repository>
autopm config set azure.organization <org>
autopm config set azure.project <project>
autopm config get provider
autopm config switch azure          # change provider
autopm config toggle docker-first   # also: kubernetes, mcp, auto-commit
autopm config validate
```

Tokens go in `.claude/.env` (or the environment):

```bash
echo "GITHUB_TOKEN=ghp_your_token" >> .claude/.env
echo "AZURE_DEVOPS_PAT=your_pat" >> .claude/.env
```

## Removed commands (v5.0.0)

These subcommands duplicated `/pm:*` or plugin commands and were removed (#997). For one
transition release, running one prints its replacement and exits with status 1.

| Removed | Use in Claude Code instead |
|---------|----------------------------|
| `prd` | `/pm:prd-new`, `/pm:prd-parse`, `/pm:prd-list` |
| `epic` | `/pm:epic-decompose`, `/pm:epic-list`, `/pm:epic-show` |
| `issue` | `/pm:issue-start`, `/pm:issue-show`, `/pm:issue-close` |
| `task` | `/pm:next`, `/pm:epic-show` |
| `pm` | `/pm:status`, `/pm:next`, `/pm:standup` |
| `agent` | `/pm:agents` |
| `context` | `/pm:context-create`, `/pm:context-prime`, `/pm:context-update` |
| `mcp` | `/pm:mcp` |
| `obsidian` | `/obsidian:setup`, `/obsidian:sync` |
| `team` | `/pm:agents`; agents ship as plugins (`/plugin install <plugin>@claudeautopm`) |
| `plugin` | `/plugin marketplace add lagowski/ClaudeAutoPM`, then `/plugin install <plugin>@claudeautopm` |

## Related

- [PM Commands](./pm-commands.md): the `/pm:*` slash commands used inside Claude Code
- [Installation](../getting-started/installation.md): scenarios and first-time setup
- [Configuration](../getting-started/configuration.md)
