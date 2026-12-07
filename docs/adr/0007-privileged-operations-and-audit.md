---
id: ADR-0007
title: Privileged operations and audit
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §6.5, SPEC §9, SPEC §19]
---

## Context

Some operations need privileges beyond ordinary user access, while their
authorization and audit behavior must stay explicit and testable. In v1
there is one application write path, so audit writes can be part of the
mutation transaction.

## Options considered

- Ad-hoc service-role use creates an unbounded, unauditable bypass.
- Database triggers that write audit rows duplicate domain rules in SQL, are
  harder to test, and surface errors at commit rather than the mutation
  boundary.
- A deferred constraint trigger is redundant while exactly one write path
  exists, adding complexity without protecting an additional path.

## Decision

Maintain an enumerated P-1…P-9 privileged-operation register. Implement
guarded `SECURITY DEFINER` helpers with no user-id arguments and `REVOKE`
from `PUBLIC`. Write audit records in application code inside the mutation
transaction. A deferred constraint trigger becomes mandatory as soon as a
second write path to the audited data exists.

## Consequences

Privilege use and audit writes remain bounded and visible at mutation
boundaries. The register and helper grants need careful maintenance;
app-written audit correctness depends on every current write path using the
transaction convention. A second path triggers additional database
enforcement. Reversal would require migrating audit ownership and
revalidating all privileged callers.

## References

[SPEC §6.5, §9, §19, §20; PRD §7.1 AUTH-08, §14 OD-05]
