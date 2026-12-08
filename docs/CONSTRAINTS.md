# Tcktr — Constraints

## What this is

This file is the enforceable quality bar. It exists because agents under pressure quietly weaken tests, assertions and specifications to reach green, and a written bar makes that visible in the diff. The agreed bar is not a number: every [declared seam](SEAMS.md) is exercised, and every slice's exit tests pass. There is deliberately no coverage threshold.

## Non-negotiable constraints

| Constraint                                                           | What violation looks like                                                                       | Why it matters                                                                       |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| No skipped or disabled test without a linked reason.                 | `it.skip`, `test.fixme`, or a deleted test file with no issue or note pointing at it.           | Skipped tests still count as coverage in a report, so the suite lies.                |
| No deleted or commented-out assertion.                               | A test keeps its name but loses the line that proved the behaviour.                             | The test now passes for the wrong reason and nobody notices.                         |
| No new TypeScript or lint suppression without written justification. | `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, an inline `any`, added to silence an error. | A suppressed error is a decision; undocumented, it is debt that outlives the author. |
| No weakened gate assertion.                                          | A gate loosened, a threshold edited down, a check narrowed to the case that passes.             | The gate no longer measures what it claims, and drift becomes invisible.             |
| No test rewritten to match broken output.                            | The expected value changed in the same change as the code that broke it.                        | This converts a failing test into a false witness.                                   |
| No requirement priority changed in one document only.                | The same requirement is P1 in one place and P2 in another after an edit.                        | Two owners means two truths; downstream slices then build the wrong thing.           |
| No decision changed without an ADR.                                  | A choice is reversed in code or prose while the accepted record still says otherwise.           | Decisions become unreconstructable and the record turns into fiction.                |
| No document restating another's facts.                               | A schema, policy or requirement copied into a second file and edited there later.               | Copies drift and readers cannot tell which one is authoritative.                     |
| No reformatting mixed into a functional change.                      | Whitespace or line-wrapping churn buried in a substantive diff.                                 | Review cannot see the change, so the real risk passes unexamined.                    |

## How this is checked

Review is the primary mechanism today: a human or a reviewing agent reads the diff against this file. No automated check enforces the list above. The drift gate in [SPEC §18](SPEC.md#18-migration-and-schema-workflow), and the gate results ROADMAP section 6 requires, arrive with the scaffold and cover only what is mechanical — schema, grants, policies and recorded outcomes. They cannot judge whether an assertion still means what it did.

## What to do when a constraint blocks you

Stop. Report what is blocked, which constraint blocks it and why, and escalate to the owner of the affected document. Do not proceed through the constraint, and do not lower the bar so the work can continue. A blocked slice with an honest report is cheaper than a green suite that proves less than it claims.

## Changing this file

A constraint is removed or relaxed only by explicit owner decision, recorded in an ADR that states which constraint, why, and what now protects the property it guarded. Constraints are never relaxed silently, by convenience, or in the same change that needed the relaxation.
