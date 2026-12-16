# Test performance baseline and ledger

Measured numbers for the test-speed work. Every entry is a real run on the
developer machine (12 logical cores, 15.7 GB RAM), not an estimate. CI runners
(4 vCPU) are slower; CI numbers are recorded here only when a CI run exists.

Raw junit reports are committed next to this file:
`docs/test-perf/baseline-unit-junit.xml`,
`docs/test-perf/baseline-integration-junit.xml`,
`docs/test-perf/baseline-e2e-junit.xml`.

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

## E2E soak results

Three consecutive full `CI=1 pnpm test:e2e` runs with `fullyParallel: false`,
`retries: 0` and workers 2: 159/159 passed in 214.59 s, 211.41 s and
212.54 s. Zero failures and zero auth rate-limit errors. The auth service
confirmed the raised local limit (`GOTRUE_RATE_LIMIT_OTP=300`, mapped from
`sign_in_sign_ups`).

## Realtime replication-slot check after `db:reset`

Before reset, `pg_replication_slots` had two active slots
(`supabase_realtime_messages_replication_slot_` and
`supabase_realtime_replication_slot_`). After `pnpm db:reset` it had zero
slots; `realtime.integration.test.ts` still passed (6 tests, 16.48 s) and
recreated both slots during the run. There was no stale-slot blocker.

## Unresolved

1. E2E wall time comes from a single run; run-to-run variance is unmeasured.
2. The bell's cost is below noise at page-load level; any remaining cost (Realtime
   join, re-render after `SUBSCRIBED`, contention at higher worker counts) is
   unmeasured.
3. No CI timing exists yet; CI figures (including 4-vCPU runner timings) will be
   added when a workflow run is available.
4. The Realtime integration file dominates the integration suite (~16 s of
   ~39 s test time); planned work is in the audit plan, not yet applied.
5. One extra local-default (workers 4) e2e run flaked once on `ECONNRESET`
   from `next dev` during `POST /api/test/session`; the worker count was not
   lowered. The three required `CI=1` soak runs at workers 2 passed cleanly.
