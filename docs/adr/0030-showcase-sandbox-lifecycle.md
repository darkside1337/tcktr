---
id: ADR-0030
title: Showcase sandbox lifecycle and privileged operations
status: Accepted
date: 2026-12-25
deciders: project owner
supersedes: none
affects:
  [
    SPEC §6.5,
    SPEC §8.10,
    SPEC §17,
    SPEC §18,
    SPEC §19,
    FLOWS,
    UI-REFERENCE,
    DESIGN,
  ]
---

## Context

The portfolio Showcase lets a visitor enter the real product as three real
users in a disposable, seeded **Harbour Supply** workspace: Maya Chen
(customer), Jordan Blake (agent) and Priya Nair (owner). Every read and write
must still pass through session verification, `lib/db`, `tcktr_app`, RLS,
audit, notifications and rate limits; the Showcase adds provisioning, fixture
seeding, real session switching, an inline tour and purge around the product,
with no mock UI and no authorization shortcuts.

The sandbox must therefore create and destroy real Supabase Auth identities and
real tenants without leaving stale sessions, shared credentials or demo special
cases in authorization. Hosting, a dedicated cloud project, public enablement
and the pilot gates in [the plan §7](../plans/portfolio-showcase.md#7-deferred-hosted-and-public-gates-not-claimed)
remain deferred.

## Options considered

- **Shared demo accounts with published passwords or one seeded organisation.**
  Rejected: visitors would share identities and data, one visitor's edits
  would leak to another, and stale sessions could outlive a visit.
- **Anonymous sign-in or a hosted `/api/test/session` dependency.** Rejected:
  anonymous identities bypass the normal Auth provider path, and a test-session
  endpoint is not a production demo credential flow.
- **Client-supplied user, organisation or redirect selection.** Rejected: it
  makes the browser the authority over which identity or tenant to assume.
- **Demo branches in RLS, capabilities, policies, rate limits or service-role
  domain queries.** Rejected: authorization must not carry `is_demo`
  predicates or special cases; demo-specific checks belong only to
  server-side lifecycle and configuration.
- **Reusing or refilling a retired assignment with the same Auth users or
  organisation.** Rejected: fresh identities and a fresh organisation per
  assignment are the isolation boundary, and a stale session or cookie must
  never reach a new visitor.
- **Mock UI or a separate `/demo` screen.** Rejected: the Showcase demonstrates
  the real product routes and real RLS, with the tour layered on existing
  screens.

## Decision

1. **Fresh identities per assignment.** One assignment gets one disposable
   `Harbour Supply` organisation (slug `harbour-supply` unless that slug is
   already held in `organizations` or its slug history, in which case the
   assignment-derived fallback is used) and three fresh confirmed Supabase Auth
   users. Synthetic non-deliverable addresses under the reserved `.invalid`
   domain are created server-side with the server-only Admin client
   (`SUPABASE_SECRET_KEY`, `email_confirm: true`); any transient password is
   random per mint, never stored or sent to the browser, and no SMTP provider
   is configured. Identities are never reused or refilled in place.

2. **Real SSR sessions.** After Admin creation, a server-only Supabase SSR
   client calls `signInWithPassword` and writes the genuine session cookie(s)
   through the existing `setAll` adapter, with `Secure` in production matching
   `lib/auth/server.ts`. `tcktr_demo_assignment` is an opaque random token
   cookie (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production) of
   which PostgreSQL stores only the SHA-256 hash. Persona switching resolves a
   persona key server-side through the assignment cookie to the mapped user ID
   and mints that user's real session; a visitor cannot name another user,
   organisation or arbitrary redirect.

3. **Local-only evidence recorded so far.** A local spike created a confirmed
   `.invalid` user with the Admin API, minted a session through the SSR
   adapter, verified it with `getClaims()`/`getUser()`, observed RLS-scoped
   reads in a `tcktr_app` transaction, and deleted the identity idempotently
   (`auth.admin.deleteUser` returning not-found on a second call; the old
   session cookie then failed with 403). A production build served on
   localhost accepted the `Secure` session cookie and completed the normal
   organisation route. This is local evidence only; hosted isolation and
   purge proofs are deferred.

4. **Private-only registry and issuance tables.** The sandbox adds
   `private.demo_assignments` (assignment registry, lifecycle state, expiry and
   purge snapshot) and `private.demo_issuance` (per-IP issuance ledger) in
   `drizzle/migrations/20261225233000_showcase_demo_sandbox/migration.sql`.
   Both are owned by `postgres`, have RLS and `FORCE RLS` enabled, no policies
   and no table grants to `PUBLIC`, `anon`, `authenticated`, `service_role`,
   `tcktr_login` or `tcktr_app`; access is only through the registered
   definers. No public table, public RLS policy or API-role grant changes.

5. **Enumerated privileged definers.** Nine `SECURITY DEFINER` functions in
   schema `private` are owned by `postgres`, pinned to `search_path = ''`, take
   no caller-supplied user-id argument or resolve no caller identity, are
   `REVOKE ALL`d from `PUBLIC`/`anon`/`authenticated`/`service_role`, and grant
   `EXECUTE` only to `tcktr_app`: `demo_claim_slot`, `demo_seed_activate`,
   `demo_resolve_assignment`, `demo_retire_assignment`, `demo_begin_purge`,
   `demo_purge_domain`, `demo_complete_purge`, `demo_list_due_assignments` and
   `demo_reap_stale_provisioning`. They take no caller `user_id` parameter and
   none resolves an actor from request claims; they are called from server-only
   modules via `withUserTransaction(null, …)` (the trusted-maintenance
   pattern), not by browser callers. Signatures, volatility, guardrails and
   purpose are registered in [SPEC §6.5](../SPEC.md#65-privileged-operations-register)
   P-25–P-33. `demo_seed_activate` binds the three server-provisioned persona
   Auth UUIDs as explicit arguments supplied by that server-only caller.

6. **Fixture baseline.** `demo_seed_activate` creates the organisation,
   the three profiles/memberships and the reviewed 10-ticket Showcase dataset
   once, marks the assignment `active` with idle expiry 900 s and absolute
   expiry 3600 s, and consumes no rate-limit counters. **TCK-1046 “Refund
   missing from February invoice”** starts Open/Normal with Maya's initial
   request and Jordan's existing public reply; status/priority/assignee counts,
   audit events, notifications and dashboard preview rows are the approved
   Showcase fixture, distinct from canonical Northwind. Every visitor action
   after seeding uses normal feature operations and limits.

7. **Limits, kill switch and surfaces.** Constants in `features/demo/domain.ts`
   bound the sandbox: idle TTL 900 s, absolute TTL 3600 s (touch extends idle
   only up to the absolute expiry), global active cap 8 (`provisioning` +
   `active`), per-IP issuance 10 per rolling hour, and stale-`provisioning`
   reaping after 5 minutes. `DEMO_ENABLED=1` (server-only; default off) is the
   kill switch for the `/` lobby, demo routes and provisioning; when off, the
   existing `/` redirect and product routes are unchanged. Provisioning,
   start, switch, reset and exit are POST-only with same-origin checks and
   `Cache-Control: no-store`; there is no queue. A bounded lazy sweep at
   start/switch/reset plus the `CRON_SECRET`-protected `/api/cron/demo` route
   drains due assignments. There is no `/demo` route and no modal tour: the
   tour renders inline on real product screens.

8. **Uploads off by default.** `DEMO_UPLOADS_ENABLED=0` (server-only; default
   off) makes demo mode refuse attachment reservation/upload server-side and
   hides upload affordances, with the helper copy “Attachments are off in the
   demo.” Only an explicit `DEMO_UPLOADS_ENABLED=1` permits demo uploads.

9. **Purge order.** Purging freezes the assignment to `purging` (releasing its
   active-cap slot), snapshots the registry organisation plus any stray
   organisations touched by the persona memberships and their attachment/avatar
   paths, then deletes the assignment's Auth users through the Admin API
   **before** domain cleanup (not-found is success). Deleting Auth identities
   first stops a stale session passing `requireUser()` in a write action such
   as organisation creation from adding a new tenant mid-purge.
   `demo_purge_domain` then deletes domain rows and private counters/revisions
   for the snapshot in FK-safe order, and storage objects are removed through
   the server-only storage helper before `demo_complete_purge` marks `purged`.
   Every step is idempotent and resumable; a partial failure keeps enough
   snapshot state for the next sweep. The append-only audit trigger is disabled
   only inside the purge transaction and restored before return (an error rolls
   both back).

10. **Dedicated-project boundary.** Local development uses the existing local
    Supabase stack. At hosting time the Showcase must run in its own disposable
    Supabase project and deployment, separate from real accounts, with the
    hosted gates in plan §7 unclaimed here.

## Consequences

- No authorization code or public RLS policy carries demo branches; the demo
  surface is bounded by server-side lifecycle, configuration and the private
  definer register. Reversing this design requires a superseding ADR and gate
  update.
- Purge correctness depends on the ordering: snapshot, Auth deletion, domain
  purge, storage deletion, completion. A stray organisation created in the
  snapshot-to-Auth-delete window is a known bounded race inherent in the
  ordered steps.
- A crash after Auth user creation but before `demo_seed_activate` leaves the
  persona IDs unrecorded in the registry; the service must use deterministic
  synthetic emails keyed by assignment ID (or immediate compensation) so the
  stale-`provisioning` sweep can remove them.
- The assignment-derived fallback slug is part of the contract: redirects and
  tests must use the slug returned by seed/resolve rather than assuming
  `harbour-supply`.
- Logs and responses must omit assignment tokens, session cookies and persona
  emails. The secret key and cron secret remain confined to server-only
  modules; the cron route authenticates with `CRON_SECRET` like the attachments
  cleanup route.
- Table and function names, grants, primary keys and guardrails are pinned in
  `scripts/db/gate.mts` and its snapshot/selftest; adding or changing a demo
  object requires a reviewed migration, snapshot update and gate run.
- Local lifecycle, fixture, RLS, grants, stale-token and purge tests are the
  evidence available at this stage. Hosted foundation, dedicated demo
  environment, pilot and public-enablement gates (plan §7) remain deferred and
  unclaimed.

## References

[SPEC §6.5](../SPEC.md#65-privileged-operations-register),
[SPEC §8.10](../SPEC.md#810-private-schema-inventory),
[SPEC §17](../SPEC.md#17-environment-and-deployment),
[SPEC §18](../SPEC.md#18-migration-and-schema-workflow),
[SPEC §19](../SPEC.md#19-architecture-decision-records-required),
[FLOWS](../FLOWS.md), [UI-REFERENCE](../UI-REFERENCE.md),
[DESIGN](../DESIGN.md),
[portfolio showcase plan](../plans/portfolio-showcase.md),
[showcase migration](../../drizzle/migrations/20261225233000_showcase_demo_sandbox/migration.sql),
[ADR-0007](0007-privileged-operations-and-audit.md),
[ADR-0023](0023-account-lifecycle-and-unassignment.md)
