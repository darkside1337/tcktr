---
id: ADR-0009
title: Notification delivery
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §8.9, SPEC §13]
---

## Context

Notification delivery must be durable and respect current ticket
authorization. A live connection can outlast a permission change, so
real-time delivery cannot be treated as an authorization decision or as
proof of immediate revocation.

## Options considered

- Realtime subscriptions to ticket and message tables push authorization
  into connection-scoped cached state and duplicate the ordinary read path.
- Claiming immediate revocation while a connection retains cached
  permissions would contradict the user-facing success criterion and the
  documented delivery lag.

## Decision

Write persistent notification rows in the same transaction as the event that
creates them. Use Realtime only as an ID-only signal; clients re-query
notification data under RLS before displaying it.

## Consequences

Notifications survive disconnects and clients read them through the ordinary
RLS-protected path. Realtime signals may arrive late or be missed, so
clients need normal re-query behavior; immediate revocation of already
delivered IDs is not claimed. Reversal requires redesigning persistence,
fan-out and client reads together.

## References

[SPEC §8.9, §13, §14; PRD §14 OD-09, OD-11, D-06]
