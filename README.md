<p align="center"><a href="https://www.npmjs.com/package/claude-autopm"><picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/banner-light.png">
  <img alt="ClaudeAutoPM: from PRD to epics to shipped issues, run by specialist Claude Code agents" src="docs/images/banner.png" width="100%">
</picture></a></p>

<p align="center"><b>From PRD to epics to shipped issues, run by specialist Claude Code agents.</b><br>
<a href="#quick-install">Install</a> · <a href="#demo">Demo</a> · <a href="#how-it-works">How it works</a> · <a href="docs-site/docs">Docs</a></p>

<p align="center">
<a href="https://www.npmjs.com/package/claude-autopm"><img alt="npm" src="https://img.shields.io/badge/npm-claude--autopm-e0643c?style=flat-square&labelColor=1a1a1a"></a>
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-e0643c?style=flat-square&labelColor=1a1a1a"></a>
<img alt="Node 22+" src="https://img.shields.io/badge/node-%3E%3D22-e0643c?style=flat-square&labelColor=1a1a1a">
<img alt="14 plugins" src="https://img.shields.io/badge/plugins-14-e0643c?style=flat-square&labelColor=1a1a1a">
<a href="https://github.com/lagowski/ClaudeAutoPM"><img alt="GitHub stars" src="https://img.shields.io/github/stars/lagowski/ClaudeAutoPM?style=flat-square&labelColor=1a1a1a&color=e0643c"></a>
<a href="https://scorecard.dev/viewer/?uri=github.com/lagowski/ClaudeAutoPM"><img alt="OpenSSF Scorecard" src="https://api.scorecard.dev/projects/github.com/lagowski/ClaudeAutoPM/badge"></a>
</p>

# ClaudeAutoPM

**AI-Powered Project Management Framework for Claude Code**

ClaudeAutoPM transforms your development workflow with intelligent automation, specialized AI agents via a plugin system, and complete GitHub integration. Install only what you need — pay only for the tokens you use.

## Demo

<p align="center"><img alt="autopm install --scenario=lite, then autopm validate" src="docs/images/demo.gif" width="900"></p>

<sub>A real run of autopm v4.0.0 in an empty git repository, output shortened.</sub>

## How it works

<p align="center"><img alt="How ClaudeAutoPM works: install, PRD, epic decompose, provider sync, agents, pull request" src="docs/images/how-it-works.png" width="100%"></p>

Plugins come from the Claude Code marketplace; `autopm install` is optional project setup that writes the CLAUDE.md, rules and config and enables your scenario's plugins. Slash commands turn a PRD
into epics and tasks and sync them to GitHub; agents then work each task under the XML rules (tests
first, coverage gates) and close it with a pull request.

---

## Quick Install

In Claude Code, add the marketplace and install the plugins you want:

```text
/plugin marketplace add lagowski/ClaudeAutoPM
/plugin install pm@claudeautopm
```

Install plugins with `/plugin install <plugin>@claudeautopm`; the old
`autopm plugin` command was removed in v5.0.0 (see
[Removed CLI commands](#removed-cli-commands-v500)).

Optional project setup (CLAUDE.md, rules, config; enables the scenario's plugins). Requires Node.js >= 22 and npm >= 10.

```bash
npm install -g claude-autopm
cd your-project
autopm install
```

Choose your scenario during installation:

| Scenario | Agents | Use case |
|----------|--------|----------|
| **Lite** | 7 core | Local PM only, minimal token footprint |
| **GitHub** | 12 | Core + languages for GitHub projects |
| **Docker** | 26 | Core + languages + frameworks + testing + DevOps |
| **Obsidian** | 7 core | PM + Obsidian vault integration |
| **Full** | 45+ | Complete CI/CD: cloud, databases, AI included |
| **Performance** | 55+ | All plugins (incl. data + ML) + max parallelization |

Skip the prompt with `autopm install --scenario=<name>` (`lite`, `github`, `docker`, `full`, `performance`, `obsidian`).

The terminal CLI keeps only what acts outside Claude Code: `autopm install`,
`autopm update`, `autopm validate` (alias `autopm doctor`), `autopm config ...`
and `autopm --version`.

### Removed CLI commands (v5.0.0)

These commands were removed from the terminal CLI. Running one prints the
replacement and exits with status 1. Use the slash commands inside Claude Code
instead:

| Removed command | Replacement in Claude Code |
|-----------------|----------------------------|
| `autopm prd` | `/pm:prd-new`, `/pm:prd-parse`, `/pm:prd-list` |
| `autopm epic` | `/pm:epic-decompose`, `/pm:epic-list`, `/pm:epic-show` |
| `autopm issue` | `/pm:issue-start`, `/pm:issue-show`, `/pm:issue-close` |
| `autopm task` | `/pm:next`, `/pm:epic-show` |
| `autopm pm` | `/pm:status`, `/pm:next`, `/pm:standup` |
| `autopm agent` | `/plugin install <plugin>@claudeautopm` (agents come with the plugins; your own agents are files in `.claude/agents/`) |
| `autopm context` | `/pm:context-create`, `/pm:context-prime`, `/pm:context-update` |
| `autopm mcp` | `/mcp` to see the servers, and `claude mcp add <name> -- <command>` in the terminal to add one |
| `autopm obsidian` | `/obsidian:setup`, `/obsidian:sync` |
| `autopm team` | `/plugin install <plugin>@claudeautopm` (agents come with the plugins; your own agents are files in `.claude/agents/`) |
| `autopm plugin` | `/plugin install <plugin>@claudeautopm` |

---

## Architecture

### Plugin-Based Agent System

ClaudeAutoPM uses a **plugin architecture** for token efficiency. Only 7 core agents are loaded by default. Specialized agents are installed on demand via plugins.

```text
autopm/.claude/agents/       ← 7 core agents (always available)
packages/plugin-*/agents/    ← 50+ specialized agents (per plugin)
```

These are repo paths. In an installed project, agents live in `.claude/agents/`.

**Token savings**: Lite installs use 73% fewer agent tokens vs full.

### XML Rules Engine

8 critical rules in XML format, in `.claude/rules/`. The generated CLAUDE.md summarizes them and points to each
full file, which Claude reads when the work needs it; they are not loaded into context automatically:

| Rule | Enforcement |
|------|-------------|
| `tdd.enforcement.xml` | Zero-tolerance TDD cycle |
| `coverage-thresholds.xml` | 80/75/80/80 coverage gates |
| `agent-mandatory.xml` | Agent delegation + context strategy |
| `context7.xml` | Context7 MCP before any library code |
| `github-operations.xml` | Repo protection + mandatory issue footer |
| `naming-conventions.xml` | Naming prohibitions + code quality |
| `command-pipelines.xml` | 5 mandatory command sequences |
| `issue-structure.xml` | Standard GitHub issue structure (goal, criteria, verification) |

3 MD operational guides: `standard-patterns.md`, `frontmatter-operations.md`, `git-strategy.md`

### Dynamic Agent Registry

`agent-registry.xml` is generated at install time based on selected plugins:

```xml
<!-- Core agents (always present) -->
<agents category="core">
  <agent name="code-analyzer">...</agent>
  <agent name="test-runner">...</agent>
  ...
</agents>

<!-- Plugin agents (injected by installer) -->
<!-- PLUGIN_AGENTS_START -->
<agents category="languages">...</agents>
<agents category="frameworks">...</agents>
<!-- PLUGIN_AGENTS_END -->
```

---

## Core Agents (Always Available)

| Agent | Purpose |
|-------|---------|
| `agent-manager` | Agent lifecycle, registry maintenance |
| `code-analyzer` | Code analysis, bug detection, logic tracing |
| `test-runner` | Test execution with actionable insights |
| `file-analyzer` | Summarize large files, reduce context |
| `parallel-worker` | Multi-agent parallel work streams |
| `mcp-manager` | MCP server install, config, health |
| `context-optimizer` | Context window efficiency, compaction |

## Plugin Agents

| Plugin | Agents | Examples |
|--------|--------|----------|
| **plugin-languages** | 5 | python-backend-engineer, nodejs-backend-engineer, bash-scripting-expert |
| **plugin-frameworks** | 6 | react-frontend-engineer, tailwindcss-expert, e2e-test-engineer |
| **plugin-cloud** | 8 | aws-cloud-architect, kubernetes-orchestrator, terraform-infrastructure-expert |
| **plugin-devops** | 7 | docker-containerization-expert, github-operations-specialist, observability-engineer |
| **plugin-databases** | 5 | postgresql-expert, mongodb-expert, redis-expert |
| **plugin-ai** | 8 | openai-python-expert, gemini-api-expert, langchain-expert |
| **plugin-data** | 3 | airflow-orchestration-expert, kedro-pipeline-expert |
| **plugin-testing** | 1 | frontend-testing-engineer |
| **plugin-ml** | 10 | pytorch-expert, tensorflow-keras-expert, scikit-learn-expert |
| **plugin-pm** | — | 29 PM commands (PRD, epic, issue management) |

---

## Quick Start

These commands work in every scenario, including the default and `lite`. They run inside Claude Code, not the
terminal:

```bash
# Set up PM structure and project context
/pm:init
/context:create

# PM workflow: PRD -> epic -> tasks
/pm:prd-new user-login
/pm:prd-parse user-login
/pm:epic-decompose user-login
/pm:next
/pm:status

# Working with the core agents
@test-runner execute all tests
@code-analyzer review recent changes
```

With the `github` provider, `/pm:epic-sync` pushes the tasks to it and `/pm:issue-start 42`
/ `/pm:issue-close 42` work on synced issues.

---

## Features

### 14 Official Plugins

Plugins install from the Claude Code plugin marketplace, not npm: run
`/plugin marketplace add lagowski/ClaudeAutoPM`, then `/plugin install <plugin>@<marketplace>`.
The `@claudeautopm/plugin-*` npm packages are frozen at their last transition release (#913);
the `claude-autopm` CLI stays on npm.

- **Core** — Context management, testing, configuration, MCP
- **PM System** — PRD, epics, issues, decomposition, git workflow
- **Obsidian** — Read-only vault sync, Dataview frontmatter, diagnostics
- **GitHub** — Workflows, issues, PRs, automation
- **Languages** — Python, JavaScript, Node.js, Bash
- **Frameworks** — React, Tailwind, UX, E2E testing, NATS
- **Testing** — Frontend unit/integration, E2E
- **DevOps** — Docker, Kubernetes, Traefik, SSH, observability
- **Cloud** — AWS, GCP, Terraform, serverless
- **Databases** — PostgreSQL, MongoDB, BigQuery, CosmosDB, Redis
- **AI** — OpenAI, Gemini, Claude, LangChain, HuggingFace
- **ML** — PyTorch, TensorFlow/Keras, scikit-learn, AutoML
- **Data** — Airflow, Kedro, LangGraph

### Provider Integration

- **GitHub** — Issues, PRs, Actions, Projects
- **Local** — Git-based workflow with markdown tracking

### Execution Strategies

- **Sequential** — Safe, predictable
- **Adaptive** — Intelligent mode selection (default)
- **Hybrid** — Maximum parallelization

---

## Documentation

- [Installation](https://lagowski.github.io/ClaudeAutoPM/getting-started/installation)
- [Command Overview](https://lagowski.github.io/ClaudeAutoPM/user-guide/commands-overview)
- [Agent Registry](https://lagowski.github.io/ClaudeAutoPM/user-guide/agents-overview)
- [Plugin Development](https://lagowski.github.io/ClaudeAutoPM/developer-guide/plugin-development)
- [Architecture](https://lagowski.github.io/ClaudeAutoPM/developer-guide/architecture)

---

## Why ClaudeAutoPM?

| Feature | ClaudeAutoPM | Traditional Tools |
|---------|--------------|-------------------|
| AI-native | Built for Claude Code | Adapted/retrofitted |
| Token-efficient | Plugin system, install what you need | Monolithic |
| Agents | 50+ specialized, load on demand | Generic or none |
| Rules | 8 XML auto-enforced (TDD, coverage, Context7) | Manual checklists |
| Integration | GitHub | Limited |
| Documentation | Context7-verified, always current | Often outdated |

---

## Contributing

We welcome contributions! See [Contributing Guide](https://lagowski.github.io/ClaudeAutoPM/developer-guide/contributing).

TDD is mandatory — every PR must follow Red-Green-Refactor.

---

## License

MIT License - see [LICENSE](LICENSE) for details.

---

## Links

- **Documentation**: [lagowski.github.io/ClaudeAutoPM](https://lagowski.github.io/ClaudeAutoPM/)
- **npm**: [npmjs.com/package/claude-autopm](https://www.npmjs.com/package/claude-autopm)
- **Issues**: [GitHub Issues](https://github.com/lagowski/ClaudeAutoPM/issues)
- **Changelog**: [CHANGELOG.md](CHANGELOG.md)

<!-- veracrew:delivery:start -->
## What has been delivered

_Generated by VeraCrew from its walk records for `lagowski/ClaudeAutoPM` on every promotion (#2169). Edits between these markers are overwritten._

```mermaid
flowchart LR
  R498["cap-1118<br/>milestone · #792"]
  R1231["req-docs-847<br/>milestone · #847"]
  R1557["req-ci-956<br/>milestone · #956"]
  R498 --> R1231
  R1231 --> R1557
  classDef done fill:#E2EEE7,stroke:#2F6B55,color:#1F2328;
  classDef now fill:#F5EAD3,stroke:#8A5A0B,color:#1F2328;
  class R498,R1231,R1557 done;
```

| run | promoted | items delivered |
|---|---|---|
| cap-1118 (milestone) | 2026-11-18 | #792 Subagents inherit Opus: default agent definitions to Sonnet, Opus only where named |
| req-docs-847 (milestone) | 2026-11-26 | #847 docs-site CLI Reference and Installation document commands that don't exist |
| req-ci-956 (milestone) | 2026-11-28 | #956 Gate 3: red-first on base: a PR's new or changed tests must fail on the base commit |
<!-- veracrew:delivery:end -->
