---
id: ADR-0008
title: Attachment lifecycle and upload transport
status: Accepted
date: 2026-12-07
deciders: project owner
supersedes: none
affects: [SPEC §8.7, SPEC §9, SPEC §12]
---

## Context

Attachments must support files up to the product limit while private
storage, signature validation and a shared organization quota remain
enforceable. Upload bytes and database state live in different systems and
cannot share one transaction.

## Options considered

- Proxying bytes through a Route Handler hits the hosting platform's 4.5 MB
  request-body cap, below the required 10 MB file size.
- Checking quota only at finalisation lets concurrent uploads each pass and
  collectively exceed the organization cap.
- A cron reaper adds infrastructure to babysit an accounting chore.

## Decision

Upload directly to private storage using a short-lived signed URL.
Atomically reserve quota when creating the upload intent, verify the stored
object before making it available, and lazily reap abandoned uploads. The
lifecycle and quota-release failure direction are specified in ADR-0011.

## Consequences

The transport supports the required file size without routing bytes through
the application; atomic reservation protects concurrent quota use, and lazy
reaping avoids scheduled infrastructure. The flow must reconcile state
across storage and the database, and signed URL semantics remain subject to
the SPEC's spike. Reversal breaks both quota correctness and the 10 MB
requirement.

## References

[SPEC §8.7, §9, §12, §20 Spike C; PRD §7.5 ATT-01–ATT-04, §14 D-02, OD-12]
