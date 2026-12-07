# Tcktr — Progress

**As of:** 2026-12-07, the documentation baseline commit. This file is rewritten wholesale whenever it drifts. It is current state only and is not authoritative for anything; the documents it points to are.

## Current milestone / slice

Foundation. No slice started. Next is **S-00 — Walking skeleton**, currently blocked.

## In flight

- Documentation baseline complete: PRD, SPEC, ARCHITECTURE, ROADMAP, PROGRESS, AGENTS, CONSTRAINTS, REVIEW_REPORT and the ADR set (eleven records plus an index).
- No implementation work in flight.

## Blocked

- **S-00** is blocked because Spike A0 has not run. Unblocked by running the hosted pooler smoke test ([SPEC §20](SPEC.md#20-technical-spikes-and-release-gates)).
- **S-00** is blocked because the minimal DESIGN.md does not exist. Unblocked by writing the tokens, primitives and state vocabulary that S-00 declares as an enabler ([ROADMAP §4](ROADMAP.md#s-00--walking-skeleton)).
- **S-02** is blocked because Resend sending-domain DNS (SPF, DKIM, DMARC) has not been started. Unblocked by creating the records and waiting out propagation ([ROADMAP §5](ROADMAP.md#5-sequencing-and-critical-path)).

## Next three actions

1. Run the Spike A0 smoke test against a hosted project.
2. Start the Resend DNS records the same day, so propagation runs alongside everything else.
3. Write the minimal DESIGN.md.

## Gate status

Criteria are not restated here: see [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates) and the milestone mapping in [ROADMAP §6](ROADMAP.md#6-gate-status). Nothing has been built, so no gate has passed.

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
| How is the system shaped?                     | [ARCHITECTURE.md](ARCHITECTURE.md)                                               |
| Why was a decision made?                      | [docs/adr/](adr/README.md)                                                       |
| Conventions, quality bar and design language? | [AGENTS.md](../AGENTS.md), [CONSTRAINTS.md](CONSTRAINTS.md), DESIGN.md (planned) |
