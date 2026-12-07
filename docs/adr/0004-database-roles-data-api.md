---
id: ADR-0004
title: Database roles and Data API
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §6.2, SPEC §6.3, SPEC §6.6]
---

## Context

The request transaction must execute under a role whose grants and RLS
behavior fail closed, and the database must not expose an alternate API path
with different authorization semantics. The target hosted Supabase behavior
is not yet proven.

## Options considered

- Running request transactions as `authenticated` loses the fail-closed
  property: arbitrary queries can succeed under that role.
- Leaving the Data API open and relying on RLS alone retains a second access
  path reachable with a raw user JWT, with different semantics.
- Weakening RLS to accommodate an unverified hosted role arrangement
  abandons the intended security boundary.

## Decision

Use a dedicated `tcktr_app` role and a restricted login role, and close the
Data API. Prove this role model in Spike A1/A2. If hosted verification
fails, use the fallback specified in SPEC §6.6 rather than weakening RLS.

## Consequences

The intended request path has explicit, restricted database privileges, and
the Data API cannot become a parallel bypass path. Hosted support and pooler
behavior remain a verification dependency; maintaining a custom role model
and proving grants adds deployment work. Reversal to SPEC §6.6 requires
changing the connection/authorization arrangement and retesting fail-closed
behavior.

## References

[SPEC §6.2–§6.6, §20 Spike A0–A2]
