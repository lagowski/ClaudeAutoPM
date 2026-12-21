---
title: "ClaudeAutoPM — Repo Brief"
audience: project
project: claudeautopm
status: reference
updated: 2026-11-18
---

# ClaudeAutoPM — Repo Brief

> Snapshot of 2026-07. The repo's own CLAUDE.md and README are maintained and win over this brief.

**Repo:** https://github.com/lagowski/ClaudeAutoPM · **Default PR base:** `develop` · **npm:** `claude-autopm` (v4.0.0)

## Purpose

ClaudeAutoPM is an **AI-powered project-management framework for Claude Code**: it installs a `.claude/` workspace (agents, slash commands, XML-enforced rules) into any project and drives a PRD → epic → issue → PR workflow synced to GitHub or Azure DevOps. A **plugin architecture** (14 packages under `packages/plugin-*`) keeps token cost down — 7 core agents always load; 50+ specialized agents install on demand per scenario (Lite / GitHub / Azure / Docker / Full / Performance / Obsidian).

## Stack

- JavaScript / Node.js **>= 22** (npm >= 10), npm workspaces (`packages/*`)
- Jest test suite (plus `node --test` suites for scripts, migration, security, regression)
- Yargs-based CLI (`bin/autopm.js`); installer copies `autopm/.claude/` into target projects
- 8 XML rule files auto-included via CLAUDE.md `@include` (TDD, coverage 80/75/80/80, agent-mandatory, Context7, GitHub ops, naming, command pipelines, issue structure)

## Entry points

- CLI: `bin/autopm.js` (`autopm install | update | config | plugin | epic | issue | pm | prd | task | mcp | obsidian | validate`)
- Installer: `install/install.js` (interactive scenario picker 0–7)
- Framework payload: `autopm/.claude/` (core agents, commands, rules, templates) — never hardcode `autopm/` in framework files
- Plugins: `packages/plugin-{core,pm,pm-github,pm-azure,obsidian,languages,frameworks,testing,devops,cloud,databases,ai,data,ml}`
- Shared libs: `lib/` (e.g. `lib/xml-prompt-builder.js`)

## How to run

```bash
npm install -g claude-autopm
cd your-project && autopm install     # pick scenario; writes .claude/
autopm config set provider github     # or azure; tokens go in .claude/.env
claude .                              # slash commands: /pm:init, /pm:prd-new, /pm:epic-decompose ...
```

Local dev: clone, `npm install`, `npm link`.

## How to test

```bash
npm test                 # Jest (forceExit)
npm run test:coverage    # coverage gates 80/75/80/80
npm run lint             # markdown + JS lint
npm run test:all         # + security + regression
```

TDD is zero-tolerance (red-green-refactor enforced by `.claude/rules/tdd.enforcement.xml`).

## Key docs

- `README.md` — install scenarios, plugin/agent tables, quick start
- `FRAMEWORK-GUIDE.md` — full workflow guide (install → PRD → epic → PR)
- `docs/plugins/obsidian.md` — Obsidian vault sync plugin
- `CONTRIBUTING.md`, `CHANGELOG.md`; published docs at rafeekpro.github.io/ClaudeAutoPM
- PR review: public repo, reviewed fork-safely by the fleet gate (owner 2026-11-04); gate contract in LAGOVALUT `GENERAL CONFIG/AI_PR_REVIEWER_SETUP.md`

Last refreshed: 2026-07-02
