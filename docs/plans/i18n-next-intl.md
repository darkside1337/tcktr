# Tcktr i18n (next-intl, English + Arabic) — implementation plan v2.2

**Status:** APPROVED by the owner on 2026-12-19 (all recommendations D0–D16). Phase A, Phase 0, Phase 1 and Phase 2 are complete and merged to `main`; **M0 (Foundations), M1 (RTL-ready) and M2 (Stable errors) are met**. Phase 3 is greenlit and in progress (vertical slices, starting at slice 1). The §7 glossary was approved as written with native review/sign-off on 2026-12-21, so the **D10 gate for slice 1 is cleared**.
**Supersedes:** the phased plan, decision list and risk list of the first plan.
**Evidence:** the first plan is kept as `docs/plans/i18n-next-intl-findings.md` (inventories, file references, library facts). This document refers to it as "Findings §N" and does not repeat it.

**Progress (2026-12-20; on `main` at `0bfcab0`):**

- **Phase A — complete and merged** (`e722503`): ADR-0025, the findings split, and ROADMAP §7 / SPEC §3 / ARCHITECTURE / DESIGN / FOLLOW-UPS updates.
- **Phase 0 — complete and merged** (`52fe046`, fixes `62a015b`, `2a90557`, `bec34d7`, `058e24a`): `next-intl@4.17.4` pinned and `createNextIntlPlugin` wired in `next.config.ts`; `i18n/*` config/request/server-config/formats/fonts/global types; `I18N_ARABIC_ENABLED` in `.env.example` (`0`) and generated `.env.test` (`1`); `messages/en.json` skeleton; `lib/i18n/*` helpers, action-translator seam with Vitest alias, formatting layer with English-parity tests and `tests/support/i18n.ts`; root layout `lang`/`dir` + `NextIntlClientProvider` with no visible change; Node ICU spike and Chromium locale/Intl smoke green; parity scaffold (`Common` exempt until slice 1); both next-config tests updated. i18n unit tests: 6 files / 41 tests green. **M0 (Foundations) is met.**
- **Phase 1 — complete and merged** (`feat/i18n-phase-1`, commit `3c19136`, merge `2cb58bb`), **M1 met.** Delivered the `pseudo-rtl` locale and test-only pseudo-expansion catalog, Base UI `DirectionProvider` plus `dir` on `<html>`, physical→logical utility conversion with a scan/ratchet test (`tests/support/physical-utilities.ts`, `tests/unit/rtl-utilities.test.ts`) and the documented centering-pair exception, logical sheet sides and close button, icon mirroring, direction-aware composer tab arrows, the `/design-system` English/LTR island with an Arabic typography specimen, the Arabic font loader and `:lang(ar)` typography tokens, and the two rewritten physical-class assertions. Forced-RTL Playwright specs (`tests/e2e/i18n-rtl.spec.ts`, `tests/e2e/mobile-i18n-rtl.spec.ts`) are green; shared helpers live in `tests/support/rtl.ts`. Gate evidence from the Phase 1 run (not rerun for this docs update): `verify` green (175 files / 2,115 tests), `db:generate` clean, `build` green, `verify:full` green (263 Playwright tests), forced-RTL specs 11/11; fresh-context review had no blocking findings and all three minor findings were fixed. The run used an existing valid local `.env.test` because `db:env` failed on a pre-existing local Supabase role-admin mismatch.
- **Phase 2 — complete and merged** (`feat/i18n-phase-2`, commits `985df97`, `7f0feb1`, `0bfcab0`, fast-forward merge `0bfcab0`), **M2 met.** Delivered typed `{code, params}` errors in mutations and domain validation across account, members, organizations, attachments, conversations, tickets and invitations; removed `error.message` control flow; actions use `getActionTranslator()` and exhaustive per-feature `Record<Code, MessageKey>` maps; English `Errors`/`Validation` namespaces in `messages/en.json` (rendered text byte-identical, ICU plurals) with all seven namespaces classified as parity exemptions until their slices; stable schema validation codes and field mapping without message text; client Validation slices for the organizations settings and invitations create forms; contract tests and audit-path regressions (reply replay including lost-response retry, attachment bind/remove conflicts, account-deletion recovery states, invitation acceptance outcomes). Gate evidence from the final run: `verify` green (193 files / 2,308 tests), `verify:full` green (263 Playwright tests), `db:generate` clean, `build` green; fresh-context review had no blocking findings and the four-subagent simplification audit was implemented in `0bfcab0`. `7f0feb1` also fixes the 8 pre-existing forced-RTL e2e failures caused by the Phase 1/ADR-0027 merge by running those specs against a separate dev server without changing assertions or production behavior ([ADR-0029](adr/0029-forced-rtl-dev-server.md)). The run used the existing valid local `.env.test` because `db:env` still fails on the pre-existing local Supabase role-admin mismatch.
- **Known at Phase 0 close (historical; still true unless a slice changes it):** `messages/ar.json` does not exist yet (`i18n/request.ts` uses an explicit English fallback for `ar`/`pseudo-rtl` outside production); the parity test is scaffold-only; `pnpm run i18n:release-check` is not yet a script (Phase 4 release gate); the owner's glossary review (§7) was required before slice 1 and was signed off on 2026-12-21; Vercel preview/production flag values are deployment configuration not asserted by repo evidence.

## 0. At a glance

**Goal:** Tcktr ships a complete, reviewed Arabic (RTL) experience next to English, with no change to URLs, auth flows or English output.
**Non-goals:** locale-prefixed URLs, profile-stored locale, translating `/design-system`, email, Arabic-Indic digits (see §9).

**Owner actions (you, not the agent)**

1. Deploy the audit batch using `docs/audits/2026-12-18-resolution.md` and let it settle. Phase 0 does not start before this.
2. Merge the Phase A docs branch (ADR plus doc updates).
3. ~~Review the glossary (§7). It blocks the first Arabic keys (slice 1), not Phase 0, 1 or 2.~~ **Done 2026-12-21:** approved as written with native review/sign-off; D10's slice-1 gate is cleared.

**Milestones**

|     | Milestone                  | Done when                                                                                                                           |
| --- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Foundations                | Phase A and Phase 0 merged; spike passed                                                                                            |
| M1  | RTL-ready                  | Phase 1 merged; forced-RTL specs green                                                                                              |
| M2  | Stable errors              | Phase 2 merged; audit-path regression tests green                                                                                   |
| M3  | Customer journey in Arabic | Slices 1–6 merged and the English-leak scan passes on customer-journey screens. First demo-able checkpoint on a preview environment |
| M4  | Staff and admin in Arabic  | Slices 7–11 merged; `PARITY_EXEMPT` empty                                                                                           |
| M5  | Release                    | Phase 4 done; flag on in production                                                                                                 |

Do not enable Arabic in production before M4. A mixed-language staff UI is a worse portfolio signal than no Arabic. M3 is for previews and demos only.

**If time gets tight, cut in this order** (none of these creates a half-translated product): the pseudo-expansion catalog, the ESLint literal-string rule (replace with a grep-based unit test), per-slice mobile Arabic specs (keep one consolidated mobile spec), the D14 per-route slicing, extra README polish. Do not cut: the parity test, the spike, Phase 2, the bidi helper, or the native-speaker review.

## 1. Decisions (approved)

| #   | Decision                            | Approved answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Notes                                                                                                         |
| --- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| D0  | Scope gate (ROADMAP §7 defers i18n) | Approve. Half-page ADR plus ROADMAP §7, SPEC §3, ARCHITECTURE and DESIGN updates, in their own docs commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Phase A                                                                                                       |
| D1  | Routing                             | No locale prefix, no next-intl middleware, `proxy.ts` untouched                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |                                                                                                               |
| D2  | Persistence                         | Cookie only. Profile column parked (§9)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                               |
| D3  | Locale identifiers                  | App locales `en`/`ar`. Intl tags `en-GB` and `ar-u-ca-gregory-nu-latn`. Cookie `tcktr_locale`. Mandatory Phase 0 spike. `useAppLocale()` helper so app code never compares against the Intl tag                                                                                                                                                                                                                                                                                                                                                                                                                                                | `pseudo-rtl` maps to an RTL direction test locale outside production                                          |
| D4  | Digits                              | Latin 0–9                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Western digits are also the usual Maghreb convention                                                          |
| D5  | Arabic font                         | IBM Plex Sans Arabic, 400/500/600/700, `arabic` subset, `preload: false`. Sen for Latin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Phase 1 Arabic typography specimen in `/design-system`; final pair/line-height check in slice 1               |
| D6  | `/design-system`                    | English/LTR island, excluded from catalog and lint                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Nested `DirectionProvider direction="ltr"`, `dir="ltr" lang="en"`, `:lang()`-scoped CSS                       |
| D7  | Stored sentinels                    | No data changes. Render by flag or event type. Never translate the `'User'` fallback by string comparison                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Only `is_deleted` and `membership.account_deleted` get the localized "Deleted User"                           |
| D8  | Error contract                      | Domain/mutation code throws typed `{code, params}`. Actions never call `getTranslations` directly: they use one injectable seam, `getActionTranslator()` in `lib/i18n/server.ts`, and map code → copy through the per-feature typed map. Vitest aliases the seam to `createTranslator` over `en.json`, so existing action tests keep asserting English unchanged and need no Next request context. Action state shape unchanged (`notice: string`). A locale switch performs a full document reload of the current URL (query string preserved), so no client state outlives its locale. Client-side Zod forms use a client `Validation` slice | Non-draft form edits (e.g. org settings) are lost on switch; drafts/pending sends restore from sessionStorage |
| D9  | Catalog and checks                  | One `messages/{en,ar}.json`, namespaces per feature. Types from `typeof en`. Parity/ICU/argument Vitest test via `createTranslator`; auto-discover every top-level namespace in `messages/en.json` and require it in `PARITY_NAMESPACES` or explicit `PARITY_EXEMPT` (whole-namespace only, removed by the slice DoD). `pnpm run i18n:release-check` fails on non-empty exemptions or `ar` values equal to `en` outside a brand/URL allowlist. Literal-string ESLint rule (§5). Fix both next-config tests                                                                                                                                     |                                                                                                               |
| D10 | Glossary                            | Approved with the §7 amendments, pending your native review                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Gate for slice 1                                                                                              |
| D11 | Switcher                            | `/login` and Account only, shipped in Phase 4. Option labels carry their own `lang`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |                                                                                                               |
| D12 | Pre-translation RTL testing         | Non-production `pseudo-rtl` locale: English text, `dir="rtl"`, never accepted in production                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |                                                                                                               |
| D13 | Release flag                        | Server env `I18N_ARABIC_ENABLED` read only in `i18n/server-config.ts` (`import "server-only"`); `i18n/config.ts` stays flag-free. Off: any `ar` resolution falls back to `en`; the server hides the switcher. `.env.example` 0, generated `.env.test` 1, CI 1 for Arabic jobs and unset elsewhere, Vercel preview 1, production 0 until M5. `pseudo-rtl` accepted whenever `NODE_ENV !== "production"` regardless of flag                                                                                                                                                                                                                      | Tests cover flag off/on, pseudo-rtl, and absent switcher                                                      |
| D14 | Message shipping                    | Root provider gets the active-locale catalog filtered to a client-namespace allowlist. Slice per route only past a budget (suggested start: about 30 KB gzipped)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |                                                                                                               |
| D15 | Slice order                         | Customer-first (§4, Phase 3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                                                               |
| D16 | Sequencing                          | Start after the audit batch is deployed and stable. Short-lived slice branches, each merged within a day or two                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |                                                                                                               |

## 2. Architecture

**Files**

- `i18n/config.ts`: app locales, cookie name/TTL/attributes, `Accept-Language` parser, direction, `APP_TO_INTL_LOCALE`; flag-free and client-safe.
- `i18n/server-config.ts`: `import "server-only"`; reads `I18N_ARABIC_ENABLED` (plain server env, never `NEXT_PUBLIC_`) and exposes the flag/server decision for switcher rendering.
- `i18n/request.ts`: `getRequestConfig`. Order: cookie → `Accept-Language` → `en`. Validates against allowed locales (plus `pseudo-rtl` outside production), applies the flag (`ar` → `en` when off). Loads `messages/{appLocale}.json`. Returns the mapped Intl locale, `formats`, `getMessageFallback`/`onError` policy. **No global `timeZone`.**
- `i18n/global.d.ts`: `AppConfig` with `Locale` (the mapped union), `Messages: typeof enMessages`, `Formats`.
- `i18n/fonts.ts`: Sen and the Arabic loader.
- `lib/i18n/`: shared helpers only: `useAppLocale()`/`getAppLocale()` (reverse map), `getActionTranslator()` server seam (`lib/i18n/server.ts`), bidi helpers, error→copy resolver, formatting layer, test translator. No per-feature i18n service.
- `messages/en.json`, `messages/ar.json`, and a test-only pseudo catalog generated from `en`.

**Rendering**

- Root layout is async: derives app locale and `dir`, sets `<html lang dir>` (keep the current English `lang` value), wraps Base UI `DirectionProvider` and `NextIntlClientProvider`.
- Server Components use `getTranslations`. Client islands use `useTranslations` through the root provider (D14). Prefer passing a translated prop from a server parent when it is cheap.
- Authenticated routes are already `force-dynamic`, so reading the cookie adds no regression. `/design-system` becomes dynamic (accepted).

**Flag and locale resolution**

- Flag off: a cookie or `Accept-Language` resolving to `ar` yields `en`. Flag on: `ar` is honored.
- `pseudo-rtl` is accepted whenever `NODE_ENV !== "production"`, regardless of the flag; rejected in production.
- Flag env precedence: `.env.example` 0, generated `.env.test` 1, CI 1 for jobs that run Arabic specs and unset elsewhere, Vercel preview 1, production 0 until M5. The server hides the switcher when the flag is off.
- Invalid cookie values and malformed headers fail closed to `en`.

**Formatting rules**

- Everything that formats (ICU placeholders, `Intl.*`, `format.list`, `format.relativeTime`) uses the resolved Intl tag. English output stays byte-identical (`5 Dec 2026`, no Oxford comma).
- Table, ticket-head and dashboard-freshness dates stay **UTC** through named UTC formats. The saved-reply timestamp stays **browser-local**. This is why there is no global `timeZone`.
- Relative time keeps today's thresholds (`<60s` "just now", minutes, hours, days, `>=30 days` absolute). Use ICU plurals or `format.relativeTime`; inject `now` in tests.

**Errors and validation (D8)**

- Mutations and domain validation throw `{code, params}`, never a sentence. Delete every `error.message === "displayName" | "confirmation" | "email"` comparison (Findings §2 lists the sites).
- One typed map per feature, `Record<Code, messageKey>`, makes exhaustiveness a compile error.
- Actions never call `getTranslations` directly: they use one injectable seam, `getActionTranslator()` in `lib/i18n/server.ts`, and map code → copy through the typed map. Vitest aliases the seam to `createTranslator` over `en.json`, so existing action tests keep asserting English unchanged and need no Next request context.
- Action state shape stays `{ ..., notice: string }`. A locale switch performs a full document reload of the current URL (query preserved), clearing stale client state; sessionStorage drafts and pending sends restore. Non-draft form edits (for example unsaved organisation settings) are lost on switch and that behavior is documented.
- Error and validation messages live in **per-feature namespaces** (`Tickets.Errors.*`, `Account.Validation.*`), so each slice owns, extracts and translates its own. Client-side Zod forms use a client `Validation` slice.
- Internal diagnostics (`lib/observability/errors.ts`, logs, DB connection errors) stay English.

**Bidi policy (one shared helper)**

- `TCK-123`, emails, URLs, invitation links, filenames, slugs: LTR isolated (`<bdi dir="ltr">`, `dir="ltr"` on inputs).
- User-generated text (subjects, bodies, display names, org names): `dir="auto"` on the leaf element plus `unicode-bidi: isolate`.
- Placeholders inside translated sentences: `t.rich` with `<bdi>` or Unicode isolate characters. Test mixed tokens inside full sentences.
- Wordmark: SVG, LTR, never mirrored.

**Typography**

- Arabic through nearest `:lang(ar)` scoping, never `html[lang="ar"] *`, so English islands opt out.
- Looser Arabic line-heights through CSS custom properties (starting values: body ≈1.75–1.8, heading ≈36px, display ≈50–52px, lead ≈34px, caption ≈22px; confirm visually). Fixed-height rows (queue 56, nav 36, admin 64) must not clip.

## 3. Standard gates

Every phase and slice merges to `main` only when these pass: `pnpm run format:check`, `pnpm run verify`, `pnpm run db:generate` clean, `pnpm run build`, and `pnpm run verify:full` (full English e2e plus the Arabic specs). `db:gate` is unaffected (no migrations in any phase; the profile preference is parked). No weakened or removed assertions (MI1 in `tests/README.md`). Everything deploys with `I18N_ARABIC_ENABLED` off until M5.

## 4. Phases

### Phase A — Preconditions (about 0.25 day)

- Owner deploys the audit batch (§0).
- Docs-only branch: move the first plan to `docs/plans/i18n-next-intl-findings.md` (pure rename plus the one-sentence stray "Arabic-Indic? No" fix in §4; verify with `git diff -M --stat`), add this plan as `docs/plans/i18n-next-intl.md`, write the ADR, update ROADMAP §7, SPEC §3, ARCHITECTURE and DESIGN (Arabic typography note; normative English tokens untouched), add the parked items and the manual checklist to `docs/FOLLOW-UPS.md`. The agent lists doc contradictions instead of resolving them silently.
- Preserve the findings' §3 test-harness conventions and closing "Post-commit test-harness changes and amendments (baseline `fd1c158`)" verbatim. Then re-baseline: record the current main commit, re-run the string, physical-token and test-count scans, and append a dated "Baseline refresh" note. Counts in the plan are estimates until refreshed.
- **Ready for Phase 0 when:** audit deployed and stable, docs branch merged, no long-lived branches open on shared UI files.

### Phase 0 — Infrastructure, spike and formatting layer (1.5–2 days)

**Deliver:** pinned `next-intl` (verify the version at install), `createNextIntlPlugin` in `next.config.ts`, the `i18n/*` files (including server-only `i18n/server-config.ts` flag split), flag env plumbing (`.env.example` 0, generated `.env.test` 1, CI/preview/prod settings as D13), a `messages/en.json` skeleton, `useAppLocale`, `tests/support/i18n.ts` (reuses `createTranslator`), `lib/i18n/server.ts` seam wiring, a shared formatting layer (UTC and local dates, relative time, lists, sizes, plural-ready counts) with English-parity tests, and root layout wiring with no visible change.

**Spike exit criteria** (resolved end to end, in Node **and** Chromium):

- cookie → locale → `dir` → provider.
- Arabic plural categories for 0, 1, 2, 3, 11, 100, through ICU `#` and unnamed placeholders.
- Latin digits and Gregorian dates under `ar-u-ca-gregory-nu-latn`.
- `Intl.ListFormat` and `Intl.RelativeTimeFormat` honor the tag.
- English date and list output byte-identical.
- `useLocale()` returning the Intl tag never reaches app logic.

If the spike fails, fall back to plain `ar` with an explicit, documented digit policy before any other work, and update D3/D4.

**Parity test setup:** the parity test auto-discovers every top-level namespace in `messages/en.json`. Each namespace must be listed in `PARITY_NAMESPACES` (fully checked) or in `PARITY_EXEMPT` (`{namespace: "until slice N"}`); a namespace in neither fails. Exemptions are whole-namespace only. Each slice removes its exemptions in its definition of done, and M4 requires `PARITY_EXEMPT` to be empty. `pnpm run i18n:release-check` fails if `PARITY_EXEMPT` is non-empty or any `ar` value equals its `en` value outside a brand/URL allowlist; it is a Phase 4 release gate.

**Config tests:** wrapping `next.config.ts` must keep `tests/unit/next-config.test.ts` (body limit, headers) and `tests/unit/next-config-dist-dir.test.ts` (`NEXT_DIST_DIR`) green. Export the unwrapped base config or update both tests while preserving every assertion.
**Also:** check whether Vitest needs `next-intl` inlined. Optionally add `i18n/**` to `coverage.include`.
**Tests:** locale resolution (valid/invalid cookie, `Accept-Language` `ar*`/mixed/malformed), flag off + `ar` cookie → `en`, flag off + `ar` Accept-Language → `en`, flag on → `ar`, `pseudo-rtl` accepted with flag off outside production and rejected in production, server-config/env split, mapping, helper, config tests, and a Playwright smoke showing existing pages unchanged.
**Rollback:** revert. No data impact.

### Phase 1 — RTL groundwork, font and pseudo-RTL (3–4 days)

**Deliver:**

- `pseudo-rtl` locale and a test-only pseudo-expansion catalog.
- Base UI `DirectionProvider` plus `dir` on `<html>`.
- Physical → logical utility conversion across the scan (Findings §4: about 106–116 tokens in about 40–42 files), with a scan/ratchet test and documented centering exceptions (`left-1/2 -translate-x-1/2`).
- Sheet logical sides and a logical close button. The nav drawer opens from inline-start, the notification sheet from inline-end.
- Icon mirroring (list in Findings §4). Wordmark stays LTR.
- Direction-aware tab arrow keys in `reply-composer.tsx`.
- `/design-system` English/LTR island.
- Arabic font loader and `:lang(ar)` typography tokens.
- Add an Arabic typography specimen to `/design-system`: a `lang="ar" dir="rtl"` sub-island with hard-coded sample text (not in the catalog) covering each type role, mixed Latin tokens (`TCK-123`, email, Latin words), digits, and fixed-height row samples (queue 56, nav 36, admin 64). Phase 1 exit does not claim final typography; pairing and line-heights are re-confirmed in slice 1 with real keys.
- The two existing physical-class assertions (`attachment-states.test.ts:699`, `assignee-states.test.ts:246`) rewritten as direction-safe equivalents.

**Tests:** forced-RTL Playwright specs in `chromium-rtl` and `mobile-rtl` against the separate dev server ([ADR-0029](adr/0029-forced-rtl-dev-server.md)), both importing from `tests/support/run.ts`, over login, organisations, queue, ticket detail and composer, members/invitations/audit tables, notification sheet, mobile drawer and the design-system island. Assert `dir`, no horizontal overflow at 390 and 1440, mirrored icons, English unchanged, axe and keyboard smoke. A geometry test on the Arabic typography specimen asserts no clipping or overflow at 390 and 1440.
**Rollback:** revert. No data impact.

### Phase 2 — Error contract (2.5–4 days, English unchanged)

**Deliver:** typed `{code, params}` errors in mutations and domain validation (account, members, organizations, attachments, conversations, tickets, invitations). Remove all `error.message` control flow. Actions never call `getTranslations` directly: they use `getActionTranslator()` in `lib/i18n/server.ts` and map code → copy through the per-feature typed map, with the English per-feature `Errors`/`Validation` namespaces added to `en.json` (rendered text identical to today). Vitest aliases the seam to `createTranslator` over `en.json`, so existing action tests keep asserting English unchanged and need no Next request context. Action state shape stays unchanged (`notice: string`). Schema messages become stable keys with a resolver. Their Arabic arrives with each feature's slice.

**Tests:** code-level contract tests per feature, field-mapping tests that use no message text, seam-alias tests for the English action path, and explicit regression tests for the paths the audit hardened: reply idempotency replay (including a lost-response retry), attachment bind/remove conflict, account-deletion recovery states, invitation acceptance outcomes. The full English e2e suite stays unchanged.
**Why separate:** a behavior refactor on hot paths. It should be reviewable and revertable on its own.

### Phase 3 — Vertical slices (about 11–15 days)

Order (D15, customer-first). Each slice is its own PR, or PRs if review size demands.

| #   | Slice                                                                                                       | Notes                                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | auth, `/login`, `/invite/[token]`, auth shell, root metadata, `error.tsx`, `not-found.tsx`, `p21-title.tsx` | **Glossary sign-off required first.** P-21 titles are high-risk for bidi                                                                          |
| 2   | organisations (picker, create dialog, settings)                                                             |                                                                                                                                                   |
| 3   | attachments (complete)                                                                                      | ICU plurals, size formatting; needed by customer create/composer                                                                                  |
| 4   | customer requests: list, create, detail, composer, customer header                                          |                                                                                                                                                   |
| 5   | notifications                                                                                               | Structured DTO (`type` plus `ticketNumber`, not an English `title`), key-based live announcements, keep the scheduler's clear-then-write behavior |
| 6   | account (profile, appearance, delete, owner-block `format.list`)                                            | **M3** after this slice                                                                                                                           |
| 7   | staff tickets queue; conversations (staff thread; assignee, status, priority controls)                      |                                                                                                                                                   |
| 8   | dashboard                                                                                                   | Counts, UTC `HH:MM` freshness, announcements                                                                                                      |
| 9   | members, then invitations                                                                                   |                                                                                                                                                   |
| 10  | audit                                                                                                       | Structured actor/target fields, `Audit.Events.*` switch keys with a fallback for unknown historical types, customer-visible allowlist preserved   |
| 11  | shared `components/ui` and chrome sweep, remaining vocabularies (`ROLE_LABELS`, status maps)                | **M4** after this slice; lint ratchet must reach zero                                                                                             |

**Shared-string rule:** strings in shared primitives and chrome (Spinner, Dialog/Sheet Close, pagination, breadcrumb, headers) are extracted by the first slice that consumes them, and their namespace joins the parity set at that point. Slice 11 is a sweep that must find nothing left (lint ratchet at zero). **M3 definition:** slices 1–6 are merged and the `expectNoEnglishLeak` Playwright helper passes on customer-journey screens. `expectNoEnglishLeak` collects visible text plus `aria-label`, `title`, `alt` and `placeholder`, and fails on Latin words outside an allowlist (`Tcktr`, `Google`, `TCK-\d+`, emails, URLs, `bdi`/`dir=auto` user content); the allowlist is heuristic and reviewed in each PR.

**Slice 1 progress (2026-12-21).** D10's glossary gate is cleared (see §7). Implemented on `feat/i18n-phase-3`: `messages/ar.json` created and loaded by `i18n/request.ts` for `ar` (pseudo-RTL still expands English; production flag-off still resolves to `en`); `Common` moved into `PARITY_NAMESPACES` with new `Auth` and `InviteAcceptance` namespaces; the parity test now auto-discovers namespaces and checks key sets, non-empty values, ICU validity, argument names and kinds, select branches, Arabic plural categories, English literal rendering, and Arabic literal/brand-token survival after rendering; `lib/i18n/bidi.tsx`, `tests/support/english-leak.ts`, `tests/e2e/i18n-arabic.spec.ts`, the Arabic-aware `createTestTranslator`, and the D14 root-provider allowlist (`lib/i18n/client-messages.ts`) exist. The notification bell's accessible name comes from a `Notifications` namespace (in the parity set and the client allowlist) instead of an English allowance, and the invite page bidi-isolates interpolated emails and organisation names when its copy runs RTL, so English output stays byte-identical. **Literal-string guard:** evaluated `eslint-plugin-i18next@6.1.5` in the flat config with slice-1-only globs, `mode: "jsx-only"` and `jsx-attributes.include` for `title`, `aria-label`, `placeholder`, `alt` and `label`. A stdin probe caught JSX text and all five attributes (`label` on a custom component; the plugin deliberately skips `label` on a native `<div>` as a non-user-facing DOM attribute). It fits flat config, so the grep-test/baseline fallback was not used. **Evidenced in this worktree (2026-12-21/22):** `.env.test` is present; the targeted Arabic e2e ran green at 390/1440 with axe and no horizontal overflow (`PW_WORKERS=2 pnpm exec playwright test tests/e2e/i18n-arabic.spec.ts`), the English notifications spec stayed green, and the full `PW_WORKERS=2 pnpm run verify:full` passed (268 Playwright tests, 0 failed). Existing Arabic/pseudo-RTL i18n specs now resolve expected copy through the message helper rather than the old English fallback; assertions were preserved. **Final re-review fixes (same day):** `app/error.tsx` localizes its copy while keeping Next 16.5.1's `{ error, retry }` boundary contract and the original test unchanged (the optional `reset` API is not the primary contract here); the parity guard now walks plural/select/selectordinal branch content recursively, renders plural samples 0/1/2/3/11/100 in both locales, and has synthetic guards for mangled and emptied branches; and the notification bell/panel/item static chrome (sheet and popover title, close label, unread meta, mark-all, alerts label, loading, error and retry, empty state, footer, unread sr-only) is localized through `Notifications`, with those components added to the literal-string lint scope and the invite-page Arabic spec opening the panel with no panel-specific English allowance. Slice-5 work (structured notification DTO/title, live announcements, scheduler, relative-time migration) stays out of scope. The manual typography re-confirmation is still pending; the §7/§8 typography tokens needed no change from the catalog review. **The owner's per-slice Arabic-diff review has not happened**, so its DoD box stays unticked.

**Slice 2 progress (2026-12-22).** Implemented on `feat/i18n-phase-3` on top of slice 1 (`92e4cc0`). `Organizations` left `PARITY_EXEMPT` and joined `PARITY_NAMESPACES`; `messages/ar.json` now carries the whole `Organizations` namespace (its Phase 2 `Errors`/`Validation` copy plus the new picker, create-dialog and settings keys, with Arabic plural categories for the two count messages) and the new `Common` chrome keys. Converted: `app/organisations/page.tsx` and its sign-out action, `app/o/[orgSlug]/settings/page.tsx`, `features/organizations/components/{org-picker-row,create-organization-dialog,organization-settings-form}.tsx`, and the shared chrome those screens are the first to render (`AppHeader`, `SidebarNav`, `HeaderActions`, `CustomerHeader`, `CustomerRequestsLink`, the sheet close label, the organisation layout skip links, and the role vocabulary through `ROLE_LABEL_KEYS`; `ROLE_LABELS` stays for later slices). Organisation names and user names are auto-isolated, slugs and emails are LTR-isolated (the address dialog isolates both addresses through `t.rich`), the account-menu label isolates its interpolated initials/name and email on the RTL path, and only the Arabic copy is isolated so English stays byte-identical. D14: `Organizations` joined the root client allowlist. Lint: the slice-2 page/feature/chrome directories and `components/ui/sheet.tsx` joined the existing `i18next/no-literal-string` override. Parity now treats next-intl rich tags as markup (their text is still checked) and renders them through `t.rich`. Arabic e2e adds picker/create-dialog, settings and settings-refusal tests at 390/1440 with the leak scan, overflow and axe checks; the forced-RTL specs resolve the now-translated picker title, navigation labels and wordmark locator through the pseudo helper without weakening their assertions. Evidence in this worktree: `pnpm run verify` green (198 files / 2,359 tests), `db:generate` clean, `build` green, Arabic spec 8/8, English organisations+settings 22/22, forced-RTL/mobile-RTL/mobile-smoke 13/13, and the full `PW_WORKERS=2 pnpm run verify:full` green (271 Playwright tests). Review fixes (the sheet primitive in the lint scope, the isolated account-menu label, the wordmark locator restored through the home label, and the address dialog/refusal at 390) kept `pnpm run verify` green and the targeted Arabic/forced-RTL/mobile-RTL specs at 19/19. **The owner's per-slice Arabic-diff review has not happened**, so the slice DoD stays unticked.

**Definition of done per slice**

- [ ] English keys extracted; English rendered output byte-identical; existing tests green and unchanged.
- [ ] Shared-primitive strings first consumed by this slice are extracted now (§ shared-string rule).
- [ ] English-leak scan passes on the slice's screens (`expectNoEnglishLeak`, reviewed allowlist).
- [ ] Arabic keys for the slice (including its `Errors`/`Validation` namespaces), ICU plurals with the categories Arabic needs, argument names matching `en`, namespace added to `PARITY_NAMESPACES` and its `PARITY_EXEMPT` entry removed.
- [ ] Glossary terms and gender agreement checked (§7).
- [ ] Bidi isolation on ticket keys, emails, URLs, user text and placeholders.
- [ ] Arabic e2e added to `tests/e2e/i18n-arabic.spec.ts` (and the mobile spec where the slice has a mobile-specific surface), resolved through the message helper with no Arabic prose in tests, no overflow at 390 and 1440, `expectNoBlockingAxe`.
- [ ] Literal-string lint (or its grep-test fallback) enabled for the slice's directories.
- [ ] Duplicate "Deleted User" constants consolidated where the slice touches them (Findings "Related issues").
- [ ] You reviewed the slice's Arabic diff.
- [ ] Standard gates green; deployed with the flag off.

### Phase 4 — Switcher, release and portfolio polish (2.5–3.5 days)

- `setLocaleAction`: validate against allowed locales, set the cookie (`tcktr_locale`, `Path=/`, `SameSite=Lax`, `Secure` in production, `HttpOnly`, one year); the switcher then performs a full document reload of the current URL (query string preserved). No redirect from the action. Non-draft form edits (for example unsaved organisation settings) are lost on switch because of the full reload; sessionStorage drafts and pending sends restore.
- Switcher on `/login` (must preserve `reason` and `next`, no untrusted redirect) and in Account (Language section near Appearance). The server hides the switcher when `I18N_ARABIC_ENABLED` is off. Option labels `English` and `العربية` carry `lang`.
- Cookie survives the OAuth callback and invite return. A locale switch mid-draft keeps drafts and pending sends (their `sessionStorage` keys do not include locale; test it).
- Consolidated Arabic e2e: login switch before sign-in, an explicit reload test (with a visible action notice and an unsent draft: switch language, query string preserved, stale notice gone, all copy Arabic, draft/pending send restored), a real server-action error under `ar` with the flag on (for example invalid organisation slug or invitation email) asserting the notice equals the message helper's resolution of its key, organisations, queue with filters and pager, customer create, ticket detail, notifications and live announcement, members dialog, invitations and invite page, audit filtered empty, account language, P-21 titles, bidi (Arabic UI with `TCK-1`, an English subject inside the Arabic UI, an email/URL field).
- Release gate: `pnpm run i18n:release-check` passes (`PARITY_EXEMPT` empty, no `ar` value equal to `en` outside the brand/URL allowlist).
- Measure: catalog payload, `next build` output, LCP/CLS in both locales; apply the D14 budget.
- **Portfolio polish:** demo seed data with Arabic and mixed-direction tickets (Arabic subject, English body, `TCK-` keys, emails), README section and screenshots of the Arabic UI, link to the ADR and this plan.
- **Release:** deploy, enable the flag on a preview, run the manual checklist, enable in production.
  **Manual checklist (automation cannot cover):** VoiceOver and NVDA announcements in Arabic (repeated notification titles, stale-counts notice); iOS Safari RTL with the keyboard open (dialogs, copy field); Android Chrome RTL; a native-speaker pass over every screen.
  **Docs:** `docs/PROGRESS.md`; glossary promoted to a tracked doc.

**Effort total:** about 21–29 engineer-days plus your Arabic review time (Phase 2 is 2.5–4 days; total includes the agreed amendments). These are estimates, not commitments. The saving over the first plan is in review and rework, not raw effort.

## 5. Test strategy and tooling

**Tests**

- English is the deterministic default: no locale cookie means `en` in every existing spec. No mass selector rewrites.
- Domain/mutation tests assert codes and params; action tests run through the aliased `getActionTranslator()` seam and keep asserting English copy unchanged; view tests render English through the `en` helper.
- Arabic e2e is additive (including a real-seam server-action error under `ar` with the flag on, asserting the notice matches the message helper's resolution of its key). It resolves copy through `tests/support/i18n.ts`.
- Parity test: auto-discovers every top-level namespace in `messages/en.json`; each must be in `PARITY_NAMESPACES` (key sets equal, non-empty values, valid ICU, same argument names and kinds per key, plus a render test proving apostrophe/brace escaping leaves English unchanged) or explicitly in `PARITY_EXEMPT` (`{namespace: "until slice N"}`, whole-namespace only, removed by the slice DoD). A namespace in neither fails. `pnpm run i18n:release-check` fails if `PARITY_EXEMPT` is non-empty or any `ar` value equals `en` outside the brand/URL allowlist.
- Plural tests for 0, 1, 2, 3, 11, 100 in both locales for every plural message. Digit tests in Node and Chromium.
- Layout: pseudo-expansion locale and Arabic at 390 and 1440, using `tests/support/geometry.ts` and `tests/support/axe.ts`; M3/M4 English-leak scans use `expectNoEnglishLeak` with a PR-reviewed allowlist.
- Specs import `test`/`expect` from `tests/support/run.ts`. Desktop Arabic runs in `chromium`, mobile in `mobile-*.spec.ts` for `mobile-smoke`. Nothing goes into the `auth` project.
- Flag tests: flag off + `ar` cookie → `en`; flag off + `ar` Accept-Language → `en`; flag on → `ar`; `pseudo-rtl` accepted with flag off outside production and rejected in production; switcher absent when flag off.

**Tooling**

- ESLint: evaluate an existing literal-string rule (for example `eslint-plugin-i18next`'s `no-literal-string` or equivalent) in directory-scoped overrides, enabled per slice. Confirm flat-config compatibility and that it covers `title`, `aria-label`, `placeholder`, `alt` and `label` attributes. If it does not fit, use a grep-based unit test or the baseline ratchet from the first plan. `app/design-system/` is excluded.
- Assert that `messages/*.json` are imported only from server and i18n modules.
- Skip `@eloqnt/cli` initially. Type keys from `typeof en`; defer argument-typed declarations (`createMessagesDeclaration`, `next typegen`) until they earn their complexity.

**Performance**

- Server-first translations; no client-side catalog imports.
- Arabic font self-hosted via `next/font`, `preload: false`, `arabic` subset, applied under `:lang(ar)`. English pages must not download Arabic files.
- Cache `Intl` formatters by locale (the owner-block list formatter is built per render today).

## 6. Risks (ranked)

1. **Test and selector churn.** English byte-identical, English default in tests, assertions untouched (MI1), Arabic e2e additive.
2. **Regressions in audit-hardened paths** during the error-contract and slice work. Phase 2 is isolated with explicit regression tests; a locale-switch-mid-draft test, a real-seam Arabic server-action-error e2e, and the full `getActionTranslator()` seam alias in Vitest.
3. **RTL defects in dense UI and Base UI portals.** Forced RTL before translations, scan/ratchet, bidi helper, geometry and axe at 390 and 1440.
4. **Locale-mapping surprises** (`useLocale()` returns the Intl tag; `ar` digit behavior varies by runtime). Phase 0 spike, `useAppLocale`, Node and Chromium tests.
5. **Arabic quality** (plurals, gender agreement, escaping, terminology). Parity/ICU auto-discovery test, glossary, per-slice review, native-speaker pass.
6. **Bundle and typography cost.** D14 budget, `preload: false`, `:lang(ar)` scoping, measured in Phase 4.
7. **Half-shipped Arabic reaching users.** D13 flag, and no production enablement before M4.
8. **Merge conflicts** from touching about 40 files. D16, short-lived slice branches.
9. **Known flakes** (settings address dialog, mobile-invite P-14, invite route announcer) misattributed to i18n. Note them in reviews (`docs/FOLLOW-UPS.md`).
10. **English-leak heuristic** (`expectNoEnglishLeak`) flags Latin words against an allowlist; it can miss mixed-script strings or flag legitimate Latin content. Allowlist reviewed in each PR; if noisy in slice 1, relax to visible text and `aria-label` only before it becomes a gate.

## 7. Arabic content rules and glossary (approved and native-reviewed 2026-12-21)

**Rules:** Modern Standard Arabic. Calm, precise tone matching `docs/DESIGN.md` (no exclamation marks, cause plus next action). Arabic punctuation (`،` `؟`). Latin digits. `Tcktr`, `Google`, URLs, emails and ticket keys stay Latin/LTR. No concatenated fragments in code. AI-drafted batches are reviewed by you in the PR diff before merge.

**Gender agreement.** Status and priority adjectives must agree with the noun they modify. A _ticket_ (تذكرة) is feminine and a _request_ (طلب) is masculine, so keep separate key sets per vocabulary (the code already separates `QUEUE_STATUS` and `REQUEST_STATUS_LABELS`). Never share one adjective set across both. For statuses of people use the masculine generic or reword. Use ICU `select` only if a single message must serve more than one gender.

| English                           | Arabic                                                   | Note                                                                                                  |
| --------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Tcktr                             | Tcktr                                                    | Latin, LTR                                                                                            |
| ticket / request (customer)       | تذكرة (تذاكر) / طلب (طلبات)                              | Intentional product distinction                                                                       |
| queue                             | قائمة الانتظار                                           | **Native review**: alternative قائمة التذاكر                                                          |
| dashboard                         | لوحة المعلومات                                           |                                                                                                       |
| organisation                      | مؤسسة                                                    |                                                                                                       |
| member / owner / admin            | عضو (أعضاء) / المالك / المشرف                            |                                                                                                       |
| agent †                           | موظف الدعم                                               | The first plan used الموظف, which reads as a generic employee                                         |
| customer                          | العميل                                                   |                                                                                                       |
| assignee †                        | المُسنَد إليه                                              | The first plan used المُكلَّف, mixing two roots with "assigned to you = مُسنَدة إليك". One root now: س-ن-د |
| assigned to you / unassigned      | مُسنَدة إليك / غير مُسنَدة                                   | Ticket (feminine)                                                                                     |
| subject / description             | الموضوع / الوصف                                          |                                                                                                       |
| status                            | الحالة                                                   |                                                                                                       |
| ticket statuses †                 | مفتوحة / قيد المعالجة / بانتظار العميل / تم الحل / مغلقة | Feminine, for تذكرة                                                                                   |
| request statuses †                | مفتوح / قيد المعالجة / بانتظار ردك / تم الحل / مغلق      | Masculine, for طلب                                                                                    |
| priority / values                 | الأولوية: منخفضة / عادية / عالية / عاجلة                 | Feminine, ticket side                                                                                 |
| reply / internal note / message   | رد (ردود) / ملاحظة داخلية / رسالة                        | "Staff only" = للموظفين فقط                                                                           |
| attachment                        | مرفق (مرفقات)                                            | upload رفع, download تنزيل, remove إزالة                                                              |
| invitation                        | دعوة (دعوات)                                             | pending قيد الانتظار, expired منتهية الصلاحية, revoked ملغاة, accepted مقبولة                         |
| member statuses                   | نشط / موقوف / مُزال / محذوف                               | Masculine generic. Deleted user = مستخدم محذوف                                                        |
| audit log                         | سجل التدقيق                                              | event حدث, actor المنفّذ, action الإجراء, target الهدف, time الوقت                                     |
| notifications                     | الإشعارات                                                | unread غير مقروءة, mark all as read تعليم الكل كمقروء                                                 |
| profile / display name / account  | الملف الشخصي / الاسم المعروض / الحساب                    |                                                                                                       |
| appearance / theme                | المظهر / سمة الألوان                                     | dark داكن, light فاتح                                                                                 |
| sign in / sign out                | تسجيل الدخول / تسجيل الخروج                              | "Continue with Google" = المتابعة باستخدام Google                                                     |
| filters / clear / search / anyone | عوامل التصفية / مسح عوامل التصفية / بحث / أي شخص         |                                                                                                       |

† amended from the first plan. The glossary must be settled before slice 1 (it covers the customer-first terms first: ticket/request, statuses, reply, attachment, notifications, account).

## 8. Open items I'd watch (not blockers)

- The pinned `next-intl` version and the exact Plex Sans Arabic loader options must be verified at install time, not taken from this document.
- The D14 gzip budget and the line-height starting values are placeholders to calibrate in Phase 1 and Phase 4.
- Ticket-side adjectives in the glossary assume staff screens speak about "tickets"; if any customer-facing surface shows priority, it needs the masculine set.
- `expectNoEnglishLeak` is heuristic; its allowlist is reviewed in each PR, and if noisy in slice 1 it should be relaxed to visible text and `aria-label` only before becoming a blocking gate.

## 9. Parked (not in this delivery)

- **Profile-stored locale** (cross-device). Needs a migration and a _profiles-specific_ guarded `updated_at` trigger: the shared `private.set_updated_at()` also serves organizations, memberships and tickets, and `profiles.updated_at` drives "Last active" in members. Never bundle with UI work. Needs a `db:gate` snapshot, selftest, and integration tests (own-row policy, deleted profiles non-updatable, `updated_at` unchanged).
- Stopping writes of the English sentinels `'Deleted User'` / `'User'` (three migrations involved; Findings §2).
- Localizing `/design-system`; locale-prefixed routing; Arabic-Indic digits; outbound email (none exists today).
- Additional locales (for example French): with the per-namespace parity test and a config-driven locale list, a third locale should be a catalog-only task. Keep `"ar"` assumptions inside `i18n/config.ts`.

## 10. Findings index

Inventories and references live in the findings appendix: string inventory by area (§1), stored and generated strings (§2), test coupling counts and harness conventions (§3), physical-token clusters, icon mirroring list and component notes (§4), Arabic specifics (§5), routing alternatives and persistence (§6), email (§7), workflow (§8), performance (§9), and related issues noticed.

## Appendix — what changed from the first plan

| First plan                                                    | This plan                                                                                                               | Why                                                              |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Layered phases (extract, derived strings, then Arabic)        | Vertical slices                                                                                                         | Files touched once, reviewable diffs, earlier RTL feedback       |
| One large `ar.json` change in Phase 4, Arabic e2e in Phase 6  | Per-slice Arabic keys and e2e, parity blocking from Phase 0                                                             | Same                                                             |
| Error contract inside mechanical extraction                   | Own Phase 2                                                                                                             | Behavior refactor on audit-hardened code                         |
| Actions return keys, UI resolves                              | Actions localize server-side via `getActionTranslator()` seam; state shape unchanged; full reload on locale switch      | Less churn, testable seam, no stale client state                 |
| Per-route client message slicing                              | Root provider with allowlist, measure first                                                                             | Avoids runtime "missing message" risk and premature optimization |
| `ar`→English fallback for early RTL tests                     | Non-production `pseudo-rtl` locale                                                                                      | `ar` never means English                                         |
| Formatters in Phase 4, font after RTL                         | Formatting layer in Phase 0, font in Phase 1                                                                            | Every slice needs them; RTL checked with real glyphs             |
| No guard against half-shipped Arabic                          | `I18N_ARABIC_ENABLED` flag, milestones, no production enablement before M4                                              | Safe incremental deploys                                         |
| Heavy typing workflow (`typegen`, declarations)               | `typeof en` only                                                                                                        | Gain does not justify the build complexity                       |
| `'User'` fallback translated when empty or sentinel           | Never translated by string comparison                                                                                   | A real user can be named "User"                                  |
| Glossary with mixed roots and no gender rule                  | Amended glossary and gender rule                                                                                        | Grammatical correctness                                          |
| Started regardless of audit rollout                           | Starts after the audit batch is deployed                                                                                | Avoids conflicts and mixed regressions                           |
| Customer requests before attachments; shared primitives last  | Attachments at slice 3; shared-primitive strings extracted at first use; slice 11 sweep; M3 `expectNoEnglishLeak`       | M3/M4 customer/staff checkpoints are actually complete in Arabic |
| Parity opt-in namespace list only                             | Auto-discover every `en.json` namespace; require `PARITY_NAMESPACES` or explicit `PARITY_EXEMPT`; release check         | A forgotten namespace cannot silently bypass parity              |
| Typography pairing checked visually in Phase 1 without Arabic | Phase 1 Arabic typography specimen in `/design-system` with geometry test; re-confirm in slice 1                        | Pseudo-rtl English cannot exercise Arabic glyphs/line-heights    |
| Flag behavior implicit in test env                            | Server-only `i18n/server-config.ts`; env precedence `.env.example`/`.env.test`/CI/preview/prod; flag and switcher tests | No half-shipped UI and explicit on/off behavior                  |
| Phase 2 estimated 1.5–2.5 days                                | Phase 2 2.5–4 days; total ~21–29 days                                                                                   | Matches seven-feature error refactor and audit regression tests  |
| Plan rename loses review/test context                         | Pure rename + one-line fix, preserve findings §3 and post-commit amendments verbatim, append dated "Baseline refresh"   | Traceable history and refreshed estimates                        |
