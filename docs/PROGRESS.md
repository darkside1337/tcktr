# Tcktr — Progress

**As of:** 2026-12-10, after the batch 7 and 8 design batches. This file is rewritten wholesale whenever it drifts. It is current state only and is not authoritative for anything; the documents it points to are.

## Current milestone / slice

Foundation. S-00 is next and unblocked. No slice started.

## In flight

- **Atlas is the adopted design system.** Slate is the product default: a `#101010` canvas, `#1c1c1c` surfaces and one ultramarine primary. Slate Light is available by adding `light` to `<html>`; there is no toggle and no media query.
- [DESIGN.md](DESIGN.md) owns the tokens, component rules, contrast contract and voice. [globals.css](../app/globals.css) implements the semantic tokens and status/priority roles; [layout.tsx](../app/layout.tsx) loads Sen and the tooltip provider.
- `/design-system` is the single living internal reference: identity, logo, dark and light tokens, primitives, state matrices, product vocabulary, a staff-queue specimen with no page sidebar, ticket detail, customer shell and accessibility. `/design` redirects there; there are no separate guide routes.
- The shadcn/base-ui primitives in `components/ui` are restyled to Atlas, including the newly installed table, dialog, alert-dialog, dropdown-menu, popover, tooltip, sheet, tabs, checkbox, radio-group, switch, avatar, scroll-area, pagination, breadcrumb, toggle and toggle-group.
- Three design batches and their follow-up audit are complete on the Doop canvas and signed off by the human on 10 December: 39 app frames — 14 staff, 13 customer and 12 auth — reviewed on 9 December, then audited and corrected on 10 December (batch 4), and now `ready_for_dev`; the component catalogue was cleaned and `MessageEntry` gained a phone-head prop (batch 5); the prototype now covers 61 interactions, including the staff phone/tablet surface (batch 6). Canvas totals at that point: 85 frames, of which 39 screens are approved and the 46 reference frames (45 catalogue, one Atlas sheet) stay `draft`; 45 components. Two component-prop limits remained at that point: `Pagination` had no page-count prop and `QuietAction` had no `aria-label` prop. `Input` gained `invalid`, `error`, `type` and a working `placeholder` binding in batch 3.
- **Batches 7 and 8 are on the canvas.** Batch 7's ten state frames are approved; batch 8 (P-15, P-14, P-13) is 22 screen frames plus two prototype menu overlays (200×159 and 200×116); the screens were approved on 10 December and the overlays stay `draft`. The canvas now holds 127 frames and 52 components: 73 `ready_for_dev`, one `needs_review` (the `InlineNotice` main) and 53 `draft`. Known limits: `Pagination` takes `page` and `pages` only as Doop enums (both 1–9); `InlineNotice` success and warning frames carry `role="alert"` on the canvas because a component cannot vary its root role by tone, so code must render `role="status"`; `CopyField` has a `copied` prop but no drawn copied state; `Select`'s full listbox keyboard model and the admin phone navigation are code-time; `SuccessNotice` is deprecated and unused, to be removed in the batch 12 sweep; P-10's member link and every member-row destination wait for that sweep.
- No feature slice or database code is in flight. Spike A0 passed: `SET LOCAL ROLE` and both claim settings survive transaction-mode pooling and reset between transactions ([evidence](spikes/A0.md)). No schema or application code changed, and the temporary roles were dropped.
- The hosted project is linked. Google is enabled as the only provider and a real sign-in produced a session on 2026-12-08 ([ADR-0014](adr/0014-google-only-sign-in.md)). The Google OAuth client accepts `https://mxkjvdiukaibfgsustwy.supabase.co/auth/v1/callback`; an unauthenticated `/auth/v1/authorize` probe reached Google's sign-in page. The local stack has no external provider: it exists for RLS and CI tests.

## Blocked

Nothing blocks S-00. Spike A2 remains pending and must pass before PRD §12 criterion 10 is claimed.

## Next three actions

1. Begin S-00: the authenticated shell, organisation creation and the empty P-08 staff queue, built from the Atlas tokens and primitives in `/design-system`.
2. Run Spike A1 with the first migration: authenticated Drizzle and RLS over a direct connection, including the §18 drift gate.
3. Run Spike A2 against the hosted pooler before PRD §12 criterion 10 is claimed.

## Gate status

Criteria are not restated here: see [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates) and the milestone mapping in [ROADMAP §6](ROADMAP.md#6-gate-status). A0 is the only gate that has run; the shell and design system exist.

| Gate                                           | State                             |
| ---------------------------------------------- | --------------------------------- |
| A0 — hosted pooler feasibility                 | Passed ([evidence](spikes/A0.md)) |
| A1 — authenticated Drizzle + RLS               | Not run                           |
| A2 — hosted pooler behaviour, Data API closure | Not run                           |
| B — SSR sessions and Google sign-in            | Not run                           |
| C — storage, quota and Realtime                | Not run                           |
| TQ-19 — signed-upload policy branch            | Open                              |

## Pointers

| Question                                     | Document                                                    |
| -------------------------------------------- | ----------------------------------------------------------- |
| What is required, and how is success judged? | [PRD.md](PRD.md)                                            |
| What is the technical contract?              | [SPEC.md](SPEC.md)                                          |
| What is built next, and in what order?       | [ROADMAP.md](ROADMAP.md)                                    |
| Which screen, state or route?                | [FLOWS.md](FLOWS.md)                                        |
| How is the system shaped?                    | [ARCHITECTURE.md](ARCHITECTURE.md)                          |
| Why was a decision made?                     | [docs/adr/](adr/README.md)                                  |
| Conventions and the quality bar?             | [AGENTS.md](../AGENTS.md), [CONSTRAINTS.md](CONSTRAINTS.md) |
| Visual language, tokens and primitives?      | [DESIGN.md](DESIGN.md)                                      |
