---
name: reuse-first
description: Before writing new code or adding a NuGet package, search the solution and NuGet for something that already does it, and report what was found. Use before creating a new class, helper, extension method, or package reference.
---

# Reuse first

## 1. Search the solution
- Names: `git grep -n -i "<concept>"` over `*.cs` (class names, method names, synonyms:
  e.g. retry/backoff/resilience, money/amount/price, slug/normalize).
- Shapes: extension methods on the same type (`git grep -n "this <Type> "`), existing base
  classes, existing ports in Application, existing helpers in a `Common`/`Shared`/`BuildingBlocks` project.
- Tests describing the behaviour (`git grep -n "<behaviour>" -- '*Tests*'`).
If found: reuse or extend it; do not write a second version (the reviewer flags duplicated logic).

## 2. Search the platform and NuGet
- BCL/ASP.NET Core first (e.g. `TimeProvider`, `IHttpClientFactory`, `System.Text.Json`,
  `Microsoft.Extensions.Resilience`, `ProblemDetails`).
- Packages already referenced (`Directory.Packages.props`, `*.csproj`).
- NuGet: `dotnet package search <term> --take 10` (or nuget.org). Prefer maintained packages
  (recent release, wide use, compatible license, no heavy transitive graph).
- Before adding a package: read its docs through Context7 (`resolve-library-id` then
  `query-docs`) — the kit's `nuget_context7_guard` refuses the PackageReference otherwise.
  A new package that shapes the code needs an ADR (write-adr).

## 3. Report (always, in the PR and close-report)
One line:

`Library checked: <X>, not used because <Y>` | `Library checked: <X>, used` | `Library checked: none needed (<why>)`

plus `Reuse: <existing type/file reused or extended>` when you reused solution code.
