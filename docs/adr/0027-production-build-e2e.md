---
id: ADR-0027
title: E2E runs against a production build
status: Accepted
date: 2026-12-19
deciders: project owner
supersedes: none
affects: [SPEC §15, tests/README.md, docs/TEST-PERF.md]
---

## Context

The main Playwright suite ran against `next dev` on port 3100. Dev-mode
behaviour is not what ships: routes compile on demand, React StrictMode
double-invokes effects, and Server Action bursts queue differently. Full-suite
runs produced load flakes that passed in isolation; CI run 50540291413 failed
the browser job 251/252 with a strict-mode locator that resolved two "My
requests" links. A separate production smoke already proved a built server can
be tested, but it owned its own build and port 3200.

## Options considered

- **Keep `next dev` and raise timeouts or lower workers.** Rejected: it hides
  the failure instead of removing its cause, and retries are forbidden.
- **Shard into isolated jobs with their own database and server.** Deferred: it
  multiplies cost before the build mode is fixed, and the suite has no
  sharding.
- **Run the existing suite against `next build && next start`** (chosen): the
  same specs and assertions exercise the production server, and `.next-prod`
  keeps the build out of a developer's `.next/`.
- **Keep two independent production configs on ports 3100 and 3200.**
  Rejected: two configs owning `.next-prod` could clobber each other's output,
  and the fixed port already makes concurrent invocations fail cleanly. The
  smoke config now narrows the same build and server.

## Decision

1. `playwright.config.ts` starts `next build && next start` on port 3100 with
   `NEXT_DIST_DIR=.next-prod`; the webServer timeout is 240 s.
2. CI uses one worker (`PW_WORKERS` still overrides); local keeps four.
   `retries: 0` and the 5 s expect timeout are unchanged.
3. Playwright `globalTimeout` is 20 minutes, below the 45-minute CI e2e job
   timeout, so an overlong run is reported and its artifacts are written
   instead of being killed silently.
4. `/api/test/session` is enabled by `E2E_TEST_AUTH=1` plus a loopback Supabase
   URL, not by `NODE_ENV`. A deployment without the flag returns 404, and a
   hosted Supabase URL is refused even with it.
5. `playwright.prod.config.ts` extends the base config, narrows it to
   `tests/e2e/smoke`, and shares the `.next-prod` build and port 3100 server.
6. CI caches `.next-prod/cache` keyed on source hashes with no restore fallback,
   and Playwright browsers keyed on the exact installed Playwright version.

## Consequences

- E2E exercises the production server; dev-only behaviour such as StrictMode
  double effects and HMR is no longer part of the main suite. There are no
  HMR-specific specs.
- Every E2E invocation pays for a production build, so the webServer budget and
  the CI job timeout grow (45 min). CI timings for this suite do not exist yet.
- One E2E invocation per checkout remains the limit because the port and
  `.next-prod` are fixed.
- Test-only session minting no longer depends on `NODE_ENV`; it depends on an
  explicit flag and a loopback database URL.
- Tests that asserted dev-only behaviour, such as pseudo-rtl acceptance, move
  to unit coverage or assert the production behaviour.

## References

[SPEC §15](../SPEC.md#15-testing-strategy),
[tests/README.md](../../tests/README.md), [TEST-PERF](../TEST-PERF.md)
