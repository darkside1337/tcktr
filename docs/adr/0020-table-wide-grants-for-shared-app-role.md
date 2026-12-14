---
id: ADR-0020
title: Table-wide grants for the shared application role
status: Accepted
date: 2026-12-14
deciders: project owner
supersedes: none
affects: [SPEC §8.1, SPEC §8.2]
---

## Context

`tcktr_app` is the single application database role for both staff and
customers: a request transaction runs as that one role, and the caller's
identity arrives as a request claim rather than as a distinct database role.
Column-level `SELECT` grants are scoped to roles, not claims, so inside one
role they cannot vary between staff and customers: the columns granted for a
customer are also readable by staff, and narrowing them narrows every request.
RLS remains the row boundary and still decides which rows a request sees.
SPEC §8.1's visibility rule and §8.2's column-level grant requirement are
written against the intent that customers cannot read operational columns such
as `next_ticket_number` and `storage_used_bytes`; they remain normative.

## Options considered

- **Narrow the grants.** Granting `SELECT (id, name, slug)` on `organizations`
  satisfies the column-level requirement for customers but also removes the
  operational columns from staff requests, since both run as `tcktr_app`.
  Making the grant depend on the claim would require separate database roles,
  which ADR-0004 deliberately avoided for fail-closed authorization. Rejected.
- **A customer-facing view or role.** Exposing customers through a dedicated
  view or login role restores column granularity, but introduces a second
  access path with its own authorization semantics to keep in sync with RLS.
  Not adopted now; this is the trigger for revisiting.
- **Table-wide `SELECT` with RLS as the row boundary.** Chosen for now.

## Decision

`tcktr_app` is the single application database role for both staff and
customers, so column-level `SELECT` grants cannot vary by claim. RLS remains
the row boundary. The project accepts the table-wide `SELECT` on `profiles`
and `organizations` for now; no application query reads the operational
columns (`next_ticket_number`, `storage_used_bytes`) outside definer
functions/triggers. SPEC §8.1/§8.2 still state the column-level requirement and
remain normative. Revisit if a customer-facing DB role or view is introduced.

## Consequences

- A customer who can see an organisation row can also read
  `next_ticket_number` and `storage_used_bytes` directly, and a customer who
  can see a staff profile row can also read its `avatar_path`, `is_deleted`
  and timestamps, where SPEC §8.1 allows only `id` and `display_name`. That is
  a known information exposure, not a row-authorization bypass: RLS still
  limits which organisations and profiles are visible.
- The operational columns keep a single write path through definer functions
  and triggers, so the ticket counter and storage quota stay correct even
  though the columns are readable.
- Spec and grants diverge until a customer-facing view or role exists; this
  record documents the gap rather than lowering the SPEC requirement.
- Introducing a customer-facing DB role or view would let the column-level
  requirement be met without changing the application role, and this ADR
  should then be superseded.

## References

[SPEC §8.1, §8.2](../SPEC.md); [ADR-0004](0004-database-roles-data-api.md);
[ADR-0005](0005-membership-tenant-authorization.md)
