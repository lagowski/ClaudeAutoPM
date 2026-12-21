---
name: dotnet-standards
description: The .NET rules this plugin enforces — TDD, scope, layering, analyzers, ADRs, reuse before writing, NuGet with Context7, commits. Use when writing, reviewing or planning any C#/.NET change.
---

# .NET standards (autopm-dotnet)

The rules this plugin works by. Paste them into a repository's CLAUDE.md to make them always-on.
Rules marked **[hook]** are enforced by a kit hook; the rest are checked by the reviewer agent and CI.

## Scope and flow
- Work only on the files in the issue scope (`## Scope` fenced block of the brief). **[hook: scope_guard]**
  A file outside the scope goes under LEFT in the close report; do not edit it.
- Test first: a failing `dotnet test` before any production change. **[hook: test_first_guard]**
- End with the close report: DONE, TESTS, LEFT, CAN CLOSE. **[hook: end_report]**
- Small commits, conventional messages (`feat:`, `fix:`, `test:`, `refactor:`, `docs:`, `chore:`).
- Never push to main/master, never force-push, never `--no-verify`. **[hook: command_guard]**

## Code quality
- Analyzers on and warnings as errors for new code: `Directory.Build.props` from the kit
  (`AnalysisLevel` latest-recommended, `EnforceCodeStyleInBuild`, `TreatWarningsAsErrors`, `Nullable`).
  No `#pragma warning disable` or `[SuppressMessage]` without a justification comment.
- After every edit the project builds and `dotnet format --verify-no-changes` passes. **[hook: check_edit]**
- No duplicated logic: search the solution before writing (skill reuse-first).
- Async all the way with `CancellationToken`; no `.Result` / `.Wait()`.

## Architecture
- Layers Domain ← Application ← Infrastructure, Api; Domain references nothing outward.
- No DbContext in Domain or in Api controllers/endpoints.
- Layering is enforced by NetArchTest tests in `tests/ArchitectureTests`; relaxing one needs an ADR.
- ADR (skill write-adr, MADR, `docs/adr/NNNN-title.md` + index) when architecture changes:
  new project/layer/reference, runtime dependency, cross-cutting pattern, relaxed rule or floor.

## Tests and quality floors (guardian.yml)
- xUnit; NSubstitute or Moq (whichever the solution uses); FluentAssertions only if present.
- Coverage never goes down versus the base branch.
- Stryker.NET on changed code (`dotnet stryker --since:<base>`) meets the mutation floor.
- No deleted or skipped tests without a reason: `test-removal: <why>` in the commit message. **[hook: command_guard]**

## Libraries
- Reuse before writing: solution, BCL, packages already referenced, then NuGet. Report
  `Library checked: X, not used because Y | used | none needed`.
- Read the current docs through Context7 (`resolve-library-id`, then `query-docs`) before writing
  code against a library API, and before adding a package. **[hook: nuget_context7_guard]**

## Secrets
- Secrets only from environment variables / user-secrets / the platform secret store.
  Never in code, appsettings*.json, tests, or commit messages.

## The kit itself
- Never edit the kit's files (hooks, agents, skills, `.claude/autopm-dotnet.json`) from a
  session. **[hook: scope_guard, command_guard]** Changes go to the kit repository.
