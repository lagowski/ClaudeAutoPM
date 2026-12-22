# 0002. Lint and format: ESLint flat config + Prettier enforced in CI

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje")
- Links: decision 2 of #1067; implemented by #1087 (Prettier) and #1086 (markdownlint)

## Status

accepted (owner 2026-12-21)

## Context

ESLint 10 with a flat config (`eslint.config.js`) is already in place and CI runs `npm run lint:js`
(`eslint bin lib scripts test`). The audit for #1067 found that lint covers about 25 % of the JS and that
Prettier is not enforced, so formatting differs from file to file and reviews spend time on it.

## Options

1. **Keep ESLint (flat config) and enforce Prettier in CI**: no change of linter; one mechanical reformat.
2. **Replace both with Biome**: one fast tool, but a new linter and new rules on top of a reformat.
3. **ESLint only, no formatter**: nothing to do, and formatting stays a review topic.

## Decision

Option 1. ESLint 10 with the flat config stays, and Prettier is enforced in CI. Biome may be revisited later,
in a new ADR that supersedes this one.

## Consequences

- One mechanical Prettier reformat of `bin`, `lib`, `scripts` and `test` (#1087). It runs last in the
  #1067 chain so it does not conflict with the other open work.
- markdownlint is narrowed to the hand-written docs and made green in CI first (#1086).
- After #1087, a formatting difference fails CI instead of being discussed in review.
