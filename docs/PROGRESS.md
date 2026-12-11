# Tcktr — Progress

**As of:** 2026-12-11, after the batch 7–12 design batches. This file is rewritten wholesale whenever it drifts. It is current state only and is not authoritative for anything; the documents it points to are.

## Current milestone / slice

Foundation. S-00 is next and unblocked. No slice started.

## In flight

- No feature slice or database code is in flight.
- Known limits: `ThemeToggle` is drawn and specified but not implemented; the reading is remembered in the browser, so no schema change is involved; `Pagination` takes `page` and `pages` only as Doop enums (1–9); `InlineNotice` success and warning frames carry `role="alert"`, so code must render `role="status"`; `CopyField` has no drawn copied state; `Select`'s listbox model and the admin phone navigation are code-time; P-17's pager and filters are inert; the account menu reaches P-19 through an `AppHeader` part override; Marcus Webb's deletion entry has no same-person P-20 target; `NotificationPanel` focus trapping, Escape and focus return are code-time; the primary lockup is cropped to the reverse's 84:30 proportion, so the light and dark headers align; `Input` and `Textarea` carry no filled-value prop, so P-12 uploading shows placeholders while code renders the draft; the P-10 conflict frame is content-sized at 1440×1026; `SuccessNotice` was deleted on approval and its one Atlas-sheet instance is plain markup.
- The hosted project is linked. Google is enabled as the only provider and a real sign-in produced a session on 2026-12-08 ([ADR-0014](adr/0014-google-only-sign-in.md)). The Google OAuth client accepts `https://mxkjvdiukaibfgsustwy.supabase.co/auth/v1/callback`; an unauthenticated `/auth/v1/authorize` probe reached Google's sign-in page. The local stack has no external provider: it exists for RLS and CI tests.

## Completed

- **Design is complete on the canvas and the UI reference is committed.** The twelve design batches are complete, with the review fixes applied. The six P-19 account frames were redrawn on 2026-12-11 to add the Appearance section and approved the same day, so every screen frame is approved ([ADR-0016](adr/0016-reading-preference.md)). [UI-REFERENCE.md](UI-REFERENCE.md#1-ownership) owns the screen inventory, screen-to-frame index, canvas map, composition, geometry deltas, 390 reflow and per-screen code-time list, and is the porting entry point. [PORTING.md](PORTING.md) owns the translation procedure — vertical build order, primitive rules and Next.js 16 structure limits — and [ADR-0015](adr/0015-organisation-chrome-is-presentation.md) records that organisation chrome is resolved in the layout for presentation only, with authorization left in queries and mutations.
- **The design system is built.** Atlas is the adopted design system: Slate is the product default; [DESIGN.md](DESIGN.md#overview) owns the token values, component rules, contrast contract, voice and how the light reading is enabled. [globals.css](../app/globals.css) implements the semantic tokens and status/priority roles; [layout.tsx](../app/layout.tsx) loads Sen and the tooltip provider.
- `/design-system` is the single living internal reference: identity, logo, dark and light tokens, primitives, state matrices, product vocabulary, a staff-queue specimen with no page sidebar, ticket detail, customer shell and accessibility. There are no separate guide routes.
- The shadcn/base-ui primitives in `components/ui` are restyled to Atlas, including the newly installed table, dialog, alert-dialog, dropdown-menu, popover, tooltip, sheet, tabs, checkbox, radio-group, switch, avatar, scroll-area, pagination, breadcrumb, toggle and toggle-group.
- **Spike A0 passed**: `SET LOCAL ROLE` and both claim settings survive transaction-mode pooling and reset between transactions ([evidence](spikes/A0.md)). No schema or application code changed, and the temporary roles were dropped. Status is in [Gate status](#gate-status).

## Blocked

Nothing blocks S-00. Spike A2 remains pending; [ROADMAP §3](ROADMAP.md#3-milestones) owns when it must pass, with gate detail in [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates).

## Next three actions

1. Begin S-00: the authenticated shell, organisation creation and the empty P-08 staff queue, built from the Atlas tokens and primitives in `/design-system`. Batches 7–12 are signed off, so the design gate is clear.
2. Run Spike A1 with the first migration: authenticated Drizzle and RLS over a direct connection, including the §18 drift gate.
3. Run Spike A2 against the hosted pooler; [ROADMAP §3](ROADMAP.md#3-milestones) owns the gate it clears.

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
| Which frame, and what is code-time?          | [UI-REFERENCE.md](UI-REFERENCE.md)                          |
| How does a frame become code?                | [PORTING.md](PORTING.md)                                    |
| How is the system shaped?                    | [ARCHITECTURE.md](ARCHITECTURE.md)                          |
| Why was a decision made?                     | [docs/adr/](adr/README.md)                                  |
| Conventions and the quality bar?             | [AGENTS.md](../AGENTS.md), [CONSTRAINTS.md](CONSTRAINTS.md) |
| Visual language, tokens and primitives?      | [DESIGN.md](DESIGN.md)                                      |
