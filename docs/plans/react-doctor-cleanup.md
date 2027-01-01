# React Doctor cleanup — action plan

**Status:** implemented and verified locally through Phase 5 on 2027-01-01; branch `chore/react-doctor-cleanup` from local `main` `b3b0442d`; not pushed or deployed.
**Date:** 2027-01-01
**Baseline:** local `main` at `b3b0442d` (the `security/showcase-demo-isolation` branch merged locally; `origin/main` remains at `e80cd008` and nothing was pushed or deployed).
**Scope:** make React Doctor’s signal trustworthy, fix the one real source error and a small set of low-risk performance/correctness findings, remove one branch-introduced duplicate, and record narrow evidence-based suppressions for verified false positives. True-positive maintainability warnings stay visible and deferred.

## 1. Locked decisions

1. **Separate cleanup branch:** create `chore/react-doctor-cleanup` from local `main` at `b3b0442d`. Do not add commits to the already-merged `security/showcase-demo-isolation` branch.
2. **Pinned tooling:** add `react-doctor` `0.9.23` as an exact devDependency, add a `doctor` script, and add `doctor.config.ts`. Do not rely on unpinned `pnpm dlx react-doctor@latest` for the repository workflow.
3. **Cleanup scope:** apply the configured, low-risk cleanup described below. Leave true-positive style refactors (complexity, giant component, `only-export-components`, invitations loading duplication) visible and deferred. Do not emit or push production changes, migrations, or deployments.

## 2. Evidence and triage summary

React Doctor `0.9.23` was run with `pnpm dlx react-doctor@latest --verbose` at `b3b0442d`:

- Raw result: **39/100**, **161 findings** (47 errors / 114 warnings).
- **55 findings / 44 errors** are out-of-scope generated artifacts in ignored `.next-prod/`, `.next-rtl/` and `.test-runs/` directories. All are false positives: env variable names in server chunks/maps and Supabase JSDoc text (`service_role`) in source maps, plus dependency/compiled-code warnings.
- **106 findings / 3 errors / 103 warnings** are in tracked source.
- Independent review verdicts for source findings: **45 true-positive groups**, **27 false-positive groups**, **1 needs-human-review group**.
- Only **one source error is a real defect**: `no-impure-state-updater` in `features/conversations/components/use-thread-pagination.ts:260` (with three derived side-effect warnings).
- The other source errors are false positives: `server-auth-actions` on the public locale preference action and `effect-needs-cleanup` where cleanup is present at lines 493–498 of `use-notifications.ts`.
- No true-positive security or accessibility defects were found in source. Audit table roles are a documented contract and test-pinned; do not remove them.
- Full source inventory and per-group rationale: independent triage report from the review subagent (working copy only; conclusions are captured in this plan).

## 3. Architecture and workflow

### 3.1 Branch and commit structure

Start from local `main` at `b3b0442d`:

- Branch: `chore/react-doctor-cleanup`
- Proposed commit sequence (small, reviewable):
  1. `chore(tooling): configure React Doctor scan scope and pin version`
  2. `fix(conversations): keep thread pagination state updater pure`
  3. `refactor(ui): apply low-risk React Doctor performance fixes`
  4. `refactor(demo): share the organisation not-found surface`
  5. `chore(doctor): record verified false-positive suppressions`
  6. `docs: record React Doctor cleanup verification` (only if a durable status update is useful)

Do not squash until review unless requested. Do not push or deploy from this plan.

### 3.2 Tooling configuration

- Add exact devDependency `"react-doctor": "0.9.23"` in `package.json`; update `pnpm-lock.yaml` with `pnpm install`.
- Add script `"doctor": "react-doctor --verbose"` (keep the config file authoritative for ignores and suppressions).
- Add `doctor.config.ts` using `defineConfig` from `react-doctor` with `ignore.files` excluding generated output already ignored by `.gitignore`/ESLint/Prettier:
  - `.next/**`
  - `.next-prod/**`
  - `.next-rtl/**`
  - `.test-runs/**`
  - `playwright-report/**`
  - `test-results/**`
  - `test-reports/**`
  - `coverage/**`
  - `dist/**`
- Add narrow `ignore.overrides` for the verified false-positive groups listed in §3.3, each with a short comment or adjacent rationale. Do not suppress true-positive maintainability warnings.
- Document `pnpm run doctor` as an advisory command in `AGENTS.md` only. Do not add it to `pnpm verify` or CI gates in this change; that is a later quality-gate decision.

### 3.3 Verified false-positive and accepted-pattern suppressions

These suppressions belong in `doctor.config.ts` only after reading the cited code again during implementation. Matching is per-file and per-rule; no global rule disabling.

| File(s)                                                                                                                                                                              | Rule(s)                                                                                                                | Rationale                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/i18n/actions.ts`                                                                                                                                                                | `react-doctor/server-auth-actions`                                                                                     | Public locale preference action: allowlisted locale, flag check, HttpOnly cookie, no redirect.                                                             |
| `features/notifications/components/use-notifications.ts`                                                                                                                             | `react-doctor/effect-needs-cleanup`, `react-doctor/no-flush-sync`                                                      | Cleanup exists at lines 493–498; `flushSync` is deliberate for repeated live-region announcements.                                                         |
| `features/audit/components/audit-log-table.tsx`, `audit-row.tsx`                                                                                                                     | `react-doctor/no-redundant-roles`, `react-doctor/no-interactive-element-to-noninteractive-role`                        | Explicit ARIA table/row roles are a documented UI/FLOWS contract and pinned by tests.                                                                      |
| `app/auth/callback/route.ts`                                                                                                                                                         | `react-doctor/url-prefilled-privileged-action`, `react-doctor/clickjacking-redirect-risk`                              | `next` goes through `resolveNextPath`; invite return is schema-validated; frame headers are set.                                                           |
| `app/design-system/_components/screens.tsx`                                                                                                                                          | `react-doctor/anchor-has-content`, `react-doctor/anchor-target-exists`                                                 | Base UI `Button render={<a/>}` supplies children; target ids are generated from `SECTIONS`.                                                                |
| `app/design-system/_components/section-nav.tsx`                                                                                                                                      | `react-doctor/no-prevent-default`                                                                                      | Intentional hash-anchor interception; modified/middle clicks and href fallback remain.                                                                     |
| `components/shared/row-menu.tsx`                                                                                                                                                     | `react-doctor/click-events-have-key-events`, `react-doctor/no-static-element-interactions`                             | Wrapper only delegates close-on-click; children are real keyboard-accessible controls.                                                                     |
| `features/attachments/maintenance.ts`, `features/attachments/mutations.ts`, `features/demo/server/auth-users.ts`, `features/demo/server/purge.ts`, `features/demo/server/service.ts` | `react-doctor/async-await-in-loop`                                                                                     | Bounded deadline/meter/ordered background work or 3-persona fail-fast sequence; parallelizing breaks semantics. `auth-users.ts` is accepted as sequential. |
| `features/dashboard/queries.ts`                                                                                                                                                      | `react-doctor/async-parallel`, `react-doctor/server-sequential-independent-await`                                      | One transaction connection; revision/count ordering is intentional and cannot overlap.                                                                     |
| `features/conversations/actions.ts`                                                                                                                                                  | `react-doctor/async-defer-await`                                                                                       | Await runs after validation/early returns and is required for every later branch.                                                                          |
| `features/conversations/components/reply-composer-live.tsx`                                                                                                                          | `react-doctor/no-adjust-state-on-prop-change`                                                                          | One-shot action-sent cleanup and mount-time draft restore, not derived prop state.                                                                         |
| `features/conversations/components/use-ticket-status-action.ts`                                                                                                                      | `react-doctor/no-adjust-state-on-prop-change`, `react-doctor/no-derived-state`, `react-doctor/no-derived-state-effect` | Intentional announcement/focus and live-region transition handling; server values stay authoritative.                                                      |
| `features/conversations/components/use-ticket-select-live.ts`                                                                                                                        | `react-doctor/no-derived-state`, `react-doctor/no-derived-state-effect`                                                | Guarded optimistic radio state needed for pending/conflict/Escape behavior.                                                                                |
| `features/tickets/components/request-composer-live.tsx`                                                                                                                              | `react-doctor/no-adjust-state-on-prop-change`                                                                          | One-shot cleanup of uploads/draft/focus after send.                                                                                                        |
| `lib/i18n/bidi.tsx`                                                                                                                                                                  | `react-doctor/no-array-index-as-key`                                                                                   | Stateless regex split of immutable text; no reorder/stateful children.                                                                                     |
| `app/layout.tsx`                                                                                                                                                                     | `react-doctor/nextjs-no-use-search-params-without-suspense`                                                            | Root layout is `force-dynamic`; build/hydration tests cover behavior.                                                                                      |
| `tests/unit/sheet-direction.test.tsx`                                                                                                                                                | `react-doctor/shadcn-dialog-content-requires-title`                                                                    | Test fixture only; all product Sheet call sites include `SheetTitle`.                                                                                      |

**Leave visible (not suppressed):** `only-export-components` (27 files, 46 warnings), `no-high-complexity-react-function` (7), `no-giant-component` (1), and `duplicate-jsx-subtree` for `invitations-loading.tsx` (1). These are true positives deferred to a separate cleanup.

## 4. Phased action plan

### Phase 0 — Configure baseline (no product behavior change)

**Files:** `package.json`, `pnpm-lock.yaml`, `doctor.config.ts`, `AGENTS.md`

Tasks:

1. Create branch `chore/react-doctor-cleanup` from local `main` `b3b0442d`.
2. Pin `react-doctor@0.9.23`; add the `doctor` script.
3. Add `doctor.config.ts` with `ignore.files` (and initially empty upload/override list).
4. Record the advisory command in `AGENTS.md`.
5. Run `pnpm run doctor` and confirm no generated artifact findings remain; source findings should match the 106-finding baseline minus nothing yet.

**Exit criteria:** `pnpm install` reproducible; `pnpm run doctor` scans only tracked/source files; no `.next-prod`/`.next-rtl`/`.test-runs` diagnostics.

### Phase 1 — Fix the real source error (TDD)

**Files:** `features/conversations/components/use-thread-pagination.ts`, `features/conversations/tests/thread-pagination-state.test.ts` (plus a focused hook/regression test if the existing harness cannot exercise the ref lifecycle).

Tasks:

1. Add a failing regression test for the updater/ref behavior:
   - older page results containing only duplicate rows is a no-op;
   - a refreshed page landing while an older load is in flight preserves the loaded stream and scroll anchor;
   - the state updater does not mutate `scrollAnchor`/`prependPending` refs.
2. Make the `setMessages` updater pure by removing all ref writes from inside it. Keep the pure `prependOlderMessages` result; set the prepend flag outside the updater before the state update, and let the existing layout effect consume/reset it when messages commit. Let the existing `pending`/cleanup effects clear refs for no-op and error paths.
3. Preserve error-path cleanup and all existing pagination behavior.

**Tests:** targeted unit + integration + Playwright pagination coverage; see §5.

**Exit criteria:** React Doctor reports none of the four findings at `use-thread-pagination.ts:260–268`; existing pagination tests stay green.

### Phase 2 — Low-risk performance/correctness fixes

**Files and changes:**

| File                                                         | Change                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `components/shared/org-chrome.tsx`                           | Memoize `{ hide, restore }` context value with `useMemo`                 |
| `features/demo/components/demo-session.tsx`                  | Memoize `{ remainingSeconds, expired }` context value with `useMemo`     |
| `app/organisations/page.tsx`                                 | `Promise.all` independent unread-count + translation awaits after guards |
| `features/tickets/components/request-composer.tsx`           | Hoist stable `EMPTY_ATTACHMENT_FILES` constant for the default prop      |
| `features/conversations/components/use-thread-pagination.ts` | Initialize the previous-ids ref lazily instead of joining every render   |

Keep these behavior-preserving; do not move unrelated helpers or restructure components.

**Tests:** targeted unit/component tests plus `pnpm typecheck` and `pnpm lint`.

### Phase 3 — Remove duplicate not-found surface

**Files:**

- `app/o/[orgSlug]/not-found.tsx`
- `app/demo/o/[orgSlug]/not-found.tsx`
- new shared surface component (suggested `components/shared/org-not-found.tsx`)
- `tests/unit/p21-not-found.test.tsx`

Tasks:

1. Extract the identical P-21 not-found surface and metadata helper into a shared component.
2. Keep both route files as thin wrappers that preserve export shape and metadata.
3. Preserve the demo recovery shell/DemoBar behavior, non-`<main>` P-21 structure, skip link, and copy.
4. Extend tests to render both route entry points and assert identical behavior.

**Exit criteria:** `duplicate-jsx-subtree` at the demo not-found file disappears; both real and demo not-found routes pass tests.

### Phase 4 — Add verified suppressions and verify final signal

**Files:** `doctor.config.ts`

Tasks:

1. Add the narrow `ignore.overrides` from §3.3 after re-reading each cited site during implementation.
2. Do not suppress true-positive style warnings.
3. Run `pnpm run doctor` on a clean source scan (ignored build artifacts must not appear).
4. Record final diagnostics count and confirm **0 source errors**. Remaining warnings should be the intentionally deferred true positives plus any newly discovered finding reviewed before merge.

### Phase 5 — Verification, review, and closeout

Run local loopback verification only; no production, migration, or deployment commands:

1. `pnpm format` / `pnpm format:check`
2. `pnpm typecheck`
3. `pnpm lint`
4. Targeted unit tests for touched areas:
   - `pnpm exec vitest run --project unit features/conversations/tests/thread-pagination-state.test.ts tests/unit/showcase-demo-session.test.tsx tests/unit/showcase-layout.test.tsx tests/unit/p21-not-found.test.tsx tests/unit/composer-send-variant.test.tsx tests/unit/organisations-page.test.tsx`
   - Add or update a focused pagination updater regression test.
5. Integration/function suite: `pnpm verify` (local DB required; no migration changes).
6. `pnpm build`
7. Targeted Playwright: `pnpm exec playwright test tests/e2e/thread-pagination.spec.ts` (and any not-found/org picker specs touched); before merge run full `pnpm test:e2e` and `pnpm test:e2e:showcase`.
8. `pnpm run doctor` — 0 source errors, no generated artifact diagnostics.
9. Update this plan’s status with actual results only after runs complete. Do not claim unrun gates.

## 5. Acceptance criteria

- Cleanup is implemented on `chore/react-doctor-cleanup` from local `main` `b3b0442d`; no push/deploy.
- `react-doctor` is pinned to `0.9.23` with `doctor.config.ts` excluding generated artifact directories.
- The `use-thread-pagination` impure-updater error and its three derived warnings are gone; regression coverage exists.
- All five low-risk performance/correctness items are applied without behavior changes.
- The duplicate demo/real P-21 not-found surface is shared and tested.
- Narrow suppressions exist only for reviewed false positives/contract-mandated patterns; true-positive style warnings remain visible and deferred.
- `pnpm run doctor` reports **0 source errors** and no artifact env/secret findings.
- `pnpm verify`, `pnpm build`, and full Playwright suites pass locally before merge.

## 6. Deferred backlog / out of scope

Keep these visible as advisory warnings and handle in separate changes:

- Refactor the 7 high-complexity React functions and the `reply-composer-live` giant component.
- Incrementally extract non-component exports behind `only-export-components` (including shadcn variant exports); do not do a 27-file churn in this cleanup.
- Evaluate extracting a shared admin-list loading skeleton for `invitations-loading.tsx` / members loading.
- Add React Doctor to `pnpm verify`/CI only after the warning backlog and gate policy are explicitly decided.
- No changes to auth contracts, audit ARIA roles, callback validation, security tests, migrations, environment variables, or production configuration.

## 7. Risks and guardrails

- **Pagination fix subtlety:** ref timing drives scroll preservation; test duplicate-only, refresh-in-flight, error, and unmount/no-op paths before accepting.
- **Suppression creep:** keep every override file/rule-specific and documented; never turn a rule off globally to chase a score.
- **Shared not-found behavior:** preserve the single `<main>` landmark ownership, P-21 metadata, skip link, and demo recovery shell.
- **Scope discipline:** do not mix complexity refactors or security changes into this branch. Local green gates do not substitute for the separate production cutover prerequisites in `docs/DEPLOYMENT.md`.

## 8. Verification results (2027-01-01)

**Commits on `chore/react-doctor-cleanup` from `b3b0442d`:**

- `8e204a18` `chore(tooling): configure React Doctor scan scope and pin version`
- `e0a791c8` `fix(conversations): keep thread pagination state updater pure`
- `c3f1780d` `refactor(ui): apply low-risk React Doctor performance fixes`
- `c0fadbce` `refactor(demo): share the organisation not-found surface`
- `a964bc6b` `chore(doctor): record verified false-positive suppressions`

**Gates run locally (no push/deploy; no schema migrations):**

- Local DB repair: `pnpm db:env` resynced the gitignored `.env.test` and local `tcktr_login` password after the local stack was recreated; no schema or data reset.
- `pnpm format:check` — passed.
- `pnpm verify` — passed: 301 test files / 3310 tests, including targeted unit tests (8 files / 60 tests) and integration coverage.
- `pnpm build` — passed; generated tracked files restored clean.
- Targeted Playwright (`tests/e2e/thread-pagination.spec.ts`, `tests/e2e/not-found.spec.ts`, `tests/e2e/organisations.spec.ts`) — 33 passed.
- `pnpm test:e2e` — 320 passed (2.8m).
- `pnpm test:e2e:showcase` — 40 passed (2.1m).
- `pnpm run doctor` (final run, 858 files scanned) — **score 89, 0 errors, 45 warnings** (all maintainability: 7 high-complexity functions, 36 `only-export-components`, 1 giant component, 1 `duplicate-jsx-subtree` in `invitations-loading.tsx`), with no generated-artifact diagnostics. The two newly surfaced `no-derived-state-effect` warnings were reviewed as the same accepted per-file patterns and added to the existing narrow overrides for `use-ticket-status-action.ts` and `use-ticket-select-live.ts`. Diagnostic counts varied slightly between scans (e.g. `only-export-components` 36–42); no source errors remained.
- Local caveat: React Doctor 0.9.23's security scan ignores `ignore.files` and caps its "other" bucket at 2500 files, so while generated directories exist two `app/auth/callback/route.ts` security warnings can be omitted from a workspace scan; a clean-tree scan at the baseline returned the expected 106 tracked-source findings. No generated `.next-prod`/`.next-rtl`/`.test-runs` diagnostics appeared.
- Pre-existing unrelated working-tree changes (`opencode.json`, `skills-lock.json`, `docs/reports/*`) were left untouched.
