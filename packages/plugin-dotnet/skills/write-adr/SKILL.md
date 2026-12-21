---
name: write-adr
description: Write an Architecture Decision Record in MADR format at docs/adr/NNNN-title.md and add it to docs/adr/README.md. Use when a change adds a project, layer dependency, runtime dependency, cross-cutting pattern, relaxes an architecture/analyzer rule or quality floor, or changes a shared contract.
argument-hint: "[short decision title]"
---

# Write an ADR (MADR)

1. Number: list `docs/adr/` and take the highest `NNNN` + 1, four digits (`0000` is the template).
2. File: `docs/adr/NNNN-kebab-case-title.md`, copied from `docs/adr/0000-template.md`
   (the kit ships it in `templates/docs/adr/0000-template.md`).
3. Fill every section; delete none:
   - **Status**: proposed (accepted only by the owner/reviewers);
   - **Context and Problem Statement**: 2–5 sentences, the forces;
   - **Decision Drivers**;
   - **Considered Options**: at least two, one of them "do nothing / keep current";
   - **Decision Outcome**: the chosen option and why, with **Consequences** (good and bad);
   - **Confirmation**: how compliance is checked (architecture test, analyzer rule, CI step);
   - **Pros and Cons of the Options**;
   - **More Information**: links (issue, PR, docs read through Context7).
4. Index: add a row to `docs/adr/README.md` (create it if missing):

   ```markdown
   | ADR | Title | Status | Date |
   |-----|-------|--------|------|
   | [0007](0007-use-polly-for-http-retries.md) | Use Polly for HTTP retries | proposed | 2026-12-21 |
   ```
5. Superseding: never edit an accepted ADR's decision; write a new ADR, set the old one's
   status to `superseded by [NNNN](NNNN-....md)`.
6. Link the ADR in the PR description ("ADR" section).
