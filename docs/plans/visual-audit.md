# Visual audit — execution plan

**Branch:** `refactor/visual-audit` (from `aeb9b15`, the S-05 tree, which is `main`).
**Basis:** four read-only audits of the running app against the Doop canvas `1Zrgvw7P9K`, covering P-08, P-09, P-10, P-11 and P-12 at 1440, 834 (P-10) and 390. Evidence and measurements: `/tmp/opencode/audit/`.

## Outcome

The ticket-flow screens match the approved frames in composition, geometry, type, tokens and state treatment, without regressing behaviour, accessibility or the S-05 contracts. Docs that disagree with the frames are corrected in the same slice so code and contracts stop diverging.

## Owner decisions (locked)

| #   | Decision                                                                  | Consequence                                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | P-08 rows gain the **assignee lane**                                      | Matches frame `11uMTywrFM`; the queue query and row grid change; UI-REFERENCE is corrected (it currently omits the lane).                                                                                            |
| D2  | `MessageEntry` gains a **32px avatar**                                    | Matches both detail frames; DESIGN's component line is extended.                                                                                                                                                     |
| D3  | P-10 details use a **right drawer at 834 and a full-screen panel at 390** | Matches `gFM4NOvAfS` and `GwrT8TsZLY`; replaces the bottom sheet; UI-REFERENCE's "sheet" wording is corrected.                                                                                                       |
| D4  | **Relative time** in lists and threads                                    | Matches the frames and DESIGN; the S-05 "absolute value" code-time note is reversed. `<time datetime>` keeps the absolute value in the attribute.                                                                    |
| D5  | Closed-state shape                                                        | Adopt the frames' panel geometry. `Reopen` stays S-07 and is not drawn. The P-11 frame's `Start a new request` is **not** added: it is new copy the FLOWS contract does not own. Recorded as a deliberate deviation. |

## Work packages

**W1 — Contracts (docs only).** `docs/DESIGN.md` (`MessageEntry` avatar), `docs/UI-REFERENCE.md` (P-08 lane; P-10 drawer/full-screen; relative-time note; any geometry the fixes establish). No code.

**W2 — Shared primitives and shells.** Mobile header truncation (`A…`), relative-time formatting helper, `MessageEntry` avatar + detached-row layout + internal-note bubble, head band and status pill, composer anatomy (bare field, `Reply` label, phone full-width send). Files: `features/conversations/components/**`, `features/tickets/components/**`, `components/shared/**`, the time helper, and their state tests.

**W3 — Screens.** P-08 lane/row grid/filters/pager; P-09 phone full-bleed list, stacked toolbar, trailing chevron, pager; P-10 summary band, drawer/full-screen details, closed panel, rail spacing/surfaces; P-11 head and closed notice; P-12 pinned foot, labels/placeholders, phone actions. Files: `app/o/[orgSlug]/tickets/**`, `features/tickets/queries.ts` (assignee lane only), `features/*/components/**`, e2e specs.

**W4 — Verification and record.** `pnpm run verify:full`, the six conversation/journey specs, axe, 390 coarse-pointer checks, `docs/PROGRESS.md`, and one scripted re-audit of the changed states against the same frames.

## Constraints

- Behaviour, copy and accessibility contracts from S-05 hold: internal notes stay staff-only, the closed guard, the reply-driven reopen, the 30/hour limit, the Copy contract strings, 44px coarse targets, `expectNoBlockingAxe`.
- No schema, migration, RLS, grant or auth change.
- Later-slice chrome stays out: S-06 assignment controls, S-07 status/reopen, S-08 attachments, S-09 notifications, S-10 history.
- Relative time must not cause hydration mismatch: the server renders the display label and the absolute value lives in `datetime`; no client-only formatting of the visible text.
- Red before green where the change is behavioural; visual-only changes are proven by the state tests, e2e and the re-audit.
- One green commit per package; the branch merges to `main` only on owner approval.

## Order

W1 → W2 → W3 → W4. W3 splits by surface (queue/customer list, ticket detail) once W2 lands, because they share the primitives.

## Non-goals

Doop canvas edits (the frames are the target), hosted access, seed-data changes, and any "improvement" the audit did not ask for.
