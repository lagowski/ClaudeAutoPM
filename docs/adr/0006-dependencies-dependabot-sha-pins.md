# 0006. Dependencies: Dependabot security updates on, actions pinned by SHA

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje")
- Links: decision 6 of #1067; implemented by #1077 (Dependabot, vulnerabilities) and #1071 (SHA pins)

## Status

accepted (owner 2026-12-21)

## Context

The audit for #1067 found, in the supply chain:

- 25 of 29 GitHub Actions are not pinned by SHA, so a moved tag changes what runs in CI;
- the production dependencies carry 1 critical and 2 high vulnerabilities;
- Dependabot security updates are off.

## Options

1. **Dependabot with security updates on, and every action pinned by SHA**: GitHub-native, and Dependabot
   keeps the SHA pins current.
2. **Renovate**: more configurable, but a third-party app beside the `.github/dependabot.yml` already here.
3. **Pin by tag and update by hand**: nothing to do, and the audit findings stay.

## Decision

Option 1. Dependabot with security updates ON, and actions pinned by SHA.

## Consequences

- #1071 pins every action by SHA and sets top-level `contents: read`.
- #1077 fixes the production vulnerabilities and gates `npm audit --omit=dev` in CI.
- Owner action: turn on Dependabot security updates in the repo settings (#1077).
