# Action Plan — Tcktr Test-Suite Audit Fixes

**Status:** Plan only; not started. No source files have been modified and no tests have been run for the audit/fix work. The tree is clean at `7d40fcc`; runtime/flake claims remain static-audit inferences until the verification gates below run.

**Source audit:** [2026-12-18-codebase-audit.md](../audits/2026-12-18-codebase-audit.md) and the follow-up consolidated audit report delivered 2026-12-19 (0 High · 5 Medium defects · 2 Medium improvements · 7 Low defects · 17 Low improvements).

## Scope summary

| Bucket              | Included                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Medium defects      | M1–M5 — all                                                                                                        |
| Medium improvements | MI2 (execute); MI1 (gated cleanup after ownership inventory)                                                       |
| Low defects         | LD1–LD7 — all                                                                                                      |
| Low improvements    | 10 selected; 7 deferred with reasons                                                                               |
| Flakiness/speed     | Scoped lock probes, deterministic waiter polling, Mailpit polling, auth project split, cleanup/sleep removal, scan |

---

## Phase 0 — Baseline and guardrails

1. Capture clean baseline:
   - `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`.
   - With local Supabase running: `pnpm test:integration` and `pnpm test:e2e`.
   - Record any pre-existing failures before touching files, especially the documented `invite-accept` route-announcer flake noted in `docs/PROGRESS.md`.
2. Keep every existing assertion intact. New regression tests go in first and must fail for the stated reason before implementation.
3. Runtime-dependent gates (`test:integration`, `test:e2e`, `test:e2e:prod`) are run when the local stack/browser is available; if unavailable, mark them **unverified**, not passed.

---

## Phase 1 — Medium defects and the shared-helper refactor

### M1. Per-invocation integration marker directories

**Files:** `vitest.config.mts`, `tests/support/integration-run.ts`, `tests/support/integration-global-setup.ts`, new `tests/support/integration-run-dir.ts`, `lib/db/tests/inventory-crash-sweep.integration.test.ts`, `tests/README.md`

**Changes**

- Add an invocation run-directory helper analogous to `tests/support/run-dir.ts`: env `TCKTR_INTEGRATION_RUN_DIR`, root `.test-runs/integration/<invocation-id>/`, inherited by workers.
- Write an owner file containing the runner PID so the global setup can distinguish live concurrent invocations from crashed ones.
- `IntegrationRun` writes its marker/journal inside this invocation directory; marker shape stays unchanged.
- At setup, sweep only stale/dead-run directories (owner PID not alive) plus any legacy flat root markers. Skip directories owned by live processes.
- At teardown, sweep only this invocation's directory and remove it when empty.

**Red/green tests**

- Unit tests for the run-dir helper: configured env reused; distinct invocations get distinct directories; live-owner directory is skipped while dead-owner directory is swept.
- Extend the crash-sweep test to cover dead-run recovery and prove a marker in a live-owner directory is untouched.

**Verification:** `pnpm test:unit`; targeted `pnpm test:integration` for `inventory-crash-sweep` plus full integration suite.

---

### M2. Run-scoped lock-order probes

**Files:** `features/tickets/tests/revision-lock-order.integration.test.ts`, `features/tickets/tests/ticket-write-lock-order.integration.test.ts` (+ optional shared helper in `tests/support/`)

**Changes**

- Scope every probe `application_name` with `run.id` (or a random per-run suffix) instead of using literals such as `revision-update-b`.
- Capture the target client's backend PID in `connect()` and make `waitUntilWaiting` poll ungranted locks for that specific PID (optionally also verifying application name), rather than matching a global literal name.
- Apply the same scoping to observer connections.

**Red/green test**

- Add a decoy session carrying the old unscoped name with an unrelated ungranted lock; assert the probe ignores it and only resolves when the actual target connection blocks. Run both lock-order suites.

**Verification:** targeted and full `pnpm test:integration`.

---

### M3. Avatar-race waiter count scoped to the test's connections

**Files:** `features/account/tests/avatar-races.integration.test.ts`, `lib/db/client.ts` (narrow test-only configuration hook), existing pool invariant test in `lib/db/tests/with-user-transaction.integration.test.ts`

**Changes**

- Replace the cluster-wide `count(distinct pid) from pg_locks where not granted` query with a count restricted to this test's pool connections: filter `pg_locks`/`pg_stat_activity` by a run-scoped `application_name` (and/or captured backend PIDs) for the test's pool.
- Remove the `(getPool() as unknown as { options: { max: number } }).options.max = 4` mutation. Configure the pool through a test-only, `isTestEnvironment()`-guarded helper with `max: 4` and a run-scoped application name before the first `getPool()` call; preserve the default `max: 1` invariant for all other tests.
- Ensure afterAll closes the pool and restores/does not leak test configuration.

**Red/green test**

- Open an unrelated blocked session on another profile and prove it does not satisfy the waiter count; existing upload/removal race tests must still observe their own 1 and 2 waiters. Keep the pool-default assertion in `with-user-transaction.integration.test.ts`.

**Verification:** targeted and full `pnpm test:integration`.

---

### M4. Per-invocation Playwright outputs and auth state

**Files:** `playwright.config.ts`, `playwright.prod.config.ts`, `tests/support/run-dir.ts` (or new artifact helper), `tests/auth.setup.ts`, `tests/e2e/auth.spec.ts`, `docs/TEST-PERF.md`, `tests/README.md`, `.github/workflows/ci.yml` if artifact globs need adjustment

**Changes**

- Derive invocation-scoped paths from the existing invocation id:
  - `outputDir`: `test-results/<invocation-id>`
  - JUnit: `<that dir>/junit.xml`
  - HTML report: `playwright-report/<invocation-id>`
  - Auth state: helper path under the invocation directory, used by both `auth.setup.ts` and `auth.spec.ts`
- Give the prod smoke its own invocation-scoped output directory (`test-results/prod-<id>` or equivalent) so it can never sit inside or clear a dev instance's output directory.
- Keep ports `3100`/`3200` fixed; documenting single active dev-server invocation per checkout is accepted by the audit recommendation, because a second run now fails cleanly on the port without touching the first run's artifacts. Update `tests/README.md` to state this explicitly.
- CI can continue uploading parent `test-results/` and `playwright-report/` directories recursively; confirm no workflow path assumes flat `test-results/auth.json`.

**Red/green tests**

- Unit-test the artifact-path helper: same invocation reuses the path; two invocations produce distinct output/auth paths.
- Run targeted Playwright auth setup/tests and then `pnpm test:e2e`; verify artifacts land under the invocation directory and no cross-run overwrite.

---

### M5. Separate build output for the production smoke

**Files:** `next.config.ts`, `playwright.prod.config.ts`, `.gitignore`, `tests/README.md`

**Changes**

- Support `distDir: process.env.NEXT_DIST_DIR ?? ".next"` in `next.config.ts`.
- Set `NEXT_DIST_DIR=.next-prod` in the prod Playwright web-server environment so both `next build` and `next start` use the isolated directory.
- Add `.next-prod/` to `.gitignore`; update docs/comments that currently imply only port separation.
- Leave dev and E2E builds on default `.next`; keep existing `.next/cache` CI caching working.

**Red/green tests**

- Unit-test the config's default and env-overridden `distDir` value.
- Manual/local gate: run `pnpm test:e2e:prod` alongside the dev config loaded to verify no `.next` mutation; if browser/local stack unavailable, mark manual gate unverified.

---

### MI2. Deduplicate `claimsFor`

**Files:** shared export at `tests/support/attachments.ts:23`; 35 test files with local `function claimsFor(` (organisations, notifications, audit, members, account, conversations, tickets, invitations, dashboard, `lib/db`, `lib/rate-limit`, `lib/tenant`)

**Changes**

- Replace each local identical helper with an import of `claimsFor` from `tests/support/attachments`.
- Remove imports of `VerifiedClaims` that become unused; leave production `claimsForUser` helpers in `actions.ts` untouched.
- No behavior change; this is a mechanical refactor verified by typecheck and the full integration suite.
- Optional static guard: assert in `tests/unit` that no test file re-declares `function claimsFor(` outside the shared support module.

**Verification:** `pnpm typecheck`, `pnpm lint`, `pnpm test:integration`.

---

## Phase 2 — Low defects (LD1–LD7)

### LD1. Clean E2E avatar objects

**Files:** `tests/support/cleanup.ts`, `tests/support/run.ts`, `tests/global-teardown.ts`

- Add `findRunAvatarPaths(db, owned)` querying `public.profiles.avatar_path` for the run's user IDs before rows are deleted.
- Call `deleteRunAvatarObjects(admin, paths)` in both `Run.deleteRows()` and `teardownRunIds()` before `deleteRunOwnedRows`; on storage failure preserve rows/users so the next teardown can rediscover the path.
- Regression test: seed a profile with `avatar_path`, run cleanup/teardown against a storage mock or local stack, assert the avatar object is removed and the path is found before row deletion.

### LD2. Centralize server-action manifest handling

**Files:** `tests/support/server-actions.ts`, `tests/e2e/thread-pagination.spec.ts`, `tests/e2e/notifications.spec.ts`, new unit test under `tests/unit/`

- Export a shared manifest reader/resolver that validates manifest shape, converts parse failures into actionable errors (with bounded retry/clear message for partially written files), and caches by file `mtime`/size or re-reads rather than process-lifetime caching.
- Require every requested allowlisted action to resolve for exact-set consumers; keep the ticket-write allowlist fail-loud behavior.
- Replace duplicated `loadEarlierIds` / `notificationLoadIds` implementations with the shared helper.
- Unit tests with temp manifest files: malformed JSON fails clearly; rewritten manifest is re-read; missing action fails loudly; valid actions resolve.

### LD3. Reset persistent mock implementation

**File:** `features/attachments/tests/mutations.integration.test.ts`

- Stop relying on `vi.clearAllMocks()` alone: call `storageMocks.mintDownloadUrl.mockReset()` in `afterEach` (or reset/restore the mock inside the test's `finally`).
- Add a regression test that a download test following the implementation-configured test sees a clean mock/default behavior.

### LD4. Make `waitForApplicationLock` fail on timeout

**Files:** `tests/support/attachments.ts`, `features/attachments/tests/schema.integration.test.ts`, new unit test

- Track whether a lock waiter was observed; if the poll budget is exhausted and `shouldStop` did not indicate the operation already settled, throw a clear timeout error naming the application/condition instead of returning silently.
- Add settlement tracking to `runConcurrentQuotaRace` so an already-settled operation exits via `shouldStop` rather than timing out.
- Unit-test with a stub `QueryExecutor`: always-not-waiting rejects; `shouldStop` true resolves without waiting; observed waiter resolves immediately.

### LD5. Transaction-scope `session_replication_role`

**File:** `tests/e2e/attachments.spec.ts:474-483`

- Replace session-level `set session_replication_role = replica` on the pooled `run.pg` connection with a dedicated client transaction: `begin; set local session_replication_role = replica; update ...; commit`, rolling back in `finally` and closing the client.
- Existing E2E test exercises the behavior; verify triggers are re-enabled for subsequent statements/tests.

### LD6. Derive Supabase verifier cookie name

**File:** `tests/e2e/invite-accept.spec.ts:892` (+ small helper if useful)

- Derive the cookie name from `NEXT_PUBLIC_SUPABASE_URL` using the installed Supabase client's naming rule (project reference from the local host) instead of hard-coding `sb-127-...`.
- Unit-test helper for `127.0.0.1` and `localhost` (and `[::1]` if the library's naming supports it).

### LD7. Settle raced query promises before ending clients

**Files:** `features/tickets/tests/revision-lock-order.integration.test.ts`, `features/tickets/tests/ticket-write-lock-order.integration.test.ts`

- Since the pending query promise is created before `waitUntilWaiting`, immediately attach a no-op rejection handler or route it through a helper that returns the original promise; additionally settle/catch pending work in `finally` before `client.end()`.
- Regression test: force the lock probe to fail while the target query is blocked and assert the rejection is handled and teardown completes without an unhandled rejection.

---

## Phase 3 — Selected Low improvements

| Item                              | Change                                                                                                                                                                                                                                                                                                                   | Why included / verification                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Unit routing gap for `tests/unit` | Add global `**/*.integration.test.{ts,tsx}` exclusion to the unit project; extend `tests/unit/vitest-projects.test.ts` to walk `tests/unit` and assert a hypothetical `tests/unit/foo.integration.test.ts` runs in zero projects.                                                                                        | Closes latent project-routing gap; red test first, then `pnpm test:unit`.                           |
| Coverage scope                    | Add `proxy.ts` and `components/**` to `coverage.include` (keeping existing excludes).                                                                                                                                                                                                                                    | Makes coverage report match production surfaces; no threshold, verify `pnpm test:coverage`.         |
| Overclaiming shallow test         | In `features/organizations/tests/queries.test.ts`, either mock/spy the `withUserTransaction`/DB seam and assert it is never called, or remove the redundant test since integration already covers no-session.                                                                                                            | Makes the test title true; verify `pnpm test:unit`.                                                 |
| Duplicate idle `/login` axe scan  | Remove the exact duplicate idle `/login` scan in `tests/e2e/auth.spec.ts` only if `accessibility.spec.ts` covers the same state at both widths/light mode; keep other scans until MI1 inventory proves equivalence.                                                                                                      | Small E2E speed win without losing a state; verify E2E accessibility/auth specs.                    |
| Env precedence docs               | Document accurately in `tests/README.md` that Playwright's config makes `.env.test` authoritative (overrides inherited exports), while Vitest `loadTestEnv()` preserves a deliberate shell export and relies on the local-stack guard.                                                                                   | Prevents operator confusion; no behavior change.                                                    |
| Mailpit polling                   | Replace fixed 60 × 250 ms loop with `expect.poll`/backoff intervals and include last HTTP status/detail diagnostics in failure message.                                                                                                                                                                                  | Faster arrival detection and better diagnostics; verify `invite-accept.spec.ts`.                    |
| `localStorage` helper order       | In `accessibility.spec.ts`, make `readInLight` origin-safe via `page.addInitScript` before navigation or navigate then set/reload; never touch storage on `about:blank`.                                                                                                                                                 | Removes hidden ordering dependency; verify accessibility spec.                                      |
| Auth project serialization        | Move the `with a session` describe from `auth.spec.ts` into its own spec assigned to the `auth` project (or keep only session-dependent tests there); leave session-independent auth tests in a project without the setup dependency.                                                                                    | Lets anonymous auth tests run parallel without waiting for setup; verify project tests and E2E.     |
| 300 ms race sleeps                | Replace the four fixed 300 ms `Promise.race` sleeps in `conversations/tests/mutations.integration.test.ts`, `tickets/tests/numbering.integration.test.ts` (×2), and `invitations/tests/mutations.integration.test.ts` with deterministic DB lock-waiter polling using the run-scoped application-name helper from M2/M3. | Removes wall-clock coupling and cuts ~1.2 s of artificial wait; verify repeat runs of those suites. |
| `pg.Pool.options.max` mutation    | Folded into M3: test-only pool configuration with scoped application name and documented reset/close; no production behavior change outside test environment.                                                                                                                                                            | Removes shared-pool internals mutation; verifies default `max: 1` preserved.                        |

---

## Phase 4 — Gated Medium improvement MI1

**P-08/P-09 E2E ownership**

- Do **not** delete E2E coverage blindly. First build an ownership matrix for `queue.spec.ts`, `inbox.spec.ts`, `customer.spec.ts` mapping each journey assertion and axe scan to existing API/component/integration coverage.
- Add or move missing lower-altitude coverage first (tests must fail if E2E coverage is temporarily removed), then remove only exact duplicate E2E assertions/scans that have a proven lower-level owner.
- Keep this phase gated: if a behavior has no lower-altitude test, retain the E2E assertion. Record the decision and any remaining overlap in `tests/README.md` or the relevant audit follow-up.

---

## Deferred Low improvements (with reasons)

| Deferred item                                                     | Reason                                                                                                                                                                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Glob matcher mirror in `tests/unit/vitest-projects.test.ts`       | Current matcher is adequate for the supported glob subset; replacing it requires adopting a real matcher and adds test infrastructure solely for this guard. Revisit if new glob syntax is introduced. |
| Enabling `restoreMocks` / `unstubEnvs` / `unstubGlobals` globally | High regression risk across ~200 `vi.fn` sites that may rely on default implementations; requires a separate audit. LD3 fixes the concrete leak surgically.                                            |
| 31 missing `try/finally` in integration `afterAll` blocks         | Broad mechanical churn; impact only occurs after cleanup already throws. Better as a separate predictable-sweep change, not mixed into these fixes.                                                    |
| `@smoke` / `@critical` test tags                                  | Would improve selective runs only after CI policy changes; no measured need yet.                                                                                                                       |
| E2E database reassertions (`invite-accept`, `account`)            | They provide end-to-end wiring assurance; trimming is a judgment call better handled alongside MI1 ownership mapping.                                                                                  |
| Default 5 s expect timeout / generous Realtime ceilings           | Unverified whether first-touch dev compile or degraded Realtime is actually causing failures; revisit after measuring baseline timings, since raising timeouts can mask slowness.                      |
| Broader duplicate axe scan consolidation                          | Wait for MI1 ownership inventory so no scanned state loses coverage; only the clearly identical idle `/login` scan is selected now.                                                                    |

---

## Execution order and verification gates

1. **Phase 0 baseline** → record results; keep tree otherwise untouched.
2. **M1 + M2 + M3 + LD4 + LD7** (shared lock/marker infrastructure first) → `pnpm test:unit`, targeted integration tests, then full `pnpm test:integration`.
3. **M4 + M5** → typecheck/lint/format, config unit tests, targeted Playwright, `pnpm test:e2e`, manual `pnpm test:e2e:prod` if available.
4. **MI2 + LD1–LD6 + selected Phase 3 improvements** → `pnpm verify` (format, typecheck, lint, both Vitest projects), `pnpm test:e2e`; run `pnpm test:coverage` to check updated coverage paths; repeat affected race suites multiple times.
5. **MI1 gated cleanup** → only after ownership matrix and lower-altitude tests pass; rerun full E2E and record any preserved overlap.
6. Final gate: `pnpm verify:full`; report any environment-dependent gate that could not run as unverified.

No implementation has started. Awaiting approval to execute this plan.
