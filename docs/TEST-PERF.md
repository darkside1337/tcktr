# Test performance baseline and ledger

Measured numbers for the test-speed work. Every entry is a real run on the
developer machine (12 logical cores, 15.7 GB RAM), not an estimate. CI runners
(4 vCPU) are slower; CI numbers are recorded here only when a CI run exists.

Raw junit reports for the two Vitest suites are committed next to this file:
`docs/test-perf/baseline-unit-junit.xml` and
`docs/test-perf/baseline-integration-junit.xml`. The E2E junit is a run
artifact (`test-results/<invocation-id>/junit.xml`, git-ignored), so no E2E
report is committed.

## Baseline (2026-12-16, branch `chore/test-suite-speed`, from `3959885`)

| Suite       | Command                 | Wall time                                 | Tests      | Files |
| ----------- | ----------------------- | ----------------------------------------- | ---------- | ----- |
| Unit        | `pnpm test:unit`        | 1.91 s (range 1.9–2.9 s over three runs)  | 671        | 44    |
| Integration | `pnpm test:integration` | 46.18 s (range 46.2–50.0 s over two runs) | 455        | 34    |
| E2E         | `pnpm test:e2e`         | 5.9 min (354 s; junit test time 348.2 s)  | 159 passed | 23    |

E2E ran at `workers: 1`, `fullyParallel: false`, `retries: 0` against `next dev`.

### Unit: slowest files (junit test time)

```
 1. 0.06s features/tickets/tests/status-actions.test.ts
 2. 0.04s features/organizations/tests/actions.test.ts
 3. 0.04s features/tickets/tests/filter-select.test.ts
 4. 0.04s features/tickets/tests/actions.test.ts
 5. 0.03s features/conversations/tests/actions.test.ts
 6. 0.03s lib/storage/tests/inspect.test.ts
 7. 0.03s features/invitations/tests/actions.test.ts
 8. 0.03s lib/auth/tests/proxy-helpers.test.ts
 9. 0.03s features/tickets/tests/assignment-actions.test.ts
10. 0.03s features/conversations/tests/reply-states.test.ts
```

Total junit test time 1.4 s. Wall time is dominated by startup and module
transform, not by any single test.

### Integration: slowest tests (junit test time)

```
 1. 11.51s features/notifications/tests/realtime.integration.test.ts
 2.  3.93s features/notifications/tests/realtime.integration.test.ts
 3.  2.03s features/notifications/tests/realtime.integration.test.ts
 4.  0.51s features/notifications/tests/realtime.integration.test.ts
 5.  0.45s lib/storage/tests/spike-c-storage.integration.test.ts
 6.  0.37s features/invitations/tests/mutations.integration.test.ts
 7.  0.33s features/tickets/tests/numbering.integration.test.ts
 8.  0.33s features/conversations/tests/mutations.integration.test.ts
 9.  0.32s features/tickets/tests/numbering.integration.test.ts
10.  0.18s features/attachments/tests/schema.integration.test.ts
11.  0.18s features/invitations/tests/acceptance.integration.test.ts
12.  0.17s features/conversations/tests/mutations.integration.test.ts
13.  0.17s features/conversations/tests/mutations.integration.test.ts
14.  0.17s features/tickets/tests/status.integration.test.ts
15.  0.17s lib/db/tests/notifications-rls.integration.test.ts
16.  0.16s features/attachments/tests/schema.integration.test.ts
17.  0.16s features/attachments/tests/cleanup.integration.test.ts
18.  0.14s features/attachments/tests/schema.integration.test.ts
19.  0.14s lib/storage/tests/storage.integration.test.ts
20.  0.14s features/invitations/tests/mutations.integration.test.ts
```

Total junit test time 32.0 s (import/transform account for the rest of the
46.18 s wall). The Realtime file alone is ~18 s of test time.

### E2E: slowest tests (junit test time)

```
 1. 8.18s notifications.spec.ts :: two users observe an assignment and a reply, and the live arrival never steals focus
 2. 8.07s status-transitions.spec.ts :: P-10 and P-11 pass axe at desktop and phone widths
 3. 6.82s invite-accept.spec.ts :: a customer accepts from a second context and lands on P-09 with its confirmation
 4. 6.79s assignment.spec.ts :: admin assigns from the inbox and the assignee finds the ticket in their filtered list
 5. 6.39s status-transitions.spec.ts :: rail closes resolved, reopens closed and disables priority only on closed
 6. 6.24s attachments.spec.ts :: a customer uploads two files and a staff internal-note attachment stays staff-only
 7. 6.00s status-transitions.spec.ts :: owner, admin and agent can change status and priority
 8. 5.54s tickets-create.spec.ts :: the customer creates two requests and every detail boundary holds
 9. 5.29s tenancy.spec.ts :: a member of two organisations sees only the active tenant and never a cached page
10. 5.19s conversation.spec.ts :: a customer and an agent exchange replies and the internal note stays staff-only
11. 4.92s attachments.spec.ts :: P-12, P-11 and P-10 pass axe with uploaded and rejected rows present
12. 4.50s notifications.spec.ts :: a verified session on the invite page gets the bell, and a removed member reloads to no data
13. 4.38s attachments.spec.ts :: P-12 uploading replaces the dropzone with the progress summary
14. 4.20s status-transitions.spec.ts :: phone Close ticket is resolved-only and close/reopen announce and move focus
15. 4.03s mobile-attachments.spec.ts :: upload and download fit 390 with 44px attachment targets
16. 3.93s attachments.spec.ts :: the staff rail and sheet list attachments, and the rail keeps them when closed
17. 3.87s status-transitions.spec.ts :: a stale customer reply keeps the draft, holds Enter and links the canonical request path
18. 3.70s status-transitions.spec.ts :: closing via the rail collapses any open editor and rests read-only
19. 3.52s status-transitions.spec.ts :: the 834 sheet changes status by keyboard, stays accessible and converges with the rail
20. 3.46s status-transitions.spec.ts :: rail status changes persist across reload, announce and keep focus
```

## Bell cost measurement

Method: a temporary measurement spec (deleted after the run) signed in one
owner and loaded four representative routes (`/tickets`, `/tickets/1`,
`/settings`, `/invitations`) four times per condition. In the blocked condition
it aborted only the notification module's Server Action POSTs (action ids
resolved from the dev server-reference manifest, the same technique
`tests/support/server-actions.ts` uses); nothing in the product changed. Time
was measured from navigation start to 300 ms of network quiet.

| Route          | normal (median) | blocked (median) | delta  |
| -------------- | --------------- | ---------------- | ------ |
| `/tickets`     | 829 ms          | 812 ms           | +17 ms |
| `/tickets/1`   | 789 ms          | 810 ms           | −21 ms |
| `/settings`    | 694 ms          | 753 ms           | −59 ms |
| `/invitations` | 743 ms          | 778 ms           | −35 ms |

Conclusion: blocking the bell's refreshes shows no measurable page-load cost;
the deltas flip sign and sit inside noise. The earlier static estimate that the
bell costs 20–90 s across the suite is **not confirmed** by this measurement.
The websocket join was left connected in both conditions, so this measures the
refresh queries, not the Realtime join.

## Phase 2 before/after

Measured on the same developer machine after steps 13–14. Baselines are from
the table above; integration was additionally measured at 42.21 s (456 tests)
before step 13. CI-capable figures are marked unmeasured rather than estimated.

| Suite       | Condition                                 | Before                                    | After                                               | Tests            |
| ----------- | ----------------------------------------- | ----------------------------------------- | --------------------------------------------------- | ---------------- |
| Unit        | `pnpm test:unit`                          | 1.91 s (range 1.9–2.9 s)                  | 1.73 s duration (2.01 s wall)                       | 671 passed       |
| Integration | `pnpm test:integration`                   | 46.18 s baseline (42.21 s before step 13) | 39.4 s median (38.7–40.5 s over three runs)         | 456 passed       |
| E2E         | `CI=1 pnpm test:e2e` (workers 2)          | 5.9 min at workers 1 (354 s)              | 3.5 min median (211.4–214.6 s over three soak runs) | 159 passed each  |
| E2E         | `pnpm test:e2e` local default (workers 4) | unmeasured                                | one run flaked: 158 passed, 1 failed (209.4 s)      | see Unresolved 5 |
| E2E         | CI runner (4 vCPU)                        | unmeasured                                | unmeasured                                          | unmeasured       |

## Phase 3 final before/after

Measured on the same developer machine at the Phase 3 tip. Phase 0 baseline is
the table at the top of this document.

| Suite       | Command                                   | Phase 0 baseline             | Phase 3 final                                 | Tests                 |
| ----------- | ----------------------------------------- | ---------------------------- | --------------------------------------------- | --------------------- |
| Unit        | `pnpm test:unit`                          | 1.91 s (range 1.9–2.9 s)     | 1.72 s duration (2.06 s wall)                 | 671 passed / 44 files |
| Integration | `pnpm test:integration`                   | 46.18 s (range 46.2–50.0 s)  | 39.0 s wall (38.72 s duration)                | 456 passed / 34 files |
| E2E         | `CI=1 pnpm test:e2e` (workers 2)          | 5.9 min (354 s at workers 1) | 206 s median (205–210 s over three soak runs) | 159 passed each       |
| E2E         | `pnpm test:e2e` local default (workers 4) | unmeasured                   | 203 s (one clean run)                         | 159 passed            |

E2E retains `fullyParallel: false`, `retries: 0`, Run isolation and the 5 s
expect timeout. The integration baseline had 455 tests; the 456th is the
Phase 2 S-09 Realtime test, not a Phase 3 addition.

### Phase 3 soak results

Three consecutive full `CI=1 pnpm test:e2e` runs (workers 2): 206 s, 210 s and
205 s; 159/159 passed in every run with zero failures and zero auth
rate-limit errors. One full local `pnpm test:e2e` (workers 4) also passed
159/159 in 203 s with zero failures and zero auth rate-limit errors.

The earlier `ECONNRESET` on `POST /api/test/session` was Playwright's
`APIRequestContext` keep-alive agent reusing a socket that `next dev` closed at
its ~6 s keep-alive timeout. Playwright 1.66.0 fixes this by giving the agent a
5 s timeout.

## Phase 2 E2E soak results

Three consecutive full `CI=1 pnpm test:e2e` runs with `fullyParallel: false`,
`retries: 0` and workers 2: 159/159 passed in 214.59 s, 211.41 s and
212.54 s. Zero failures and zero auth rate-limit errors. The auth service
confirmed the raised local limit (`GOTRUE_RATE_LIMIT_OTP=300`, mapped from
`sign_in_sign_ups`).

## Workers 6 experiment (rejected)

A full local run with the default raised to 6 workers failed: 150/159 passed
in 3.8 min. The nine failures were 5 s expect timeouts under load, spread
across attachments (1), invite-accept (5), mobile-attachments (2) and
status-transitions (1) - for example an upload row stuck at
`data-status="uploading"` and accept-invitation navigations that never left the
invite URL. There were no 429s and no reproducible shared-state collision; one
`next dev` server cannot serve six Chromium workers within the 5 s expect
budget. The local default stays at 4.

## Realtime replication-slot check after `db:reset`

Before reset, `pg_replication_slots` had two active slots
(`supabase_realtime_messages_replication_slot_` and
`supabase_realtime_replication_slot_`). After `pnpm db:reset` it had zero
slots; `realtime.integration.test.ts` still passed (6 tests, 16.48 s) and
recreated both slots during the run. There was no stale-slot blocker.

## CI reliability pass (2026-12-19, branch `fix/ci-reliability`)

The main E2E suite now runs against a production build instead of `next dev`
([ADR-0027](adr/0027-production-build-e2e.md)). Configuration facts, not
measurements:

- Server: `pnpm run build` (`cf workers types && next build`) followed by
  `pnpm exec next start --port 3100`, `NEXT_DIST_DIR=.next-prod`, webServer
  timeout 240 s. `.next-prod` is isolated from the `.next/` a developer's dev
  server uses.
- Forced-RTL exception (Phase 2 follow-up `7f0feb1`,
  [ADR-0029](adr/0029-forced-rtl-dev-server.md)): `i18n-rtl.spec.ts` and
  `mobile-i18n-rtl.spec.ts` run against a second `next dev` server on port
  3101 with `NEXT_DIST_DIR=.next-rtl` (`chromium-rtl` and `mobile-rtl`
  projects), because `pseudo-rtl` is rejected in production; every other
  project and the manual smoke stay on the production server on port 3100.
  Targeted production-only invocations start only the port 3100 server and
  never bind 3101; a full invocation starts both. Global teardown restores
  `next-env.d.ts` and `tsconfig.json` after Next rewrites their type paths.
- Workers: 1 under CI (`PW_WORKERS` still overrides), 4 locally. `retries: 0`,
  `fullyParallel: false` and the 5 s expect timeout are unchanged.
- `globalTimeout`: 20 min. The CI `e2e` job timeout is 45 min, so an overlong
  run is reported and its artifacts are written instead of being killed
  silently.
- CI checks out pull-request merge refs for pull requests (not the head branch
  alone) and `github.sha` for pushes to `main`, then runs a `changes` job that
  classifies changed files. `static` stays unconditional (generated-file check,
  `format:check`, `typecheck`, `lint`, build, unit tests), while `database`
  (schema and integration gates) and `e2e` (named "Full gate", Playwright) run
  only when `heavy=true`. Only diffs whose every changed path matches `docs/**`
  or `*.md` set `heavy=false`; a missing, zero or unknown base, a failed or
  empty diff, or any other path defaults to `heavy=true`. The combined tree is
  tested in those parallel jobs; there is no single `pnpm run verify:full` job.
  [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) owns the
  classification.
- CI caches `.next-prod/cache` and `.next-rtl/dev/cache` with separate exact
  keys hashing the lockfile and all source inputs, and no `restore-keys`.
  Playwright browsers are keyed on the exact installed Playwright version with
  no broad restore key. `setup-node` uses `cache: pnpm`. The browser suite
  still runs a fresh `pnpm run build` and `pnpm exec next start` plus
  `next dev`, so a restored cache cannot change test results.
- CI also has an experimental Supabase Docker image cache of
  `~/.cache/supabase-images/images.tar`, keyed on runner OS, Supabase CLI
  version and hashes of `supabase/supabase.lock` and `supabase/config.jsonc`.
  `database` restores and saves on miss; `e2e` is restore-only. A failed cache
  restore or `docker load` is non-fatal and falls back to pulling images. Keep
  it only if a measured cache hit beats the 48-53 s `supabase start` baseline;
  [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) owns the key and
  steps.
- CI pins `ubuntu-24.04`, Node 26 and the Node 24 action majors
  (checkout v7, setup-node v7, pnpm/action-setup v6, cache v6,
  upload-artifact v7). `permissions` is `contents: read`; only pull-request runs
  cancel in progress, so main pushes queue.
- pnpm supply-chain policy: `minimumReleaseAge: 1440` and
  `trustPolicy: no-downgrade`. `trustPolicyExclude` carries
  `eslint-import-resolver-typescript@3.10.1`, a 3.x backport published after
  4.x shipped provenance; revisit when that package ships a trusted update.

### Results

- **Baseline CI run 50540291413** (base `088c639`) **failed**: Browser
  journeys 251 passed / 1 failed in 7.7 min, a strict-mode
  `locator('header')` resolving two "My requests" links at
  `tests/e2e/customer.spec.ts:147`. The static/unit and integration/schema jobs
  passed. The locator is now scoped to the banner.
- **The final local full production-build E2E run on the `fix/ci-reliability`
  branch is green: 252 passed** (2.2 min at workers 4; CI uses 1 worker). That
  run predates the Phase 1 merge; the combined suite is 263 tests, with the 11
  forced-RTL specs on the dev server (ADR-0029). The two `i18n-locale` failures
  are fixed: Arabic runs with `.env.test`, the production contract asserts that
  pseudo-RTL is ignored in production, and the pseudo-RTL environment wiring is
  covered by `lib/i18n/tests/server-config.test.ts`.
- Final local Vitest counts: unit 122 files / 1396 tests, integration 57 files /
  727 tests.
- **Local combined full-gate run (2026-12-20, branch
  `fix/phase1-ci-reliability-followups`, local, workers 4 — not a CI runner):
  `pnpm run verify:full` passed in 280 s wall time (4m40s).** It ran
  format:check, typecheck, lint, both Vitest projects (194 files / 2317 tests),
  then all 263 Playwright tests across the production server on 3100 and the
  forced-RTL dev server on 3101 (Playwright reported 3.1m); `git status` showed
  no generated-file changes.
- **Measured CI baseline: run 52166541101 (2026-12-27, green).** Static checks
  and unit tests ~2.3 min; integration and schema gates ~3.1 min; Full gate
  ~11.4 min (Playwright step ~9.3 min); job durations sum to ~16.8 min. No
  speed comparison beyond this run is claimed.

## Unresolved

1. CI wall-clock is measured in the 2026-12-27 baseline above (run
   52166541101): static/unit ~2.3 min, integration/schema ~3.1 min, Full gate
   ~11.4 min, job-sum ~16.8 min. No further reduction is claimed.
2. The bell's cost is below noise at page-load level; any remaining cost
   (Realtime join, re-render after `SUBSCRIBED`, contention at higher worker
   counts) is unmeasured.
3. The Realtime integration file still dominates the integration suite (15.85 s
   of 38.72 s test time in the final run). The Phase 2 step-8 wait hardening is
   applied, but further reduction is not yet applied.
4. Six local workers is rejected for now: 150/159 passed, with nine
   load-induced 5 s expect timeouts. Making it work would need dev-server
   throughput work or a timeout policy change, not a worker-count change.
5. The benefit of the `.next-prod/cache` and `.next-rtl/dev/cache` CI caches is
   unmeasured; they are kept because their source-hashed keys cannot restore
   output from different sources.

## PR description

```markdown
## Summary

Speeds up the Tcktr test suite without changing product code, removing or
weakening tests, adding skips, or enabling retries. E2E keeps
`fullyParallel: false`, `retries: 0`, Run isolation, the 5 s expect timeout and
no CI sharding or per-worker databases.

Phase 1–2: batch cleanup and share the worker pool, reuse the signed-in session
per user, trim unused seeds, gate fixed holds with routes, harden Realtime
waits, batch the notification RLS matrix, record ticket writes by allowlist,
run auth in its own project, cache browsers/Next build, raise the local auth
rate limit and narrow audit-trigger locks/fan-out resets, and scale E2E workers
by environment (2 under CI, 4 locally).

Phase 3: move the phone notification sheet test to the Pixel 7 mobile project
and assert the pointer is coarse; replace `networkidle` waits with targeted
expectations (and `expect.poll` on tracked writes); batch 30 notification
inserts into one multi-row INSERT; narrow the failed-first-load route to the
resolved notification action ids and count aborts; seed invitation fixtures
through `run.seedInvitation` where helpers preserve the rows and side effects.

## Measured results (local machine, 12 logical cores)

| Suite       | Phase 0 baseline            | Final                                    | Tests                 |
| ----------- | --------------------------- | ---------------------------------------- | --------------------- |
| Unit        | 1.91 s (1.9–2.9 s range)    | 1.72 s duration (2.06 s wall)            | 671 passed / 44 files |
| Integration | 46.18 s (46.2–50.0 s range) | 39.0 s wall (38.72 s duration)           | 456 passed / 34 files |
| E2E         | 5.9 min (354 s, workers 1)  | 206 s median (205–210 s, workers 2 soak) | 159 passed each       |
| E2E local   | unmeasured                  | 203 s (workers 4, one clean run)         | 159 passed            |

Soak: three consecutive full `CI=1 pnpm test:e2e` runs passed 159/159 in
206 s, 210 s and 205 s with zero failures and zero auth rate-limit errors. One
full local `pnpm test:e2e` (workers 4) passed 159/159 in 203 s with zero
failures and zero auth rate-limit errors.

## Validation

- `pnpm test:unit` — 44 files, 671 passed.
- `pnpm test:integration` — 34 files, 456 passed.
- `CI=1 pnpm test:e2e` × 3 — 159 passed each; local `pnpm test:e2e` — 159 passed.
- Formatting checked on changed files; no product code or config changed in
  Phase 3.

## Follow-ups

- CI timings still need a workflow run.
- Realtime integration remains the slowest integration file (~15.85 s).
- The earlier one-off local workers-4 `ECONNRESET` flake was not reproduced.
```
