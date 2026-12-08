---
id: ADR-0013
title: Move the source tree from src/ to the repository root
status: Accepted
date: 2026-12-08
deciders: project owner
supersedes: none
affects: [SPEC, ARCHITECTURE, PROGRESS, tsconfig, components.json]
---

## Context

The application was scaffolded under `src/`, so the three layers lived at
`src/app`, `src/features`, `src/lib` and `src/components`. The repository has no
other source root: `drizzle/` and `tests/` already sit at the top level. That
made `src/` an empty wrapper that every import, config path and document had to
repeat without adding a boundary of its own.

## Options considered

- Keep `src/`, because it is the common Next.js convention and separates
  application code from repository tooling. The cost is the extra path segment
  on every path once `drizzle/` and `tests/` already live at the root, so the
  separation it buys is partial.
- Move to the root: `app/`, `features/`, `lib/`, `components/`. Paths get
  shorter and the three-layer split is expressed by the top-level directories
  themselves.
- Keep the files under `src/` and only retarget the `@/*` alias. This changes
  nothing for the App Router, which discovers routes from the filesystem, and
  leaves the redundant wrapper in place.

## Decision

The source tree lives at the repository root: `app/`, `features/`, `lib/` and
`components/`. `tsconfig` maps `@/*` to `./*`, and `components.json` points its
`css` entry at `app/globals.css`. No runtime behaviour changes: routes, imports
and rendering are identical, only the path prefix moves.

## Consequences

[SPEC §4.1](../SPEC.md#41-three-layer-directory-structure--baseline) is amended
so its tree and prose use the root paths. Documents that name `app/`, `lib/` or
`features/` paths are updated to match. Future feature work adds directories
directly under `features/`, so paths are root-relative. ADR-0012's `src/app`
paths are historical and stay as written: ADRs are append-only, and a superseding
record is how a decision changes, never an edit to the old one.

## References

[SPEC §4.1](../SPEC.md#41-three-layer-directory-structure--baseline);
[ARCHITECTURE](../ARCHITECTURE.md)
