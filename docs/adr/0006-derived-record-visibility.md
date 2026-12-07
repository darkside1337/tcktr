---
id: ADR-0006
title: Visibility of derived records
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §7.3, SPEC §7.4, SPEC §8.6, SPEC §8.7, SPEC §8.9]
---

## Context

An internal note is confidential not only as message content but through
every record or behavior that can reveal its existence. Notifications and
other derived access paths must apply the same ticket visibility rule as
direct reads.

## Options considered

- Restricting only `messages.visibility` still leaks internal-note existence
  through attachments, audit events, notifications and counts.
- A separate notification visibility predicate duplicates the ticket rule
  and can drift, leaving one path accessible after another is fixed.
- Treating derived records as harmless metadata ignores that their presence
  itself is sensitive.

## Decision

Internal-note visibility carries through every derived record and channel. A
single `can_view_ticket` predicate is used for notification visibility and
tests; the SPEC sections define the underlying authorization contract.

## Consequences

The same visibility boundary governs direct and derived access, reducing
inconsistent leaks. Derived queries and tests must apply the shared
predicate, which can constrain aggregation and delivery design. Reversal
would require auditing and repairing every derived path and its accumulated
exposure risk.

## References

[SPEC §7.3–§7.4, §8.6–§8.9, §13; PRD §6, §7.4 MSG-06]
