# 0007. Security baseline: Scorecard, least privilege, OIDC provenance, SBOM

- Date: 2026-12-21
- Deciders: owner (2026-12-21: "tak, rekomendacje")
- Links: decision 7 of #1067; implemented by #1072 (Scorecard), #1071 (permissions) and #1073 (OIDC
  provenance) and #1112 (SBOM)

## Status

accepted (owner 2026-12-21)

## Context

The public npm package is installed into user projects, so how it is built and published matters. The audit
for #1067 found:

- CodeQL: 6 alerts for missing workflow permissions, 69 open in total;
- npm 4.0.0 has no provenance;
- no published supply-chain score and no SBOM.

## Options

1. **A baseline of four parts**: OpenSSF Scorecard with published results, least-privilege `permissions` in
   every workflow, npm provenance through OIDC only, and an SBOM on each release.
2. **Fix the open CodeQL alerts only**: closes today's alerts, with nothing that measures or prevents the
   next ones.

## Decision

Option 1. The security baseline is:

- OpenSSF Scorecard with published results (target >= 7);
- least-privilege `permissions` in every workflow;
- npm provenance through OIDC only;
- an SBOM on each release.

## Consequences

- #1072 adds the Scorecard workflow (`publish_results`) and the README badge.
- #1071 sets top-level `contents: read` in every workflow.
- #1073 publishes by OIDC only, drops the `NPM_TOKEN` fallback and checks provenance after publish.
  Owner action: confirm the Trusted Publisher on npmjs.com first.
- #1112 attaches an SPDX SBOM to every published GitHub Release, in its own workflow beside the release
  workflow of ADR [0005](0005-releases-release-please.md).
