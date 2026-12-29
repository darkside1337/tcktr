# Tcktr — Test Harness

The [seam definitions](../docs/SEAMS.md) say what each altitude proves. This file says where those tests live, how the shared fixtures work, and how to run them. The quality bar is [CONSTRAINTS](../docs/CONSTRAINTS.md): there is no coverage threshold, and no test may be skipped or weakened to reach green.

## Layout

| Path                                             | Holds                                                                                                                                                                              | Runner      |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `features/<feature>/tests/*.test.ts`             | Unit tests for that feature: schemas, domain rules, action and query wiring.                                                                                                       | Vitest unit |
| `features/<feature>/tests/*.integration.test.ts` | Feature operations against the local Postgres stack under real roles.                                                                                                              | Integration |
| `lib/<module>/tests/*.test.ts`                   | Unit tests for shared infrastructure and pure helpers.                                                                                                                             | Vitest unit |
| `lib/<module>/tests/*.integration.test.ts`       | Database, session, transaction and policy infrastructure.                                                                                                                          | Integration |
| `tests/unit/*.test.ts(x)`                        | Unit tests for app-level surfaces that have no feature home, such as the root boundary.                                                                                            | Vitest unit |
| `tests/e2e/*.spec.ts`                            | Playwright browser journeys, including accessibility, geometry and forced-RTL checks (`i18n-rtl.spec.ts`, `mobile-i18n-rtl.spec.ts`).                                              | Playwright  |
| `tests/showcase/`                                | Standalone showcase journeys and global teardown for the demo sandbox on port 3102.                                                                                                | Playwright  |
| `tests/support/`                                 | Fixtures and helpers shared by one or both runners, including `rtl.ts` and the physical-utility scan in `physical-utilities.ts` (ratcheted by `tests/unit/rtl-utilities.test.ts`). | —           |
| `tests/auth.setup.ts`                            | Playwright setup project: one signed-in storage state for the run.                                                                                                                 | Playwright  |
| `tests/global-teardown.ts`                       | Sweeps e2e users and rows left by interrupted runs in its own invocation's marker directory.                                                                                       | Playwright  |
| `playwright.showcase.config.ts`                  | Standalone showcase config (`pnpm test:e2e:showcase`): its own port, dist dir and invocation-scoped artifacts.                                                                     | Playwright  |

Naming selects the project: a file ending in `.integration.test.ts(x)` runs only in the integration project; every other `*.test.ts(x)` under `app/`, `features/`, `lib/` or `tests/unit/` runs in the unit project. `tests/e2e/*.spec.ts` and `tests/showcase/*.spec.ts` are Playwright only.

Put a test at the lowest seam that can catch its bug. A rule or schema goes next to its module; anything that needs real roles, transactions or SQL belongs in the integration project; a whole user story goes in `tests/e2e/`. Do not put database tests in `tests/unit/`, and do not make an integration test prove presentation.

E2E ownership (MI1): `tests/e2e/queue.spec.ts`, `inbox.spec.ts` and `customer.spec.ts` keep their journey assertions because each owns browser routing, filter/history wiring, geometry, role composition, or an accessibility state not covered lower. The only exact duplicate removed was `inbox.spec.ts`'s populated/filtered staff queue axe scans, already owned by `accessibility.spec.ts` at 1440 and 390; no lower-altitude tests needed to be added first. Remove another E2E assertion only with an ownership matrix proving the same state is asserted lower.

## The run fixture

`tests/support/run.ts` exports `test` and `expect`. Importing Playwright's `test` directly skips the fixture, so e2e specs use this module instead.

Each test gets a fresh `Run`; the fixture starts it before the test, waits for the page to quiesce, and always calls `cleanup()` afterwards, including on failure or retry. A passed test removes its marker only after a complete cleanup; a failed or interrupted test keeps the marker even when cleanup succeeds, because an organisation created through the UI before it was tracked is reachable only through the marker's run id and the guarded slug discovery. A cleanup failure is fatal and keeps the marker for global teardown. A run writes `.test-runs/e2e/<invocation-dir>/<run.id>.json` so global teardown can find its leftovers; each Playwright invocation gets its own marker directory, so overlapping runs tear down only their own markers. A crashed invocation leaves its directory and fixtures behind, because no later invocation's teardown visits it; `pnpm test:clean` sweeps `.test-runs/e2e/*` directories older than 24 hours through the same teardown, keeping a directory until its run cleans up completely. `run.id` is embedded in every email and slug it creates. The fixture checks URLs with the shared `assertLocalValue` guard: localhost, `127.0.0.1` and `[::1]` loopback hosts are allowed, while non-local hosts and `?host`/`?hostaddr` overrides are refused.

Playwright artifacts are invocation-scoped too: output goes to `test-results/<invocation-id>/`, the JUnit report to `test-results/<invocation-id>/junit.xml`, the HTML report to `playwright-report/<invocation-id>/`, and the saved auth state to `test-results/<invocation-id>/auth.json` (both `tests/auth.setup.ts` and `tests/e2e/auth.spec.ts` read the same helper path). The production smoke writes to its own `test-results/prod-<invocation-id>/` so it never sits inside or clears a main invocation's output directory. CI uploads the parent `test-results/` and `playwright-report/` directories recursively and does not assume a flat `test-results/auth.json`.

- `createUser(key, displayName)` creates a confirmed auth user through the Admin API, inserts its `profiles` row and returns `{ id, email, password }`. `key` must be unique within the test.
- `seedOrganization({ name, slug, members })` inserts the organisation, its `organization_slugs` row and one membership per entry (`role`, optional `status`), and returns the organisation id. Name slugs `e2e-${run.id}-...` so cleanup can find anything the helpers did not insert.
- `seedTicket({ organizationId, number, customerUserId, subject, status?, priority?, assigneeUserId? })` inserts a ticket with the migration-role client (`status` defaults to `open`, `priority` to `normal`, `assigneeUserId` to unassigned) and tracks it.
- `seedMessage({ ticketId, authorUserId, visibility, body })` inserts a public or internal message on a seeded ticket, tracks it and returns its id.
- `seedInvitation({ organizationId, email, role, invitedBy, token?, expiresAt?, acceptedAt?, revokedAt? })` inserts an invitation with the production token hash (optional timestamps cover the expired, accepted and revoked states), tracks it and returns `{ id, token, email, role }`.
- `seedNotification({ recipientUserId, organizationId, ticketId, type })` inserts an unread notification with the app's event payload, tracks it and returns its id.
- `signIn(request, context, user)` posts to `/api/test/session` and copies the resulting cookies into the browser context.
- `run.pg` is a lazily connected direct database client for assertions and setup. Call `run.track(table, id)` for any row created outside the helpers so cleanup removes it.
- `cleanup()` deletes tracked rows in dependency order and then the auth users. Tracked organisation ids are authoritative: a live run never discovers organisations, which global teardown does only when recovering a kept marker. It is automatic; do not delete these rows in the test body.

```ts
import { expect, test } from "../support/run";

test("an owner reaches the empty queue", async ({ page, request, run }) => {
  const owner = await run.createUser("owner", "Ada Lovelace");
  const slug = `e2e-${run.id}-owner`;

  await run.seedOrganization({
    name: `E2E ${run.id}`,
    slug,
    members: [{ userId: owner.id, role: "owner" }],
  });
  await run.signIn(request, page.context(), owner);

  await page.goto(`/o/${slug}/tickets`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Queue" }),
  ).toBeVisible();
});
```

## Integration harness

Integration tests use `createIntegrationRun(prefix?)` from `tests/support/integration-run.ts` instead of hand-rolled ids and cleanup lists. A run gives every test random material that cleanup can find again:

- `run.id` is a short random id; `run.emailPrefix` is `e2e+<id>`, `run.uuid()` is a fresh `randomUUID()`, and `run.slug(name)` returns a unique sanitized `e2e-<id>-…` slug.
- `run.track(table, id)`, `run.trackOrganization(id)`, `run.trackProfile(id)` / `run.trackUser(id)`, `run.trackAuthUser(id)`, `run.trackAttachmentPath(path?)` and `run.trackAvatarPath(path)` register everything the test creates; `run.ownedIds()` snapshots the `RunOwnedIds` shape (organizations, user/profile ids, tracked ids per table), while `trackedAuthUserIds`, `trackedAttachmentPaths` and `trackedAvatarPaths` expose the rest.
- `run.createConfirmedUser(key)` / `run.createUnconfirmedUser(key)` wrap the auth-users helpers and `run.createAuthenticatedUser({ key, … })` wraps the signed-in helper with this run's email prefix; all register the auth user for cleanup. Insert a `profiles` row with the same id where the test needs one.

Each Vitest invocation gets its own marker directory under `.test-runs/integration/<invocation-id>/` (`TCKTR_INTEGRATION_RUN_DIR`, resolved by `vitest.config.mts` so workers inherit it; published by integration global setup / the run helper). The directory holds an `owner.pid` file so global setup can tell a live concurrent invocation from a crashed one. Creating a run immediately writes `<invocation-dir>/<run-id>.json` (run id, organizations, user/profile ids, tracked ids, auth user ids, attachment and avatar paths; marker shape unchanged) and appends one synchronous journal line to `<invocation-dir>/<run-id>.journal` on every tracking change (O(1) instead of re-serializing the marker). Call `await run.cleanup()` in `afterAll` (optionally passing a connected `db`/`admin` client to reuse): it deletes attachment objects, owned rows and auth users, and removes the marker and journal only when all of that succeeds; failures throw and keep them.

The integration project's Vitest global setup (`tests/support/integration-global-setup.ts`) sweeps stale/dead-run directories (owner PID not alive) plus any legacy flat root markers, and skips directories owned by live processes. Global teardown sweeps only this invocation's directory and removes it after a successful sweep. The sweep merges journal lines over the marker snapshot, attempts every run, and fails the run if any remain dirty.

Migration expectation: migrated integration tests create one run per file/scope, build ids/slugs/emails from it, track every row, user and object they create (directly or via the `create*User` helpers), and end with `run.cleanup()` instead of open-coded delete loops.

## Determinism

- **Clock.** `tests/support/env.ts` loads `.env.test` (without overriding a deliberate shell export) and sets `TZ=UTC` before any test module is imported. Playwright also pins `timezoneId: "UTC"`. Do not build expectations around the machine's local time.
- **Env precedence.** Playwright treats `.env.test` as authoritative: `playwright.config.ts` overrides inherited shell exports, so a shell value or `.env.local` cannot point a run at the hosted project. Vitest `loadTestEnv()` (`tests/support/env.ts`) loads `.env.test` without overriding, so a deliberate shell export wins; the local-stack guard (`assertLocalDatabase()` / integration setup) is what blocks a non-local target.
- **Fonts.** Web fonts settle after first paint. Call `settle(page)` before layout assertions, or read boxes through `box(locator)`, which waits for `document.fonts.ready` and two animation frames. Never compare a raw `boundingBox()` taken before that.
- **No sleeps.** Never use `waitForTimeout`. Use web-first assertions (`expect(locator).toBeVisible()`) or `page.waitForURL` so the condition is what is awaited.
- **Workers, no retries.** Playwright runs `fullyParallel: false` and `retries: 0`; workers scale by environment: `PW_WORKERS` when set, otherwise 1 under CI and 4 locally. A failure is reproducible by rerunning it; a retry that hides it is not allowed.
- **Ports and build output.** E2E owns port `3100` (`NEXT_PUBLIC_APP_URL` in `.env.test`); Playwright always starts its own production server (`next build && next start`) there and refuses to reuse an existing server, so a developer's `3000` dev server is irrelevant. The build uses `NEXT_DIST_DIR=.next-prod`, isolated from the default `.next/` that dev uses; its Next cache is `.next-prod/cache`. The two forced-RTL specs (`i18n-rtl.spec.ts`, `mobile-i18n-rtl.spec.ts`) run in the `chromium-rtl`/`mobile-rtl` projects against a second `next dev` server on port `3101` with `NEXT_DIST_DIR=.next-rtl` (gitignored, Prettier-ignored and ESLint-ignored), because `pseudo-rtl` is rejected in production; every other project stays on the production server. Targeted production-only invocations start only the port `3100` server and never bind `3101`; a full run starts both. Both servers restore `next-env.d.ts` and `tsconfig.json` in global teardown after Next rewrites their type paths; a crashed run is recovered from git on the next Playwright start, and `verify` fails if either tracked file still contains `.next-rtl` or `.next-prod` paths. Ports stay fixed, so only one active E2E invocation per checkout is supported at a time; a second run fails cleanly on the occupied port without touching the first run's invocation-scoped artifacts. The manual smoke config (`playwright.prod.config.ts`) starts only the production server and narrows the same `.next-prod` build and port `3100` server to `tests/e2e/smoke`, so it also cannot run alongside a full invocation.
- **Local only.** The integration setup requires `DATABASE_URL` and `DIRECT_DATABASE_URL`, checks `NEXT_PUBLIC_SUPABASE_URL` when it is set, and fails closed unless they point at the local stack (including pg `?host=`/`?hostaddr=` overrides). No test may touch the hosted project.

## Flake policy

A flake is a bug in the product or the harness, not noise to retry away. Reproduce it, find the cause, and fix it before the slice closes. Quarantine is allowed only with a linked issue that names the owner and the exit condition; until then the test stays in the suite. Skipping or deleting an assertion to get green is a [constraint violation](../docs/CONSTRAINTS.md). `allowOnly` is off in both Vitest projects, so a stray `it.only` cannot silently narrow the run.

## Seam to test map

Definitions live in [SEAMS](../docs/SEAMS.md); this table only says where each altitude is exercised today.

| Seam              | Tests today                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| domain            | `lib/permissions/tests/roles.test.ts`, `lib/auth/tests/display-name.test.ts`, `lib/auth/tests/proxy-helpers.test.ts`                                                                                                                                                                                                                                            |
| schema            | `features/organizations/tests/schemas.test.ts`, `features/tickets/tests/schemas.test.ts`                                                                                                                                                                                                                                                                        |
| feature operation | `features/organizations/tests/mutations.integration.test.ts`, `features/organizations/tests/queries.integration.test.ts`, `features/tickets/tests/list-tickets.integration.test.ts`, `lib/auth/tests/ensure-profile.integration.test.ts`, `lib/tenant/tests/resolve-organization.integration.test.ts`, `lib/db/tests/with-user-transaction.integration.test.ts` |
| RLS policy        | `features/tickets/tests/queries.integration.test.ts` (the `RLS policy` block), `lib/db/tests/rls-write.integration.test.ts`, `lib/db/tests/audit-append-only.integration.test.ts`                                                                                                                                                                               |
| HTTP surface      | `features/auth/tests/test-session-route.test.ts`, `features/organizations/tests/actions.test.ts`                                                                                                                                                                                                                                                                |
| journey           | `tests/e2e/auth.spec.ts`, `tests/e2e/journey.spec.ts`, `tests/e2e/not-found.spec.ts`, `tests/e2e/organisations.spec.ts`, `tests/e2e/queue.spec.ts`                                                                                                                                                                                                              |

## How to run

The integration and e2e projects need the local stack and a generated `.env.test`:

```sh
pnpm db:start
pnpm db:reset
pnpm db:env
```

| Command                  | Runs                                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:unit`         | Vitest unit project only. No database.                                                                                                    |
| `pnpm test:integration`  | Vitest integration project against local Postgres; one file at a time.                                                                    |
| `pnpm test:e2e`          | Playwright: setup, desktop/mobile specs against a production build on port 3100, plus forced-RTL specs against a dev server on port 3101. |
| `pnpm test:e2e:prod`     | Public smoke against the same production build and port 3100 server.                                                                      |
| `pnpm test:e2e:showcase` | Standalone showcase suite via `playwright.showcase.config.ts` on port 3102.                                                               |
| `pnpm test`              | Both Vitest projects.                                                                                                                     |
| `pnpm test:coverage`     | Both Vitest projects with V8 coverage; informational, no thresholds.                                                                      |
| `pnpm test:clean`        | Tears down `.test-runs/e2e/*` directories older than 24 hours and their fixtures.                                                         |
| `pnpm verify`            | `check-generated-files.mts`, `format:check`, `typecheck`, `lint` and both Vitest projects.                                                |
| `pnpm verify:unit`       | `verify` without the database: `check-generated-files.mts`, `format:check`, `typecheck`, `lint` and `test:unit`.                          |
| `pnpm verify:full`       | `verify`, then e2e.                                                                                                                       |

Coverage writes `text`, `html` and `lcov` reports to `coverage/` (git-ignored). HTML opens at `coverage/index.html`; the text summary is printed to the terminal. It includes `features/**`, `lib/**`, `app/**`, `components/**`, `i18n/**` and `proxy.ts`, excludes test files, `**/tests/**` and `drizzle/migrations/**`, and never fails on a percentage.

The public smoke runs the app's production build on port 3100:

```sh
pnpm test:e2e:prod
```

It runs the public-only specs in `tests/e2e/smoke/` through the same `.next-prod` server as the main suite. Those specs sign nobody in, so they supplement, and do not replace, the full e2e suite.
