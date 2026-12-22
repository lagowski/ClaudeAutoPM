# Architecture decision records

The decisions that shape ClaudeAutoPM, one file each, in the [MADR](https://adr.github.io/madr/) format.
A new decision copies [0000-template.md](0000-template.md), takes the next free number, and adds its row
here in the same PR. A decision is never edited away: a later ADR supersedes it, and both rows stay.

`test/unit/adr-index.test.js` checks that every ADR is listed here with its status, carries the sections
Status, Context, Options, Decision and Consequences, and that the numbering has no gaps.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-types-jsdoc-checkjs.md) | Types: JSDoc + `checkJs`, `tsc --noEmit` in CI, no build step | accepted |
| [0002](0002-lint-eslint-prettier.md) | Lint and format: ESLint flat config + Prettier enforced in CI | accepted |
| [0003](0003-test-runner-jest.md) | Test runner: Jest is the single runner | accepted |
| [0004](0004-modules-commonjs-first.md) | Modules: CommonJS for now, nested `{"type":"commonjs"}` scopes | accepted |
| [0005](0005-releases-release-please.md) | Releases: release-please with Conventional Commits | accepted |
| [0006](0006-dependencies-dependabot-sha-pins.md) | Dependencies: Dependabot security updates on, actions pinned by SHA | accepted |
| [0007](0007-security-baseline.md) | Security baseline: Scorecard, least-privilege permissions, OIDC provenance, SBOM | accepted |
| [0008](0008-mutation-testing-stryker.md) | Mutation testing: Stryker JS, incremental, nightly, `lib/services` first | accepted |

All eight come from the Decisions section of epic #1067 (owner 2026-12-21: "tak, rekomendacje"). The
numbers in them are from that epic's read-only audit of `develop@6e8c0a0`. #1067 records the chosen option;
the rejected options it names are a TypeScript build step (0001), Biome (0002) and ESM now (0004). The other
options listed in these ADRs are the usual alternatives, given for context, not owner statements.
