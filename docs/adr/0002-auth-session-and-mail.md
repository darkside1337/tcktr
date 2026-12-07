---
id: ADR-0002
title: Auth session handling and Auth mail
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §5, SPEC §13, PRD §7.1 AUTH-07, PRD §14 D-03]
---

## Context

Protected reads need efficient identity verification while
identity-sensitive writes need fresh account state. The P0 verified-email
and password-reset flows also depend on an email path that can deliver to
real users.

## Options considered

- Trusting server-side `getSession()` reads a cookie without revalidating
  it, so a forged cookie can be trusted.
- Calling `getUser()` for every read adds a network round trip where a
  short-lived JWT already bounds the read window.
- Deferring email leaves P0 onboarding unusable: Supabase built-in SMTP
  sends only two messages per hour to pre-authorised addresses.

## Decision

Use verified claims (`getClaims`) for protected reads and a fresh `getUser`
lookup for identity-sensitive mutations. Configure Resend SMTP as a P0 gate
for Auth verification and password-reset mail; application notification
email remains deferred.

## Consequences

Routine reads avoid an unnecessary identity lookup while sensitive mutations
use current Auth state. The JWT lifetime bounds stale read identity, and
fresh lookup costs a round trip on selected mutations. Resend configuration
and successful real delivery become release prerequisites; delivery
configuration adds operational work.

## References

[SPEC §5, §13; PRD §7.1 AUTH-07, §14 D-03]
