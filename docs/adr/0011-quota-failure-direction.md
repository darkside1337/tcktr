---
id: ADR-0011
title: Quota failure direction
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §8.7, SPEC §9, SPEC §12]
---

## Context

Storage deletion is external to the database transaction that marks an
upload expired. The lifecycle must represent failure between those
operations and choose which quota error direction protects the organization
limit.

## Options considered

- Releasing quota in the same transaction that expires a row assumes the
  storage delete can join that transaction. If deletion fails, the counter
  falls below real usage; uploads gated by that counter can then exceed the
  cap.
- A two-state lifecycle cannot distinguish an expired record whose bytes
  remain from one whose object has been reclaimed.

## Decision

Use `pending → expired → reclaimed`. Release quota only after storage
confirms deletion. An unresolved deletion leaves quota over-counted; retries
can later reclaim the object and release the reservation.

## Consequences

The accounting direction favors preventing cap overruns, and the explicit
reclaimed state supports retrying failed cleanup. A failed delete can
temporarily deny legitimate uploads by overstating usage; retries and lazy
reaping are needed to recover. Reversal risks under-counting live bytes and
violating the quota.

## References

[SPEC §8.7, §9, §12; PRD §7.5 ATT-02, §14 D-02]
