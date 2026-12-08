# Tcktr — Progress

**As of:** 2026-12-08, after validating Google-only sign-in against the hosted project. This file is rewritten wholesale whenever it drifts. It is current state only and is not authoritative for anything; the documents it points to are.

## Current milestone / slice

Foundation. No slice started. Next is **S-00 — Walking skeleton**, blocked only by Spike A0.

## In flight

- **Atlas is the adopted design system.** Slate is the product default: a `#101010` canvas, `#1c1c1c` surfaces and one ultramarine primary. Slate Light is available by adding `light` to `<html>`; there is no toggle and no media query.
- [DESIGN.md](DESIGN.md) owns the tokens, component rules, contrast contract and voice. [globals.css](../app/globals.css) implements the semantic tokens and status/priority roles; [layout.tsx](../app/layout.tsx) loads Sen and the tooltip provider.
- `/design-system` is the single living internal reference: identity, logo, dark and light tokens, primitives, state matrices, product vocabulary, a staff-queue specimen with no page sidebar, ticket detail, customer shell and accessibility. `/design` redirects there; there are no separate guide routes.
- The shadcn/base-ui primitives in `components/ui` are restyled to Atlas, including the newly installed table, dialog, alert-dialog, dropdown-menu, popover, tooltip, sheet, tabs, checkbox, radio-group, switch, avatar, scroll-area, pagination, breadcrumb, toggle and toggle-group.
- No feature slice or database code is in flight. The hosted project is linked; Google is enabled as the only provider and a real sign-in produced a session on 2026-12-08 ([ADR-0014](adr/0014-google-only-sign-in.md)). The local stack has no external provider: it exists for RLS and CI tests.

## Blocked

- **S-00** is blocked because Spike A0 has not run. Unblocked by running the hosted pooler smoke test ([SPEC §20](SPEC.md#20-technical-spikes-and-release-gates)).

The previous S-00 design blocker is resolved: the design system and its normative owner now exist.

## Next three actions

1. Run the Spike A0 smoke test against a hosted project.
2. Confirm the Google OAuth client still carries the hosted callback URL, then treat sign-in as done rather than pending.
3. Begin S-00: the authenticated shell, organisation creation and the empty P-08 staff queue, built from the Atlas tokens and primitives in `/design-system`.

## Gate status

Criteria are not restated here: see [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates) and the milestone mapping in [ROADMAP §6](ROADMAP.md#6-gate-status). The shell and design system exist, but no gate has run, so no gate has passed.

| Gate                                           | State   |
| ---------------------------------------------- | ------- |
| A0 — hosted pooler feasibility                 | Not run |
| A1 — authenticated Drizzle + RLS               | Not run |
| A2 — hosted pooler behaviour, Data API closure | Not run |
| B — SSR sessions and Google sign-in            | Not run |
| C — storage, quota and Realtime                | Not run |
| TQ-19 — signed-upload policy branch            | Open    |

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
