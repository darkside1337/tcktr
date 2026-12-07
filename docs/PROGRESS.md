# Tcktr — Progress

**As of:** 2026-12-07, after the interface map. This file is rewritten wholesale whenever it drifts. It is current state only and is not authoritative for anything; the documents it points to are.

## Current milestone / slice

Foundation. No slice started. Next is **S-00 — Walking skeleton**, currently blocked.

## In flight

- The application shell and shadcn/ui design system exist in the working tree: Next.js 16 App Router under `src/app`, Tailwind CSS v4 tokens, shadcn/ui primitives and a `/design` route.
- [FLOWS.md](FLOWS.md) now owns the screen inventory, routes, states and seven journeys. Design exploration on `/design` can start against it.
- No feature slice, database code or authentication work is in flight.

## Blocked

- **S-00** is blocked because Spike A0 has not run. Unblocked by running the hosted pooler smoke test ([SPEC §20](SPEC.md#20-technical-spikes-and-release-gates)).
- **S-00** is blocked because the minimal DESIGN.md does not exist. Unblocked by turning the FLOWS screen map into the minimal DESIGN.md: semantic colour roles, status and priority tokens, type, spacing, radius, elevation and state matrices.
- **S-02** is blocked because Resend sending-domain DNS (SPF, DKIM, DMARC) has not been started. Unblocked by creating the records and waiting out propagation ([ROADMAP §5](ROADMAP.md#5-sequencing-and-critical-path)).

## Next three actions

1. Design the screens in FLOWS.md on `/design`, starting with P-08, P-10 and P-12, and promote the foundations into the minimal DESIGN.md.
2. Run the Spike A0 smoke test against a hosted project.
3. Start the Resend DNS records the same day, so propagation runs alongside everything else.

## Gate status

Criteria are not restated here: see [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates) and the milestone mapping in [ROADMAP §6](ROADMAP.md#6-gate-status). The shell exists, but no gate has run, so no gate has passed.

| Gate                                           | State   |
| ---------------------------------------------- | ------- |
| A0 — hosted pooler feasibility                 | Not run |
| A1 — authenticated Drizzle + RLS               | Not run |
| A2 — hosted pooler behaviour, Data API closure | Not run |
| B — SSR sessions and email verification        | Not run |
| C — storage, quota and Realtime                | Not run |
| TQ-19 — signed-upload policy branch            | Open    |

## Pointers

| Question                                      | Document                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------- |
| What is required, and how is success judged?  | [PRD.md](PRD.md)                                                                 |
| What is the technical contract?               | [SPEC.md](SPEC.md)                                                               |
| What is built next, and in what order?        | [ROADMAP.md](ROADMAP.md)                                                         |
| Which screen, state or route?                 | [FLOWS.md](FLOWS.md)                                                             |
| How is the system shaped?                     | [ARCHITECTURE.md](ARCHITECTURE.md)                                               |
| Why was a decision made?                      | [docs/adr/](adr/README.md)                                                       |
| Conventions, quality bar and design language? | [AGENTS.md](../AGENTS.md), [CONSTRAINTS.md](CONSTRAINTS.md), DESIGN.md (planned) |
