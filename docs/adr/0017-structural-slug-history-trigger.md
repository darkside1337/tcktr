---
id: ADR-0017
title: Slug history is recorded by a structural trigger
status: Accepted
date: 2026-12-12
deciders: project owner
supersedes: none
affects: [SPEC §6.5, §8.2, §18, §19; ADR-0007]
---

## Context

`ORG-11` and SPEC §8.2 require `organization_slugs` to record every slug an
organisation has held, including the current one, and never to delete or
reassign a row. Tenant resolution matches the current `organizations.slug`
first, then the history, so a previous slug keeps resolving to the same
organisation and can never be claimed by another.

Creation already inserts the current slug inside `private.create_organization`.
S-01 adds the rename path. If the append lives only in the new mutation, the
invariant is application-maintained: a second write path, a manual statement or
a future update path can change `organizations.slug` without recording it. The
organization also needs to reject another organisation's historical slug, which
`organizations_slug_key` cannot see.

## Options considered

- **Grant `tcktr_app` `INSERT` on `organization_slugs` and append in the
  mutation.** The simplest code path, but it widens the application role's write
  surface and still leaves the invariant dependent on every writer remembering
  to append. Rejected.
- **Add an `INSERT` policy and let ordinary RLS handle it.** `tcktr_app` holds
  `SELECT` only on the table, and an insert policy would need the same grant;
  this has the same drawback as the previous option. Rejected.
- **Application-managed append inside the rename transaction.** Atomic with the
  update, but duplicates the rule in application code and protects only the
  paths that call it. Rejected.
- **A structural `AFTER UPDATE OF slug` trigger backed by a pinned
  `SECURITY DEFINER` function.** Chosen.

## Decision

`private.record_organization_slug()` is a `SECURITY DEFINER` trigger function
owned by `postgres`, with `search_path = ''`, no user-id argument and `EXECUTE`
granted only to `tcktr_app` (revoked from `PUBLIC`, `anon`, `authenticated` and
`service_role`). The `organizations_record_slug` trigger runs
`AFTER UPDATE OF slug` on `public.organizations`, for each row, only when the
slug actually changes.

The function looks up the new slug in `public.organization_slugs`. If the row
exists for the same organisation, the slug is being re-adopted and no second row
is written. If it exists for another organisation, the function raises `23505`
and the update rolls back. Otherwise it appends the new slug; the previous rows
are never touched. `organizations_update` remains the authorization gate, so the
trigger only fires for a row the caller was allowed to update.

`organization_slugs` stays `SELECT`-only for `tcktr_app`: no table grant, column
grant or policy change. The trigger is `UPDATE`-only, because
`create_organization` remains the `INSERT` path that records the current slug.
The definer is registered as SPEC §6.5 P-10, because it writes outside ordinary
RLS, and is not user-callable outside its trigger.

## Consequences

- The append is schema-enforced on rename, including paths added later that do
  not call the settings mutation.
- Creation behaviour is unchanged; the invariant is not claimed to be
  trigger-enforced on `INSERT`.
- Another organisation's current slug is still rejected by
  `organizations_slug_key`; another organisation's historical slug is rejected
  by the trigger. Both raise `23505` and roll back the whole update.
- A `SECURITY DEFINER` function joins the §6.5 register and must be reviewed
  with its migration and the drift-gate snapshot: owner, pinned `search_path`,
  no user-id argument, and the routine grant.
- The drift gate gains one function, one trigger and one routine `EXECUTE`
  grant; policies, tables and indexes are unchanged.

## References

[SPEC §6.5, §8.2, §18, §19](../SPEC.md); [ADR-0007](0007-privileged-operations-and-audit.md);
[ROADMAP S-01](../ROADMAP.md); [S-01 plan §C.2–C.3, §D P1](../plans/S-01.md)
