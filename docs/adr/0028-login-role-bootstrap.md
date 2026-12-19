---
id: ADR-0028
title: Login role bootstrap precedes migrations; db:env owns its attributes
status: Accepted
date: 2026-12-19
deciders: project owner
supersedes: none
affects: [SPEC §18]
---

## Context

`tcktr_app` is created by reviewed SQL migrations, but `tcktr_login` was
created only by `scripts/db/bootstrap-local.mts` (`pnpm db:env`). CI ran
`pnpm db:reset` before `pnpm db:env`, so on a fresh cluster Drizzle migrations
ran without the login role; a migration that granted or revoked on it failed
with `role "tcktr_login" does not exist`. A `DO` block guard fixed that one
migration, but any future migration or seed naming the role would fail again.
Roles are cluster-wide, so they survive `supabase db reset` (which recreates
the database) but not a fresh runner.

## Options considered

- **Swap the CI order (`db:env` before `db:reset`).** Rejected as the primary
  fix: the ordering would remain an undocumented dependency, and `db:reset`
  would still be unable to run on its own.
- **Create the role in a reviewed migration.** Rejected: a role is a cluster
  object, not database schema, and a migration would have to own attributes it
  cannot safely alter on a non-superuser local Postgres.
- **Make `db:reset` create a placeholder if absent** (chosen): migrations see
  the role, and `db:env` remains the only writer of its password, `LOGIN` and
  membership.

## Decision

`scripts/db/login-role.mts` provides `ensureLoginRole`. `db:reset` creates
`tcktr_login` as `NOLOGIN NOINHERIT` only when it does not exist, before
`drizzle-kit migrate`; it never alters an existing role. `db:env` owns the
password, `LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER` and the
non-inherited `SET ROLE tcktr_app` membership. `db:gate` keeps asserting the
final attributes.

## Consequences

- A fresh CI cluster can run reviewed migrations without depending on an
  `IF EXISTS` guard.
- `db:reset` is self-contained for migrations but still does not produce a
  usable `.env.test`; `db:env` remains required after it.
- On a local Postgres where the current user is not superuser, `db:env` can
  still fail altering the role (`42501`); that limitation is recorded, not
  fixed.

## References

[SPEC §18](../SPEC.md#18-migration-and-schema-workflow),
[ADR-0004](0004-database-roles-data-api.md)
