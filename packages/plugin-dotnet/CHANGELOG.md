# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer.

## [Unreleased]

### Fixed
- `command_guard` refuses `git push origin HEAD` and `git push origin @` on `main`/`master` (#1191).

## [0.1.0] - 2026-12-21

### Added
- Plugin manifest (`.claude-plugin/plugin.json`), listed in the ClaudeAutoPM marketplace as `dotnet`.
- Hooks (Python 3, stdlib only) with unit tests: `scope_guard`, `test_first_guard`,
  `check_edit`, `nuget_context7_guard`, `command_guard`, `session_probe`, `end_report`;
  wiring in `hooks/hooks.json` (plugin) and `settings.snippet.json` (copy install);
  per-hook modes block|warn|off.
- Agents: `dotnet-architect`, `xunit-tdd-tester`, `efcore-specialist`, `dotnet-reviewer`.
- Skills: `red-green-refactor`, `write-adr`, `reuse-first`, `close-report`.
- `dotnet-standards` skill with the rules (plugins cannot ship rule files).
- Templates: `Directory.Build.props`, `.editorconfig`, MADR ADR template and index,
  GitHub PR template, GitHub Actions `quality.yml`, NetArchTest layering tests,
  `stryker-config.json`, `guardian.yml`, scope and mode examples.
