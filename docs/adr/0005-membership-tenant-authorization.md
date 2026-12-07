---
id: ADR-0005
title: Membership-based tenant authorization
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §7.1, SPEC §7.2, SPEC §7.2.1, SPEC §8.3]
---

## Context

People can belong to multiple organizations and hold different
responsibilities in each. Authorization must support immediate membership
changes and remain consistent between application checks and database
enforcement.

## Options considered

- Global user roles cannot express a person's organization-specific role.
- Roles embedded in JWT claims remain in tokens for their lifetime,
  preventing immediate revocation.
- Duplicating capability rules in application code and database policies
  gives two owners that inevitably diverge.

## Decision

Store organization-scoped roles on memberships, with the single-owner
invariant from OD-04. Use one typed capability matrix as the source for both
application authorization tests and RLS tests; follow SPEC §7 for its
definition.

## Consequences

Role changes and revocation are tied to current membership state, and one
capability definition can drive both test layers. The matrix and its
generated or consuming tests must be kept aligned as permissions evolve.
Reversal would require changing tenant identity semantics and reconciling
every policy and application check.

## References

[SPEC §7.1–§7.4, §8.3; PRD §5, §14 OD-04, OD-06]
