---
id: ADR-0010
title: RLS identity helper
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §6.1, SPEC §6.3, SPEC §7.4]
---

## Context

RLS policies need the authenticated caller identity under the restricted
application role. Hosted Supabase does not permit granting that role USAGE
on the `auth` schema, so identity extraction must cross a carefully bounded
privilege boundary.

## Options considered

- Calling `auth.uid()` directly from policies fails with SQLSTATE 42501
  because the application role cannot use the `auth` schema on hosted
  Supabase.
- Repeating `current_setting('request.jwt.claims')` parsing in each policy
  has no single owner for parsing and risks inconsistent handling.
- Granting `authenticated` membership to the application role hands the
  application role that role's privileges.

## Decision

Use `private.current_user_id()`, marked `STABLE` and `SECURITY DEFINER`,
owned by `postgres`, with a pinned `search_path` and no domain-table reads.
Invoke it as `(select private.current_user_id())` so PostgreSQL evaluates it
once per statement.

## Consequences

Policies have one identity parsing implementation without granting the
application role broader Supabase privileges. The helper is
security-sensitive infrastructure requiring careful ownership, search-path
and grant review. Reversal requires rewriting every policy and
re-establishing identity access under the hosted role model.

## References

[SPEC §6.1–§6.3, §7.4; PRD §14 D-01]
