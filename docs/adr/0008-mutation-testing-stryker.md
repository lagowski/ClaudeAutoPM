# 0008. Mutation testing: Stryker JS, incremental, nightly, `lib/services` first

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje")
- Links: decision 8 of #1067; implemented by #1082

## Status

accepted (owner 2026-12-21)

## Context

The audit for #1067 measured coverage at 60.6 % against thresholds of 51 %, with no mutation testing.
Coverage shows which lines ran, not whether a test would fail if those lines were wrong.

## Options

1. **StrykerJS, incremental, nightly, starting with `lib/services`**: measures whether the tests bite; the
   incremental, nightly run keeps the cost off every PR.
2. **StrykerJS on every PR for the whole repo**: the most feedback, at a CI cost every PR pays.
3. **No mutation testing**: rely on the coverage thresholds alone.

## Decision

Option 1. Stryker JS, incremental, nightly, on `lib/services` first.

## Consequences

- #1082 adds StrykerJS on `lib/services`, run nightly, report only (`break` threshold null) at first.
- More directories and a failing threshold come later, each in its own issue.
- Stryker runs the Jest suite (ADR [0003](0003-test-runner-jest.md)) and follows the `checkJs` work of
  ADR [0001](0001-types-jsdoc-checkjs.md) (#1081).
