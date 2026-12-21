---
name: close-report
description: The fixed final report for work on an issue — sections DONE, TESTS, LEFT, CAN CLOSE. Use at the end of every task that has a scope file; the kit's Stop hook refuses to stop without it.
---

# Close report

End the final message with exactly these four sections, each starting a line, in this order:

```
DONE: <what changed, files (path), commits (sha subject)>
TESTS: <test names red -> green; full run summary: passed/failed/skipped; coverage and mutation if run>
LEFT: <what is not done or out of scope, follow-ups with the file that needs changing; "nothing" if none>
CAN CLOSE: yes|no — <one-line reason>
```

Rules:
- Facts only, each claim checkable (file:line, command, sha). No "should work".
- TESTS shows the red output line and the green summary; if a test could not run, say so and why.
- LEFT lists files outside the scope that would need a change, instead of changing them.
- CAN CLOSE is `no` when tests fail, scope is incomplete, an ADR is pending, or a floor dropped.
- Add `Library checked: ...` (reuse-first) and `ADR: docs/adr/NNNN-...md | none` under DONE when relevant.
