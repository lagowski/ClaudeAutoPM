# 0005. Releases: release-please with Conventional Commits

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje")
- Links: decision 5 of #1067; implemented by #1083

## Status

accepted (owner 2026-12-21)

## Context

A release is cut by hand: pushing a `v*` tag runs `.github/workflows/npm-publish.yml`, and `CHANGELOG.md` is
written by hand under `[Unreleased]`. The audit for #1067 found the newest GitHub Release at v3.23.1 while the
tags reach v4.0.0, so releases and tags have drifted apart.

## Options

1. **release-please with Conventional Commits and a PR-title check**: the release PR, the version, the tag,
   the GitHub Release and the CHANGELOG are generated from the merged commits.
2. **semantic-release**: also generated, but it publishes on every merge, with no release PR to review.
3. **Keep tagging by hand**: nothing to do, and the drift seen in the audit continues.

## Decision

Option 1. release-please with Conventional Commits, enforced by a PR-title check. Releases and the
CHANGELOG are generated.

## Consequences

- #1083 adds release-please and the PR-title commitlint check.
- Owner action: give Actions permission to create PRs and add `RELEASE_PLEASE_TOKEN` (#1083).
- PR titles must be Conventional Commits, since squash merges turn them into the commit messages.
- The hand-written `[Unreleased]` CHANGELOG step goes away once #1083 lands.
