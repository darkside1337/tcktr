# Showcase lobby Option A — local implementation plan

**Status:** execution complete locally (2026-12-26) and **merged to `main`** (`37c6064`, ancestor of `main` at `0c686ba`, followed by tour refinement `a2672b0`). Hosting, deployment and public enablement remain deferred and unclaimed; S-13 execution is owned by [s13-vercel-hobby.md](s13-vercel-hobby.md), with demo on the existing project/database approved by [ADR-0034](../adr/0034-demo-on-existing-project.md) and hosted demo verification passed and recorded in [PROGRESS](../PROGRESS.md).

**Branch (historical):** `feat/showcase-lobby-option-a`, created from local `main` at `eacc10c` (which includes the portfolio showcase implementation and `docs/plans/portfolio-showcase.md`). The branch-local instructions below are preserved as history.

**Design reference:** read-only Doop canvas `1Zrgvw7P9K`, page `BM4AUvVr-U`: Option A desktop frame `YuyJPnpxHc`, phone frame `55Mv-DqXxU`, components `LanguageSwitcher` (`ck81nvjf59`) and `AppEntryLink` (`cug4ikboxb`). Doop frames are not edited. The phone implementation deliberately differs from the phone mockup per the settled decision in §3: project links move to the footer; the header stays brand + language switcher + compact Sign in link.

**Basis:** owner-accepted Option A and the recommendations from the two-agent review. This doc owns the lobby enhancement's scope, interfaces and tests. [SPEC](../SPEC.md) owns the environment/technical contract, [FLOWS](../FLOWS.md) owns navigation/state flows, [UI-REFERENCE](../UI-REFERENCE.md) owns the frame-to-implementation index, and [PROGRESS](../PROGRESS.md) owns current status/evidence.

## 1. Outcome

The public Showcase lobby at `/` (including `/?demo=busy`, `/?demo=paused` and `/?demo=expired`) gains:

1. A quiet same-tab sign-in link to the normal Tcktr app sign-in, configured by a new server-only `DEMO_SIGN_IN_URL` with fail-closed build/startup validation.
2. The existing product `LocaleSwitcher` (English | العربية segmented radiogroup) under the existing `isLanguageSwitcherVisible()`/`I18N_ARABIC_ENABLED` gate, without a new flag, switcher control or cookie.
3. A responsive header/footer where desktop keeps project links in the header and phone moves them to the footer, with exactly one accessible copy of each navigation per breakpoint and no layout/state drift across busy, paused and expired states.

Normal-mode behavior when `DEMO_ENABLED` is not `1` remains unchanged.

## 2. Settled decisions

### 2.1 Normal-app entry link and `DEMO_SIGN_IN_URL`

- Server-only env `DEMO_SIGN_IN_URL`, with **no code default**.
- `DEMO_ENABLED=0` (anything other than exact `"1"`): ignore `DEMO_SIGN_IN_URL` entirely; existing normal-mode redirect/lobby absence stays unchanged.
- `DEMO_ENABLED=1` and `DEMO_SIGN_IN_URL` unset: render **no** Sign in link. Do not substitute `/login` or any fallback.
- Invalid configured value fails closed at build/startup (not silently hidden, not falling back to `/login`): `next.config.ts`, when `DEMO_ENABLED=1`, invokes the shared pure validator and throws on an invalid value. The force-dynamic lobby page reads the same runtime env through the same validator/helper, so build and runtime use the same `NEXT_PUBLIC_APP_URL` contract (that variable is inlined at build time).
- Hosted vs local is detected from `NEXT_PUBLIC_APP_URL` with fail-closed defaults:
  - Missing or unparsable `NEXT_PUBLIC_APP_URL` counts as hosted and cannot validate an origin, so any configured destination is invalid (fail closed).
  - Loopback app origin (`localhost`, `127.0.0.1`, `[::1]`): allow a validated same-origin relative path such as `/login`, or an absolute `http(s)` loopback URL (separate local normal app).
  - Non-loopback/hosted app origin: require an absolute `https:` URL on a **different** origin, with no embedded credentials; reject loopback destinations.
- Parsing uses `new URL`, not string-prefix checks. Reject backslashes, protocol-relative values (`//...`), embedded credentials, `javascript:` and hosted `http:`, and relative paths whose normalized resolved pathname starts with `//` (for example `/.//evil.com`).
- `.env.example` documents `DEMO_SIGN_IN_URL` commented/unset with the explanation; local `scripts/db/bootstrap-local.mts` writes `DEMO_SIGN_IN_URL=/login` into the gitignored `.env.test`; the local `.env.test` copy used for verification sets it to `/login`. The pre-existing `db:env` non-superuser failure in `bootstrap-local.mts` is unrelated and is not fixed here.
- Link opens in the same tab. Copy is added under the `Demo` i18n namespace in both `messages/en.json` and `messages/ar.json`:
  - Desktop visible: “Sign in to Tcktr”; phone visible: “Sign in” with accessible name “Sign in to Tcktr”.
  - Arabic: “تسجيل الدخول إلى Tcktr” (or short “تسجيل الدخول” on phone).
  - Arrow icon is `aria-hidden`, mirrored in RTL, and “Tcktr” is direction-isolated inside Arabic text using the existing `lib/i18n/bidi.tsx` helpers/patterns.

### 2.2 Language switcher

- Reuse the existing product `LocaleSwitcher` behavior exactly (English | العربية segmented radiogroup and existing `tcktr_locale` cookie/`setLocaleAction`). No new switcher component, control or flag.
- Visibility uses existing `isLanguageSwitcherVisible()` / `I18N_ARABIC_ENABLED` exactly like login/account. Local runs have it enabled; hosted demo leaves it off until the Arabic release gate passes.
- Flag off: switcher is absent and a saved Arabic locale cookie must not render the lobby in Arabic (messages/locale fall back to English).
- Flag on: changing language keeps the user on the lobby and preserves the current query string (for example `?demo=busy`); it creates or resets no demo assignment/session (no `/api/demo/start` or other demo POST, no demo cookie/session side effect).
- Existing approved lobby copy and the Demo catalog are not changed where unnecessary; only the new keys needed for this work are added.

### 2.3 Responsive header/footer layout (all lobby variants)

- Breakpoint: phone is `<=900px`; desktop is `>900px`.
- Desktop header: brand left; right side project links nav (Architecture, Tests, ADRs, Design system) + hairline divider + `LocaleSwitcher` (when visible) + quiet Sign in link. If both utility items (switcher and Sign in) are hidden, no divider renders. Hero, caption, outline, ledger and proof are unchanged.
- Phone (`<=900px`, verified at 390px and 320px): header is a single flex-wrap row with brand + `LocaleSwitcher` (when visible) + compact visible “Sign in”; when the switcher is hidden it is brand + Sign in. Project links are always moved to the footer. Header wrapping is only a narrow-screen fallback.
- Phone footer order: tagline → project links nav (same four links, 44px touch targets, wrapping allowed) → View source. Desktop footer stays tagline + View source. Sign in stays in the header only.
- Exactly one accessible copy of the project navigation per breakpoint: desktop copy in the header, phone copy in the footer; the inactive copy uses `display: none` so it is not in the accessibility tree. DOM order matches visual order at each breakpoint.
- Busy, paused and expired lobby states (`/?demo=busy|paused|expired`) share the same header/footer via `LobbyShell`/`LobbyUnavailable`.

## 3. Locked interfaces and file ownership

### 3.1 New pure validator module: `lib/demo/sign-in-link.ts`

```ts
export type DemoSignInLinkInput = {
  demoEnabled: string | undefined;
  signInUrl: string | undefined;
  appUrl: string | undefined;
};

export type DemoSignInLinkResolution =
  | { status: "hidden" }
  | { status: "link"; href: string }
  | { status: "invalid"; reason: string };

export function resolveDemoSignInLink(
  input: DemoSignInLinkInput,
): DemoSignInLinkResolution;

export function demoSignInLinkFromEnv(
  env?: Record<string, string | undefined>,
): DemoSignInLinkResolution;

// Returns null for hidden/unset; throws on invalid configuration (fail closed).
export function getDemoSignInHref(
  env?: Record<string, string | undefined>,
): string | null;
```

Semantics:

- `demoEnabled !== "1"` → `{ status: "hidden" }` without inspecting `signInUrl`.
- `demoEnabled === "1"` and `signInUrl` is `undefined` or empty string → `{ status: "hidden" }`; whitespace-only is invalid.
- Any configured invalid value → `{ status: "invalid", reason }`; `getDemoSignInHref` throws; `next.config.ts` throws with the reason when `DEMO_ENABLED=1`.
- Valid relative loopback path returns the trimmed relative href; valid absolute URL returns its normalized `href`.
- `lib/demo/sign-in-link.ts` is pure (no `server-only`, no DB/browser imports) so `next.config.ts` and server components/tests can share it.

### 3.2 Wiring contracts

- `next.config.ts` calls `demoSignInLinkFromEnv(process.env)` at config evaluation; if `status === "invalid"`, throw. No other config behavior changes.
- `app/page.tsx` (`HomePage`) resolves `const signInHref = getDemoSignInHref();` only in the demo-enabled branch (normal-mode branch stays first and unchanged) and passes `signInHref: string | null` to `Lobby` and `LobbyUnavailable`.
- `features/demo/components/lobby.tsx`:
  - `Lobby` and `LobbyUnavailable` accept `signInHref: string | null`.
  - `LobbyShell` owns the shared header/footer for active and unavailable states; it receives `signInHref` and determines switcher visibility via `isLanguageSwitcherVisible()` (server-side, matching login/account call sites) and the current locale/messages through the existing i18n path.
  - Internal header/footer/nav components stay in this file unless extraction clearly reduces duplication; no new switcher component.
- New `Demo.lobby` i18n keys (both `messages/en.json` and `messages/ar.json`):
  - `Demo.lobby.signIn`: “Sign in to Tcktr” / “تسجيل الدخول إلى Tcktr”
  - `Demo.lobby.signInShort`: “Sign in” / “تسجيل الدخول”
  - Reuse the existing language-switcher accessible label key used by login/account if one exists; add only what is missing. No existing copy keys are changed.
- i18n flag-off fallback and locale selection stay owned by `i18n/config.ts`/`i18n/request.ts`; add tests, only touch those files if a real defect is found.

### 3.3 Work packages (implementation delegated)

| Track                    | Owns (write)                                                                                                                                                                               | Depends on                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| P0 plan                  | `docs/plans/showcase-lobby-option-a.md`                                                                                                                                                    | — (first commit)                                                                             |
| P1 env/validator         | `lib/demo/sign-in-link.ts`, `next.config.ts`, `.env.example`, `scripts/db/bootstrap-local.mts` (env output only), `tests/unit/demo-sign-in-link.test.ts`, `tests/unit/next-config.test.ts` | P0                                                                                           |
| P2 lobby UI + unit tests | `app/page.tsx`, `features/demo/components/lobby.tsx`, `messages/en.json`, `messages/ar.json`, `tests/unit/showcase-lobby.test.tsx`, `tests/unit/locale-switcher.test.tsx` (only if needed) | P1                                                                                           |
| P3 showcase e2e          | `tests/showcase/lobby.spec.ts`, `tests/e2e/not-found.spec.ts` (only if affected)                                                                                                           | P1 (can run in parallel with P2 against locked contract)                                     |
| P4 docs                  | `docs/SPEC.md` §17 + affected behavior text, `docs/FLOWS.md`, `docs/UI-REFERENCE.md`, `docs/PROGRESS.md`                                                                                   | P2/P3 integrated (or parallel after contract lock; final wording reflects implemented tests) |
| Review                   | fresh-context reviewer, read-only, reports defects with `file:line`                                                                                                                        | P1–P4 integrated                                                                             |

Every other file is read-only for a track. No new dependencies. No Doop edits. Local `.env.test` is gitignored environment setup, never committed or edited into the repo.

## 4. Test plan

### 4.1 Unit tests

- `tests/unit/demo-sign-in-link.test.ts`:
  - `DEMO_ENABLED=0` ignores invalid/unset/arbitrary `DEMO_SIGN_IN_URL` and returns hidden.
  - `DEMO_ENABLED=1` unset returns hidden (no `/login` fallback).
  - Loopback app origins (`localhost`, `127.0.0.1`, `[::1]`) accept validated same-origin relative paths (`/login`, query-bearing paths) and absolute `http(s)` loopback destinations.
  - Hosted behavior: missing/unparsable `NEXT_PUBLIC_APP_URL` counts as hosted and fails closed; hosted requires absolute `https:` on a different origin without credentials; rejects loopback destinations, same-origin destinations, relative paths and `http:`.
  - Trap cases: backslashes, protocol-relative `//evil.com`, embedded credentials, `javascript:`, `data:`, `/.//evil.com` normalized pathname, whitespace-only, leading/trailing whitespace behavior, IPv4/IPv6 loopback destinations, case normalization via `URL`.
- `tests/unit/next-config.test.ts`: config evaluation throws when `DEMO_ENABLED=1` with invalid `DEMO_SIGN_IN_URL`, and does not throw when `DEMO_ENABLED=0` (even invalid) or when `DEMO_ENABLED=1` and valid/unset.
- `tests/unit/showcase-lobby.test.tsx`:
  - Normal-mode redirect assertions stay unchanged.
  - Sign in link hidden when `signInHref` is null; rendered same-tab (no `target`) with the settled EN/AR labels, accessible name (“Sign in to Tcktr” on phone), `aria-hidden` arrow and correct RTL mirroring/bidi isolation in Arabic.
  - Switcher renders via `LocaleSwitcher` when visibility flag is on, absent when off; saved Arabic locale cookie does not render Arabic lobby when the flag is off (English fallback).
  - Rendered markup has desktop project nav in the header, phone project nav in the footer, only one accessible at a time (`display: none` classes matching the 900px breakpoint), footer order tagline → project links → View source on phone, Sign in only in header, divider omitted when both switcher and Sign in are hidden.
  - `LobbyUnavailable` states (busy/paused/expired) use the same header/footer treatment.
  - Existing copy/structure/CTA assertions are adapted upward only where the approved layout intentionally changed; none are weakened.

### 4.2 Showcase e2e (`tests/showcase/lobby.spec.ts`)

- Unauthenticated local lobby shows Sign in (desktop full label, phone short visible label with full accessible name), opens `/login` in the same tab, and creates no demo assignment.
- Language switcher visible in local showcase (Arabic on) in header; switching EN → AR keeps the user on the lobby, preserves `?demo=busy`, and triggers no `/api/demo/start` or other demo mutation/POST and no demo assignment cookie.
- Phone EN and AR at 390px and 320px: header contains brand + switcher + Sign in; project links appear in the footer, not the header; 44px touch targets; one accessible navigation copy; no horizontal overflow/overlap beyond accepted narrow wrap.
- Desktop: project links in header; footer only tagline + View source; divider present with utility items, absent when unit-tested hidden.
- Busy/expired states retain the same header/footer placement.
- Existing showcase assertions that encode the prior layout are updated upward for the intentional Option A change; no skips or weakened assertions.

### 4.3 Integration

Only if demo behavior touched; run targeted `pnpm run test:integration features/demo` (or the repository's matching project filter) and report the result. No DB schema/RLS changes are planned.

## 5. Documentation updates

- This plan file is committed first and its status is updated at closeout.
- `docs/SPEC.md` §17 environment register: add `DEMO_SIGN_IN_URL` (server-only, no default, semantics, local `/login`, loopback vs hosted validation rules, fail-closed build/startup check via `next.config.ts`), and update `NEXT_PUBLIC_APP_URL` note for this contract. Update affected Showcase/i18n behavior text without hosted/public enablement claims.
- `docs/FLOWS.md`: Showcase lobby entry link, language switcher gate/preservation behavior, responsive header/footer navigation flow.
- `docs/UI-REFERENCE.md`: existing lobby frames SH-01/SH-02 and unavailable states SH-01s1–s3 / SH-02s1–s3 implementation notes for the Option A layout and the deliberate phone difference (project links in footer).
- `docs/PROGRESS.md`: record local implementation/verification status and evidence, linking this plan; clearly local-only.
- No changes to `docs/plans/portfolio-showcase.md` unless a cross-reference is strictly needed; no Doop frame edits.

## 6. Verification gates

Run on the combined branch with local Supabase and the gitignored local `.env.test` (copied locally from the showcase worktree, plus `DEMO_SIGN_IN_URL=/login`; dev keys only, never committed):

1. Targeted unit tests: `pnpm exec vitest run --project unit tests/unit/demo-sign-in-link.test.ts tests/unit/next-config.test.ts tests/unit/showcase-lobby.test.tsx tests/unit/locale-switcher.test.tsx`
2. `pnpm run verify:unit`
3. Targeted integration if applicable: `pnpm run test:integration features/demo`
4. `pnpm run i18n:release-check`
5. `pnpm run test:e2e:showcase`
6. `pnpm run build` (with local env; also verify `next build` fails when `DEMO_ENABLED=1` and `DEMO_SIGN_IN_URL` is invalid, and succeeds with `/login` locally)
7. `pnpm run format:check` (run `pnpm run format` on touched files as needed; Prettier canonical for Markdown/JSON/TS)
8. Independent fresh-context review of the combined diff (shared interfaces, env validation, a11y gating, layout) before closeout; fix findings and re-run affected gates.

Record exact commands and outcomes in the final report and `docs/PROGRESS.md`; report any unverified risks. No merge, push, publish or deploy.
