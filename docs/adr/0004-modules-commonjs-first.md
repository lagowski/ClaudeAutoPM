# 0004. Modules: CommonJS for now, with nested `{"type":"commonjs"}` scopes

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje")
- Links: decision 4 of #1067; implemented by #1068

## Status

accepted (owner 2026-12-21)

## Context

The code is CommonJS (`require`, `module.exports`). The audit for #1067 found the `pm` plugin from the
marketplace broken: 19 of 21 referenced scripts failed to load, because CommonJS files sat under a
`"type":"module"` scope once installed.

## Options

1. **Stay CommonJS and fix the scope with nested `{"type":"commonjs"}` package.json files**: a small,
   targeted fix for a broken install.
2. **Move the whole codebase to ESM now**: the modern target, but a large migration that would hold the
   urgent fix hostage.

## Decision

Option 1. Stay CommonJS for now and fix the module scope with nested `{"type":"commonjs"}` files (#1068).
A move to ESM is a separate, later epic, with its own ADR that supersedes this one.

## Consequences

- #1068 (closed) fixed the marketplace install of the `pm`, `core` and `data` scripts.
- A directory that ships CommonJS under a `"type":"module"` scope needs its own `{"type":"commonjs"}` file.
- New code stays CommonJS until the ESM epic is accepted.
