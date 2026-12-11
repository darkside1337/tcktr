# Tcktr — Progress

**As of:** 2026-12-11, after S-00. This file is rewritten wholesale whenever it drifts. It is current state only and is not authoritative for anything; the documents it points to are.

## Current milestone / slice

Foundation. S-00 is complete. S-01 (tenancy hardening) is next and unblocked.

## In flight

- No feature slice or database code is in flight.
- Known limits from the design work: `ThemeToggle` and the per-browser reading are drawn and specified but not implemented ([ADR-0016](adr/0016-reading-preference.md)); the six redrawn P-19 account frames await human re-approval and the P-19 light composite is still a draft in [UI-REFERENCE.md](UI-REFERENCE.md#1-ownership); `Pagination` takes `page` and `pages` only as Doop enums (1–9); `InlineNotice` success and warning frames carry `role="alert"`, so code must render `role="status"`; `CopyField` has no drawn copied state; `Select`'s listbox model and the admin phone navigation are code-time; P-17's pager and filters are inert; the account menu reaches P-19 through an `AppHeader` part override; Marcus Webb's deletion entry has no same-person P-20 target; `NotificationPanel` focus trapping, Escape and focus return are code-time; the primary lockup is cropped to the reverse's 84:30 proportion, so the light and dark headers align; `Input` and `Textarea` carry no filled-value prop, so P-12 uploading shows placeholders while code renders the draft; the P-10 conflict frame is content-sized at 1440×1026; `SuccessNotice` was deleted on approval and its one Atlas-sheet instance is plain markup.
- The hosted project is linked. Google is enabled as the only provider and a real sign-in produced a session on 2026-12-08 ([ADR-0014](adr/0014-google-only-sign-in.md)). The Google OAuth client accepts `https://mxkjvdiukaibfgsustwy.supabase.co/auth/v1/callback`; an unauthenticated `/auth/v1/authorize` probe reached Google's sign-in page. The local stack has no external provider: it exists for RLS and CI tests.

## Completed

- **S-00, the walking skeleton, is complete.** A confirmed local test user signs in through the flag-guarded `/api/test/session`, creates an organisation through the real P-07 dialog, and lands on the empty P-08 staff queue. The creator is the sole active owner membership, the current slug row exists, and exactly one `organization.created` audit event carries `{name, slug}`. A second authenticated user with no membership gets the bare root P-21 surface at the same URL, never an empty queue. The journey is [tests/e2e/journey.spec.ts](../tests/e2e/journey.spec.ts); the organisation atomicity tests are under `features/organizations/tests/`, the RLS matrix is [features/tickets/tests/queries.integration.test.ts](../features/tickets/tests/queries.integration.test.ts), and the `lib/db` seam is under [lib/db/tests](../lib/db/tests/with-user-transaction.integration.test.ts).
- **Spike A1 passed** against the local direct connection: role and both claims bind inside `lib/db`, `private.current_user_id()` resolves the claim, RLS isolates organisations and enforces staff vs. customer visibility including internal-note derived records, unwrapped queries fail with `42501`, all ten tables carry ENABLE and FORCE RLS, and the §18 drift gate passes and rejects a deliberate `tcktr_login` grant. Evidence and the mutation transcript are in [spikes/A1.md](spikes/A1.md). Status is in [Gate status](#gate-status).
- **Spike A0 passed**: `SET LOCAL ROLE` and both claim settings survive transaction-mode pooling and reset between transactions ([evidence](spikes/A0.md)). No schema or application code changed, and the temporary roles were dropped.
- **Design is complete on the canvas and the UI reference is committed.** The twelve design batches are complete, with the review fixes applied; the P-19 redraw carries the Appearance section ([ADR-0016](adr/0016-reading-preference.md)). [UI-REFERENCE.md](UI-REFERENCE.md#1-ownership) owns the screen inventory, screen-to-frame index, canvas map, composition, geometry deltas, 390 reflow and per-screen code-time list, and is the porting entry point. [PORTING.md](PORTING.md) owns the translation procedure — vertical build order, primitive rules and Next.js 16 structure limits — and [ADR-0015](adr/0015-organisation-chrome-is-presentation.md) records that organisation chrome is resolved in the layout for presentation only, with authorization left in queries and mutations.
- **The design system is built.** Atlas is the adopted design system: Slate is the product default; [DESIGN.md](DESIGN.md#overview) owns the token values, component rules, contrast contract, voice and how the light reading is enabled. [globals.css](../app/globals.css) implements the semantic tokens and status/priority roles; [layout.tsx](../app/layout.tsx) loads Sen and the tooltip provider.
- `/design-system` is the single living internal reference: identity, logo, dark and light tokens, primitives, state matrices, product vocabulary, a staff-queue specimen with no page sidebar, ticket detail, customer shell and accessibility. There are no separate guide routes.
- The shadcn/base-ui primitives in `components/ui` are restyled to Atlas, including the newly installed table, dialog, alert-dialog, dropdown-menu, popover, tooltip, sheet, tabs, checkbox, radio-group, switch, avatar, scroll-area, pagination, breadcrumb, toggle and toggle-group.

## Blocked

Nothing blocks S-01. Spike A2 remains pending; [ROADMAP §3](ROADMAP.md#3-milestones) owns when it must pass, with gate detail in [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates).

## Next three actions

1. Begin S-01, tenancy hardening: two organisations, switching with no cross-tenant cache bleed, a fail-closed assertion, and the drift gate running in CI.
2. Run Spike A2 against the hosted pooler; [ROADMAP §3](ROADMAP.md#3-milestones) owns the gate it clears.
3. Run Spike B for the SSR session lifecycle and Google sign-in.

## Gate status

Criteria are not restated here: see [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates) and the milestone mapping in [ROADMAP §6](ROADMAP.md#6-gate-status). A0 and A1 have run; A2, B and C have not.

| Gate                                           | State                             |
| ---------------------------------------------- | --------------------------------- |
| A0 — hosted pooler feasibility                 | Passed ([evidence](spikes/A0.md)) |
| A1 — authenticated Drizzle + RLS               | Passed ([evidence](spikes/A1.md)) |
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
