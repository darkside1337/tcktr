---
id: ADR-0015
title: Organisation chrome is presentation, resolved in the layout
status: Accepted
date: 2026-12-11
deciders: project owner
affects:
  [
    SPEC §4.1,
    §4.3,
    §4.4,
    §19; FLOWS §2.6,
    §4; UI-REFERENCE P-08–P-11; ARCHITECTURE §1,
  ]
---

## Context

P-08 and P-09 are the same URL for a staff member and a customer, and P-10 and P-11 are the same URL for a ticket. The canvas draws different chrome for each: the staff shell with header and rail, the customer shell with an inset column and no rail. FLOWS §2.6 rejects one shell for both populations because it leaks queues, members and audit to customers.

[SPEC §4.1](../SPEC.md#41-three-layer-directory-structure--baseline) already says the `/o/[orgSlug]` layout is shell UI only and never the sole authorization boundary, and §4.4.4 requires every query and mutation to verify identity, membership and capability independently. What neither decides is where the role-dependent chrome is chosen, and how the layout and the page avoid resolving the same membership twice with different answers.

Next.js 16 adds a constraint that shapes the answer: a layout is async and receives `params`, so it can resolve membership, but it does not re-render on client navigation. The choice therefore has to survive a long-lived layout, not just a first paint.

## Options considered

- **Two route trees**, `/staff/...` and `/portal/...`. Clean chrome split, at the cost of duplicating every screen and breaking the `/o/[orgSlug]/...` contract and every invitation and notification link. Rejected.
- **One role-neutral shell** that hides what a role cannot use. Forbidden by FLOWS §2.6: the same shell leaks staff surfaces to customers, and CSS-hiding a capability is not a boundary. Rejected.
- **Chrome per page**, each page composing its own header and rail. Duplicates the shell across fifteen screens, drifts immediately, and makes the layout's role resolution optional rather than structural. Rejected.
- **The proxy chooses the shell.** The proxy is for session refresh and redirect hints only and must never authorize (SPEC §4.2); it also has no business reading membership from the database on every request. Rejected.
- **The organisation layout resolves presentation from active membership.** Chosen.

## Decision

`app/o/[orgSlug]/layout.tsx` is the only place the organisation chrome is chosen. It resolves the organisation and the viewer's active membership through `lib/tenant`, then renders the staff shell for `owner`, `admin` and `agent`, and the customer shell for `customer`.

The layout is presentation only. It passes nothing that authorizes anything: pages call feature queries and mutations, which resolve membership and capability again inside their own transaction, as SPEC §4.4.4 requires. The layout's role decides which header and rail are drawn; it never decides whether data is returned.

The presentation read is shared with the page for the request — the resolver is memoised per request, and the memo holds the resolved context, never the transaction. A page that needs the same presentation facts reuses them; a query that needs authorization does not, and re-verifies. The two cannot disagree about what is drawn, and neither can substitute for what is allowed.

Layouts do not read `searchParams`. Filters, sort and page number belong to the page.

Because a layout does not re-render on client navigation, a mutation that changes the viewer's own membership or role ends in a redirect or `router.refresh()`. A change of `orgSlug` is a different segment and resolves again. Account and invitation routes sit outside this subtree and keep `AuthShell`.

## Consequences

- One route and one layout per screen for both populations; invitation, notification and bookmark links stay valid.
- Chrome can be stale for the rest of a session if another person changes the viewer's role. That is acceptable because authorization does not live there: ineligible actions fail at the query or mutation, and P-23 renders from the page's own check. The remedy is a refresh, not a per-request role read in the layout.
- The layout performs a membership read before the page's data. It must stay a read: the shell cannot fetch tickets, counts or notifications, or the layout becomes a second data owner.
- A new organisation screen picks a population by living under the same subtree and being composed from the matching shell; it does not branch inside the page.
- The layout cannot be used to test permissions. Tests assert through queries and mutations at the feature-operation and RLS seams, never by rendering a shell.
- This narrows FLOWS §4 and SPEC §4.1 rather than replacing them: chrome is role-resolved presentation, authorization remains independent.
