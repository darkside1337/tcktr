---
id: ADR-0003
title: Driver, transaction RLS and drift gate
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §3, SPEC §6.3, SPEC §6.4, SPEC §18]
---

## Context

Request transactions must preserve transaction-local RLS context through the
chosen pooler, and declarative policies must remain visible to schema review
and drift checks from the first migration. The ORM and driver choices are
coupled to those constraints.

## Options considered

- `postgres-js` pipelines by default; Supabase warns this can hang queries
  or mismatch returned rows through the transaction pooler. Its
  `max_pipeline: 0` workaround breaks transactions.
- Stable Drizzle 0.45 leaves policies in hand-written SQL outside the
  schema, while current documentation describes v1 APIs; schema and policy
  representations drift.
- Adding the drift gate after schema creation creates a window in which
  tables exist without that control.

## Decision

Pin Drizzle v1 exactly at `1.0.0-rc.6`, use `node-postgres`, and build the
drift gate alongside the first migration. Preserve the SPEC's revert
checkpoint to `0.45.x` at the end of Foundation if the v1 path fails its
acceptance gate.

## Consequences

Transaction behavior avoids the identified pipelining hazard, and policies
participate in the chosen schema representation from the start. The
release-candidate ORM pin carries upgrade and validation risk; maintaining
the gate adds migration workflow work. Reversing requires restoring the
fallback and relocating policies to reviewed SQL, with a risk of drift.

## References

[SPEC §3, §6.3–§6.4, §18–§20 Spike A2; PRD §14 D-04, D-07]
