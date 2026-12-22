# 0003. Test runner: Jest is the single runner

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje"), confirming #869
- Links: decision 3 of #1067; implemented by #869

## Status

accepted (owner 2026-12-21)

## Context

The repo has grown several ways to run tests: Jest (`jest.config.js`, what CI runs through `npm test`),
`node:test` duplicates, the older `test/jest-tests` tree, and many `test:*` scripts. #869 already decided to
retire the duplicates and keep one runner. The audit for #1067 measured coverage at 60.6 % against thresholds
of 51 %.

## Options

1. **Jest as the single runner**: what CI already runs; coverage and thresholds already configured.
2. **`node:test` as the single runner**: no dependency, but every Jest suite would have to be rewritten.
3. **Keep both**: nothing to migrate, and the same behaviour keeps being tested twice, in two styles.

## Decision

Option 1. Jest is the single test runner, as already decided in #869.

## Consequences

- #869 retires `test/jest-tests` and the `node:test` duplicates and cuts the test scripts to about 8.
- New tests are Jest tests under `test/`, picked up by `jest.config.js`.
- Coverage is raised from Jest (#1080) and mutation testing runs on Jest
  (ADR [0008](0008-mutation-testing-stryker.md)).
