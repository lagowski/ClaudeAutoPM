---
title: CLI Reference
description: Every command of the `autopm` terminal CLI, taken from its --help output
---

# CLI Reference

`autopm` is the terminal CLI installed by `npm install -g claude-autopm` (or run with
`npx claude-autopm`). It installs and updates the framework in a project and offers some
standalone PM utilities.

The AI-driven workflow runs inside Claude Code as slash commands such as `/pm:prd-new` and
`/pm:issue-start`. Those are not terminal commands; see [PM Commands](./pm-commands.md).

This page follows `autopm --help` and `autopm <command> --help` for v4.0.0. When in doubt,
the CLI's own help is authoritative.

## Commands

| Command | Purpose |
|---------|---------|
| `autopm install` | Install the framework into the current project |
| `autopm update` | Update an installed framework to the current version |
| `autopm validate` | Check the installation and configuration |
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
| `--scenario=<name>` | `lite`, `github`, `docker`, `full`, `performance`, `obsidian` |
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
autopm config get provider
autopm config toggle docker-first   # also: kubernetes, mcp, auto-commit
autopm config validate
```

Tokens go in `.claude/.env` (or the environment):

```bash
echo "GITHUB_TOKEN=ghp_your_token" >> .claude/.env
```

## Moved to Claude Code

The `mcp`, `plugin`, `team`, `prd`, `epic`, `issue`, `task`, `pm`, `agent`, `context` and `obsidian` commands
were retired from the `autopm` binary (#997). Their work lives in the `/pm:*` slash commands inside Claude Code
(for example `/pm:prd-new`, `/pm:epic-decompose`, `/pm:issue-start`, `/pm:status`); agents ship as plugins
(`/plugin install <plugin>@claudeautopm`). Running a retired command prints its replacement.

## Help output

Generated from `autopm --help` and `autopm <command> --help` by `node scripts/gen-cli-reference.js --write`;
a test fails when this block drifts from the CLI.

<!-- cli-reference:start -->

#### `autopm --help`

```text
autopm.js <command>

Commands:
  autopm.js install                        Install ClaudeAutoPM framework in current project directory
  autopm.js update                         Update ClaudeAutoPM framework to latest version in current project
  autopm.js config <action> [key] [value]  Manage ClaudeAutoPM configuration and provider settings
  autopm.js validate                       Validate ClaudeAutoPM configuration and setup  [aliases: doctor]

Options:
      --verbose  Run with verbose logging  [boolean]
      --debug    Run with debug output  [boolean]
  -v, --version  Show version number  [boolean]
  -h, --help     Show help  [boolean]


 ClaudeAutoPM v<version>: AI-powered project management for Claude Code

 Quick start:
    autopm install                       # Install the framework in this project
    autopm config set provider github    # Configure your provider
    claude .                             # Open Claude Code and use /pm:* commands

 Commands:
    autopm install [--force]             # Install or reinstall the framework
    autopm update                        # Update the framework to the latest version
    autopm validate                      # Check installation and configuration (alias: doctor)
    autopm config show                   # View the current configuration
    autopm config set <key> <value>      # Set a configuration value
    autopm config switch <provider>      # Switch provider
    autopm config validate               # Validate the provider configuration

 Tokens (store them in .claude/.env):
    GITHUB_TOKEN=ghp_...                 # Scopes: repo, workflow, admin:repo_hook

 Moved to Claude Code (v5.0.0):
    The PM workflow lives in the /pm:* commands, for example /pm:prd-new,
    /pm:epic-decompose, /pm:issue-start and /pm:status. Agents ship as plugins:
    /plugin install <plugin>@claudeautopm. Running the old 'autopm <old-command>'
    prints its replacement.

 Docs: https://github.com/rafeekpro/ClaudeAutoPM
```

#### `autopm install --help`

```text
autopm.js install

Install ClaudeAutoPM framework in current project directory

Options:
      --verbose         Run with verbose logging  [boolean]
      --debug           Run with debug output  [boolean]
  -v, --version         Show version number  [boolean]
  -h, --help            Show help  [boolean]
      --force           Force overwrite existing files  [boolean] [default: false]
      --merge           Merge CLAUDE.md with the existing one  [boolean] [default: false]
      --check-env       Check the environment before installing  [boolean] [default: false]
      --setup-hooks     Install the git hooks  [boolean] [default: false]
      --enforce-agents  Register the enforce-agents hook  [boolean] [default: false]
      --scenario        Installation scenario (lite, github, docker, full, performance, obsidian)  [string]
```

#### `autopm update --help`

```text
autopm.js update

Update ClaudeAutoPM framework to latest version in current project

Options:
      --verbose          Run with verbose logging  [boolean]
      --debug            Run with debug output  [boolean]
  -v, --version          Show version number  [boolean]
  -h, --help             Show help  [boolean]
      --force            Force update even if project structure differs  [boolean] [default: false]
      --backup           Create backup before updating  [boolean] [default: true]
      --preserve-config  Preserve existing configuration files  [boolean] [default: true]

Examples:
  autopm update              Update to latest version
  autopm update --force      Force update ignoring conflicts
  autopm update --no-backup  Update without creating backup
```

#### `autopm config --help`

```text
autopm.js config <action> [key] [value]

Manage ClaudeAutoPM configuration and provider settings

Positionals:
  action  Configuration action to perform  [string] [required] [choices: "show", "set", "get", "validate", "switch", "toggle", "init"]
  key     Configuration key (for set/get/toggle)  [string]
  value   Configuration value (for set)  [string]

Options:
      --verbose  Run with verbose logging  [boolean]
      --debug    Run with debug output  [boolean]
  -v, --version  Show version number  [boolean]
  -h, --help     Show help  [boolean]

Examples:
  autopm.js config show                    Display current configuration
  autopm.js config set provider github     Set provider to GitHub
  autopm.js config set github.owner myorg  Set GitHub owner
  autopm.js config switch github           Quick switch to GitHub provider
  autopm.js config validate                Validate current configuration
  autopm.js config toggle docker-first     Toggle Docker-first feature
```

#### `autopm validate --help`

```text
autopm.js validate

Validate ClaudeAutoPM configuration and setup

Options:
      --verbose  Run with verbose logging  [boolean]
      --debug    Run with debug output  [boolean]
  -v, --version  Show version number  [boolean]
  -h, --help     Show help  [boolean]

Examples:
  autopm validate            Check all configuration requirements
  autopm validate --verbose  Show detailed validation info
  autopm doctor              Same as autopm validate
```

<!-- cli-reference:end -->

## Related

- [PM Commands](./pm-commands.md): the `/pm:*` slash commands used inside Claude Code
- [Installation](../getting-started/installation.md): scenarios and first-time setup
- [Configuration](../getting-started/configuration.md)
