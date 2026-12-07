---
id: ADR-0001
title: Code boundaries
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §4, SPEC §4.1, SPEC §4.4]
---

## Context

Thin route composition must keep business rules and authorization from
acquiring competing owners as the feature set grows. The target structure
therefore needs to make feature ownership explicit while retaining a place
for genuinely shared technical infrastructure.

## Options considered

- Conventional controllers/services/repositories split one feature across
  layers; business rules and authorization acquire competing owners.
- Database access co-located in pages lets route shells accumulate domain
  logic and creates another owner for rules.
- A feature-only structure leaves no explicit home for shared technical
  infrastructure; it blurs reusable infrastructure with feature workflows.

## Decision

The application uses thin `app/` composition, vertical `features/*`
ownership for feature UI and operations, and shared `lib/*` technical
infrastructure. Feature modules own business rules; `lib/` does not own
feature workflows.

## Consequences

Feature behavior has a clear owner and pages stay focused on composition.
Shared infrastructure remains reusable. The trade-off is that
feature-to-feature sharing requires care so `lib/` does not become a second
domain layer. Reversal costs rules migrating into pages; each later feature
makes that migration worse.

## References

[SPEC §4, §4.1, §4.4; ARCHITECTURE §1]
