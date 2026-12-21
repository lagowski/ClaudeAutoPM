---
status: "{proposed | rejected | accepted | deprecated | superseded by [NNNN](NNNN-title.md)}"
date: {YYYY-MM-DD}
decision-makers: {names or roles}
consulted: {who was asked}
informed: {who is told}
---

# {short title, representative of the problem and the chosen solution}

## Context and Problem Statement

{2–5 sentences: the situation and the forces. Link the issue.}

## Decision Drivers

* {driver 1, e.g. a quality attribute or constraint}
* {driver 2}

## Considered Options

* {option 1}
* {option 2}
* {keep the current state}

## Decision Outcome

Chosen option: "{option}", because {justification: which drivers it meets best}.

### Consequences

* Good, because {positive consequence}
* Bad, because {negative consequence}

### Confirmation

{How compliance is checked: an architecture test (NetArchTest), an analyzer rule, a CI step,
a review checklist item.}

## Pros and Cons of the Options

### {option 1}

* Good, because {argument}
* Bad, because {argument}

### {option 2}

* Good, because {argument}
* Bad, because {argument}

## More Information

{Links: issue, PR, docs read (Context7 library IDs), related ADRs.}
