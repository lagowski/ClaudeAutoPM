# 0001. Types: JSDoc + `checkJs`, no TypeScript build step

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje")
- Links: decision 1 of #1067; implemented by #1081

## Status

accepted (owner 2026-12-21)

## Context

ClaudeAutoPM is plain JavaScript on Node >= 22, published to npm as `claude-autopm` and copied into user
projects by `autopm install`. Nothing checks types today. The audit for #1067 counted a baseline of 112 type
errors in `lib/` once `checkJs` is switched on (#1081).

## Options

1. **JSDoc + `checkJs`, checked by `tsc --noEmit`**: type safety from comments; the shipped files stay the
   files we write; no build step.
2. **Rewrite in TypeScript with a build step**: stronger types, but every shipped and copied file becomes a
   build output, and a whole-repo migration.
3. **No type checking**: nothing to do, and type errors keep reaching users.

## Decision

Option 1. JSDoc types with `checkJs`, checked by `tsc --noEmit` in CI, ratcheted per directory, starting with
`lib/`. No TypeScript build step.

## Consequences

- CI gains a typecheck job whose error count may only go down (baseline 112 in `lib/`, #1081).
- Other directories join the ratchet one at a time, each in its own issue.
- What we publish and what `autopm install` copies stays the source as written.
- Mutation testing (ADR [0008](0008-mutation-testing-stryker.md), #1082) follows #1081.
