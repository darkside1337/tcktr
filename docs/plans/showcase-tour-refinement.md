# Showcase tour refinement — local implementation plan (historical plan)

> **Historical/current-contract note (2026-12-30):** this plan records the pre-hardening tour implementation. [ADR-0035](../adr/0035-showcase-isolation-and-security-hardening.md) and [SPEC §5.1](../SPEC.md#51-showcase-demo-identity-sessions-and-routes--baseline--adr-0035)/[§17.1](../SPEC.md#171-showcase-tour-guide-and-cookie-contract) now own demo identity, session/cookie separation, `/demo` routes, permanent demo upload denial and the Paul Novak owner persona; inline persona/route/toggle references below are reconciled to that contract.

**Status:** design finalized (two-agent debate + Claude review, 2026-12-26); implemented and verified locally and **merged to `main`** (`a2672b0`, ancestor of `main` at `0c686ba`). Local gates, review rounds and visual review are complete; owner copy/frame approval (`TR-01`–`TR-12` Draft) and manual 90-second timing remain open; hosting/deployment/public enablement remain unclaimed. See [PROGRESS](../PROGRESS.md) and the [S-13 plan](s13-vercel-hobby.md); demo on the existing project/database is owner-approved by [ADR-0034](../adr/0034-demo-on-existing-project.md) with hosted demo verification passed and recorded in [PROGRESS](../PROGRESS.md).

**Branch/base (historical):** `feat/showcase-tour-refinement` from the `feat/showcase-lobby-option-a` tip (`37c6064`, itself from `main` `eacc10c`). The branch-local execution instructions below are preserved as history.

**Design reference:** existing Doop canvas `1Zrgvw7P9K`, page `BM4AUvVr-U`: Showcase frames `SH-01`–`SH-07` and states, plus the new Draft tour-refinement frames `TR-01`–`TR-12` (lobby four-stop outline, PRE, S2 pending/blocked, S3 note-neutral reveal and Arabic phone, S4 receipt/missing note and phone, FREE Resume, OFF_SCRIPT recovery). New copy/panels (PRE, pending checklist, note-neutral S3, receipt, recovery, Resume) remain draft pending owner copy/frame approval before shipping; no Doop edits were made in this implementation slice.

**Basis:** two-agent debate (`Visitor Experience & Narrative Lead` vs `Systems, Accessibility & Constraint Critic`) and a Claude review in the project feedback chat, which closed with **“Finalized. That matches what I meant, with no remaining must-changes.”** This plan owns the Tour refinement only; [SPEC](../SPEC.md) owns the technical contract/environment, [FLOWS](../FLOWS.md) owns screens/states/flows, [UI-REFERENCE](../UI-REFERENCE.md) owns frame mapping, and [PROGRESS](../PROGRESS.md) owns current state.

**Implementation and verification status (historical local run, 2026-12-26; merged to `main` at `a2672b0`, ancestor of `main` at `0c686ba`):** implementation and local verification are **complete**. Final evidence: `verify:unit` 193 files / 2177 tests; `features/demo/tests` integration 7 files / 32 tests; full integration 789 passed after the `?tour=continue` fix; `i18n:release-check`; `format:check`; `build` with local demo env after final fixes (generated `next-env.d.ts` restored); `test:e2e:showcase` 32/32 (EN/AR axe/44px/RTL matrix, PRE–S4, Jordan-first, skipped-note, early Paul, sticky FREE/Resume, Back/forward, expiry, privacy HTML+RSC, recovery, lobby four stops, DemoBar, uploads); logged-out proof links HTTP 200. Code-simplification round completed (`guide-panels`, `tour-switch-button`, `tour-snapshot`); independent code review completed with 3 must-fix findings fixed and re-verified plus Arabic NotificationBell fix; visual review round completed (60 screenshots + 17 rechecks, 2 must-fix issues fixed and rechecked PASS; residual 320 DemoBar wrapping non-blocking). Remaining open items only: manual first-time 90-second timing not run and owner copy/frame approval before shipping (`TR-01`–`TR-12` Draft). See [PROGRESS](../PROGRESS.md) for current state and the [S-13 plan](s13-vercel-hobby.md) for hosted gates. The design decisions below are unchanged.

## 1. Outcome

The 90-second Showcase Tour becomes a guided, resilient flow on the real product routes:

- A visitor always knows the next real action, from first landing (PRE) through the owner receipt (S4).
- Progress and evidence remain derived from real assignment rows under active demo session claims/RLS; there are no fake progress flags or permission shortcuts.
- Continue actions preserve mission context; Skip/Explore free play sticks across navigation and persona switches; off-script and expiry states are explicit and recoverable.
- The reveal is truthful even when the visitor skipped Jordan's internal note, and the owner receipt only lists evidence that actually exists, from its real source.
- Accessibility, RTL and mobile/tablet layouts are part of the acceptance criteria, not follow-up polish.

## 2. Problems addressed

1. Fresh Maya landing has no guidance until after her second reply.
2. Step 2 (Jordan) only shows a 3/3 completed checklist; no pending guidance.
3. Guide Continue relies on default persona landings (Jordan → dashboard), losing mission context.
4. `deriveCustomerGuideStep` can show Step 3 after 2+2 public messages without an internal note and with wording that implies the note was just seen; Maya's RLS-scoped page cannot prove a note without a privileged probe or synthetic state.
5. `?tour=free` does not persist across navigation/persona switches; Step 4 “Open ticket history” can revive a guide; Step 3 has no Skip/Explore.
6. Off-script states (lost membership/role, closed/missing ticket, unavailable composer, evidence gap) have no explicit recovery panel/Reset path.
7. Guide visually precedes `h1` via CSS order while DOM/tab order differs; no polite announcement for in-place step changes; expiry/timer accessibility gaps.
8. RevealCard proof links hard-code `blob/main`; Arabic/RTL checks only cover the lobby, not all four tour steps at 320/390/768/1440.

## 3. Settled decisions (locked)

### 3.1 State precedence and snapshot

Single precedence, evaluated server-side from real assignment/session state:

`EXPIRED > FREE > OFF_SCRIPT > earned/incomplete step guidance`

- **EXPIRED:** assignment expired/retired; server rejects all mutations regardless of client timer.
- **FREE:** presentation-only tour-free cookie (see §3.5) for an active assignment; hides the guide on every route. A skipped-tour visitor who later closes the ticket stays in FREE with no guide recovery. Lost membership/role still shows the Reset product-state notice **outside** the guide while FREE.
- **OFF_SCRIPT (frozen states only):** lost membership/role, closed/missing mission ticket, unavailable composer. Shows inline recovery + Reset confirmation; reuses the reset POST/confirm; never a permission shortcut and never used merely for incomplete steps.
- **Earned/incomplete step guidance:** one pure **persona-scoped** snapshot/view model derived from active demo session claims/rows replaces separate guide derivations. Unreadable fields are `null`, never `false`. Missing prerequisites return the **earliest unfinished step's guidance** on the current persona's route, including Paul opened early from the ribbon (next step copy, not an error). Do not force the visitor back through earlier personas if their real rows can advance the state, except where ordering/gating below requires it.

### 3.2 Ordering gates (S2 and S3)

- **Anchor:** Maya's **tour reply** — her first post-seed reply, the PRE→S1 reply (currently inferred via Maya message count; centralize in the snapshot).
- **S2 public-reply tick** requires a Jordan public reply **newer than Maya's tour reply**. If Jordan opens the mission before Maya has done the tour reply, he is guided/sent to Maya first; no 3/3 and no bouncing back a step.
- **S3 gate** requires Maya's tour reply followed by a **newer Jordan public reply**, using deterministic message order/sequence (never counts alone).
- Internal-note evidence remains a real Jordan internal note row; verify the seed fixture contains no pre-tour Jordan note and require post-anchor ordering if it does.

### 3.3 Finalized flow

| State                 | Surface/route                          | Content and actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry `/` and `/demo` | Lobby                                  | Existing CTA POST unchanged (posts to `/demo/api/start`). Outline becomes four stops: reply as Maya → answer as Jordan → return as Maya → see Paul's receipt. Proof cards/header/footer unchanged except approved outline copy.                                                                                                                                                                                                                                                                                                                                                                                              |
| PRE                   | Maya on TCK-1046, no tour reply        | Inline `TourGuide` after `h1`: “Your turn” + quiet composer anchor; no autofocus/scroll hijack. Skip POST → FREE.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| S1                    | Maya on TCK-1046, tour reply exists    | Existing done panel; announced/focused after explicit action. Continue as Jordan (`intent=mission`) → Jordan on TCK-1046. Skip → FREE.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| S2                    | Jordan on TCK-1046                     | Live checklist with pending → real ticks: assigned, public reply (newer than Maya's tour reply), internal note. Pending is text + ARIA, not color/icon only. Continue as Maya only at 3/3. If Maya has not replied, guide/send Jordan to Maya first. Skip → FREE.                                                                                                                                                                                                                                                                                                                                                            |
| S3                    | Maya on TCK-1046, gated rows met       | `RevealCard`: heading **“Maya can't receive internal notes.”**; note-neutral policy body (no “the note you just saw”); three facts credited precisely — RLS explains the hidden internal note; priority/assignee are “not selected for customers” (verify against the actual customer query before copy ships). Proof links pinned to the running commit, verified logged-out. Continue as Paul (`intent=mission` → owner dashboard). Quiet Skip/Explore → FREE. Missing public evidence → earliest unfinished guidance.                                                                                                     |
| S4                    | Paul on owner dashboard, full evidence | Receipt requires **all** evidence including the internal note. Always three rows, each from its real source: Ticket history = assignment event; Conversation = public reply message; Internal note = internal message (never claim ticket history recorded replies/notes). Missing evidence, including skipped Jordan note, shows next-step guidance such as “Add Jordan's internal note to complete the receipt” (not an error) and returns the visitor to the missing Jordan step. Open ticket history stays in the receipt loop; Explore freely POST sets FREE → FREE. Guide is persona-scoped so Paul never receives S2. |
| FREE                  | Any demo route                         | Guide hidden; DemoBar keeps Reset/Exit and shows quiet **Resume tour** only where a step would actually appear (no dead button). Resume clears only the tour cookie and stays on the current page (no redirect). Reset/Exit/expiry clear the cookie. `?tour=free` remains a one-page override.                                                                                                                                                                                                                                                                                                                               |
| OFF_SCRIPT            | Any demo route                         | Inline recovery panel + next real action + existing Reset confirmation; frozen states only. Never a permission/RLS shortcut.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| EXPIRED               | `/?demo=expired`                       | At 0:00 based on **server-supplied remaining time** (not browser clock vs timestamp): polite announcement once, disable guide/bar actions, redirect once to `/?demo=expired`. Server rejects expired mutations regardless. No GET provisioning/reset.                                                                                                                                                                                                                                                                                                                                                                        |

### 3.4 Continue-to-mission and persona landings

- Extend `POST /demo/api/switch` with an optional allowlisted form field `intent=mission` (enum, never a URL).
- Server resolves the mission ticket and target under active demo session claims:
  - Maya → customer mission-ticket route.
  - Jordan → staff mission-ticket route.
  - Paul → owner dashboard `/demo/o/{slug}` (S4 lives on the dashboard).
  - Missing ticket → recovery/landing; no open redirect.
- Omitted intent keeps all existing persona landings unchanged so locked-landing tests stay green. Unknown intent → 400. No caller-supplied redirect/path/user/organisation/assignment.

### 3.5 Sticky FREE cookie and Resume

- New HttpOnly, SameSite=Lax (Secure in production), Path=/ cookie (for example `tcktr_demo_tour`) bound to the assignment id and expiring with the assignment; invalid/stale binding is ignored and cleared.
- Presentation state only: writes/clears happen via same-origin POST only (server action pattern like `setLocaleAction`, or a POST route with no caller redirect). Never progress/auth state. No schema/RLS change.
- Skip/Explore controls set FREE and keep the current URL (same-tab); Explore freely sets FREE before navigation from S4. Reset and Exit clear it; expiry is enforced by the assignment-bound cookie `maxAge` (capped to server remaining time) and binding. `?tour=free` still works as a one-page override.
- Resume clears only the tour cookie, stays on the current page, and is rendered only when the current route/persona has an applicable step. Reset remains available but is destructive; Resume is the non-destructive return.

### 3.6 Truthful S3 and S4 evidence

- No privileged internal-note probe, no synthetic “reveal seen” flag, no note-gated S3 state.
- S3 copy is note-neutral and truthful even if Jordan skipped the internal note; heading never implies Jordan wrote a note.
- S4 requires the real internal note row; early Paul without it gets the next-step guidance above.
- Evidence labels map to actual sources: audit `ticket.assigned` event; public reply message row; internal note message row. If a row is unavailable, do not invent it; S4 is not ready.

### 3.7 Accessibility, focus, RTL and copy

- Guide renders **after `h1` in DOM and visual order** (no CSS order hack); `h1 → h2` order preserved; 44px targets on phone.
- In-place step changes use one polite `role=status` region; never announce the 1s timer.
- After a server-navigation transition initiated by an explicit guide action (Continue; optionally tour reply submit), use a presentation-only one-time query hint such as `?tour=continue` (never progress state) so the page focuses the guide heading once (`tabIndex=-1`) and strips the param via `history.replaceState`. No autofocus/scroll on ordinary page loads.
- Expiry announcement once at 0:00; actions disabled; redirect once.
- RTL: logical properties, mirrored arrows, `<bdi>` around `TCK-1046` and names, Arabic copy with real translations; all new copy added in both `messages/en.json` and `messages/ar.json` under `Demo` (no parity exemptions).
- Proof links in RevealCard pinned to the running commit and verified accessible logged-out.
- New/changed copy and any new panel/frame must pass owner copy/frame approval before shipping; preserve approved existing copy where unchanged.

## 4. Interfaces and implementation seams

| Area             | Files / symbols (proposed)                                                                                                                                      | Contract                                                                                                                                                                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tour snapshot    | `features/demo/components/guide-state.ts`                                                                                                                       | One persona-scoped pure snapshot/derivation replacing separate step derivations; ordering anchored on Maya's tour reply; unreadable fields `null`; deterministic message order; tests cover PRE/S1/S2/S3/S4/incomplete/FREE/OFF_SCRIPT/EXPIRED semantics.                                           |
| Guide panels     | `features/demo/components/guide-panels.tsx`, `components/showcase/{tour-guide,done-step,reveal-card}.tsx`                                                       | PRE “Your turn”; S2 pending checklist variant (text+aria); note-neutral S3; S4 receipt/next-step guidance; recovery panel; focus/status wiring. Dedicated `/demo` namespace, no modal or coachmark.                                                                                                 |
| Owner evidence   | `features/demo/components/owner-guide.ts`                                                                                                                       | Requires assignment event + public reply message + internal note message; exposes source-labelled rows; missing note → not ready.                                                                                                                                                                   |
| Switch intent    | `app/demo/api/switch/route.ts`, `features/demo/server/service.ts`, `features/demo/server/request.ts`                                                            | Optional `intent=mission` enum; per-persona server-mapped landing (Maya/Jordan mission ticket, Paul dashboard); missing ticket → recovery; unknown intent 400; default landings unchanged; same-origin POST required.                                                                               |
| Tour mode action | new `features/demo/server/tour*` helper/action + small client control in `features/demo/components/*`, `components/showcase/demo-bar.tsx`                       | Sets/clears assignment-bound HttpOnly tour cookie only via same-origin POST; Skip/Explore/Resume reload/refresh current URL; no redirect targets; DemoBar Resume rendered only where applicable; Reset/Exit/expiry clear cookie. Reuse cookie helper patterns in `features/demo/server/cookies.ts`. |
| Page wiring      | `app/demo/o/[orgSlug]/page.tsx`, `app/demo/o/[orgSlug]/tickets/[ticketNumber]/page.tsx`, `app/demo/o/[orgSlug]/layout.tsx`, `components/showcase/demo-bar*.tsx` | Compute one snapshot per request with active demo session claims/ticket/thread/events; pass cookie state; persona-scoped guide placement; server-supplied remaining time for countdown; one-time focus hint; no-store.                                                                              |
| Lobby copy       | `features/demo/components/lobby.tsx`, `messages/en.json`, `messages/ar.json`                                                                                    | Four-stop outline copy only; existing option A lobby layout/header/footer intact.                                                                                                                                                                                                                   |
| Copy             | `messages/en.json`, `messages/ar.json` (`Demo.tour`, `Demo.lobby.outline`, recovery/Resume/expiry)                                                              | Real EN/AR parity; update parity config only per existing conventions; no equal-Arabic values outside allowlist.                                                                                                                                                                                    |

No new dependencies. No schema/migration/RLS changes unless separately approved (current plan expects none).

## 5. Test plan

### 5.1 Unit / component tests

- `guide-state` snapshot:
  - Maya tour reply anchor; Jordan-first (public reply before Maya → no public tick/3/3, no S3; guided to Maya first); skipped-note (S3 allowed but S4 not ready; Paul next-step copy); early Paul; ordering with equal timestamps/message ids.
  - Unreadable fields `null`, never `false`; precedence `EXPIRED > FREE > OFF_SCRIPT > earned/incomplete`; FREE beats closed-ticket OFF_SCRIPT; lost membership/role Reset notice still shown in FREE.
- Route/action tests:
  - `/demo/api/switch`: omitted intent keeps current landings; `intent=mission` per persona (Maya/Jordan mission ticket, Paul dashboard); missing ticket → recovery; forged/unknown intent → 400; no caller redirect; same-origin enforced.
  - Tour cookie action: set/clear only same-origin POST with active assignment; assignment-bound value; stale cookie ignored/cleared; Reset/Exit/expiry clear; no cookie on failed/expired requests; no localStorage/query-only skip.
  - Expiry: server-supplied remaining; 0:00 redirect once; expired mutations rejected server-side.
- Component/unit render tests:
  - PRE after `h1`, no autofocus/scroll; pending checklist text+aria; note-neutral S3 heading/body and precise facts; S4 three source-labelled rows and missing-note next-step guidance; recovery panel and Reset confirm; DemoBar Resume only where applicable; `role=status` once for step changes; one-time focus hint/heading focus; EN/AR labels and RTL order.
  - Existing tests updated upward for changed copy/rules; no assertion weakened or skipped.

### 5.2 Integration tests

- `features/demo/tests` lifecycle/route/evidence tests: mission-ticket resolution under active demo session claims/RLS; no cross-persona leakage; expired mutations rejected; cookie binding/clear behavior. Run targeted integration `pnpm run test:integration features/demo/tests` (plus any affected route tests). No changes to RLS/purge/grant proofs anticipated.

### 5.3 Showcase e2e

- Update `tests/showcase/tour.spec.ts` for new flow and copy; preserve 90-second mission journey budget check.
- Add paths: Jordan-first, skipped-note (including Paul's “Add Jordan's internal note…” next-step recovery), early-Paul from ribbon, Back/forward, router cache/bfcache after switching to Maya; assert internal-note body absent from Maya's **HTML and RSC payload**, not just hidden; free play sticky across navigation/persona switches; S4 Open ticket history does not revive S2; Resume only where applicable; expiry redirect at 0:00/server rejects; Continue focus survives navigation; proof links logged-out.
- Layout/a11y matrix: full axe/44px/RTL checks at 390 and 1440; layout/overflow checks at 320 and 768; EN + AR for all tour steps; no horizontal overflow or clipped guides.
- Do not weaken existing showcase tests (lobby, DemoBar, privacy, demo upload denial, mission, accessibility); update expected copy/flow only where intentionally changed.

### 5.4 Manual timing

- Time a few first-time users through the tour; the automated e2e duration is not evidence that a person can complete it in 90 seconds. Record results (or the gap) in PROGRESS at closeout.

## 6. Documentation updates

- `docs/SPEC.md`: update Showcase tour/guide/cookie behavior (presentation-only cookie, no schema/RLS changes, expiry server authority, mission intent contract) without restating schema/RLS. No new env expected.
- `docs/FLOWS.md` §6.2, §8.8: finalized states/precedence, PRE/S1–S4, recovery/free/expired, copy directions, mission landings, persona-scoped guide.
- `docs/UI-REFERENCE.md` Showcase sheet: record new panels/copy/frame mapping (Draft pending owner approval); note deliberate differences; no Doop edits unless asked.
- `docs/PROGRESS.md`: local status/evidence at closeout, linking this plan; no hosted/public claims.
- This plan's status updated at closeout.

## 7. Verification gates

Run with local Supabase and gitignored `.env.test` (copied locally with `DEMO_SIGN_IN_URL=/login`; never commit keys):

1. Targeted unit/component tests for changed guide/route/cookie files.
2. `pnpm run verify:unit`.
3. `pnpm run test:integration features/demo/tests` (and affected route/evidence integration tests).
4. `pnpm run i18n:release-check`.
5. `pnpm run test:e2e:showcase`.
6. `pnpm run build` with valid local demo env; verify config/env behavior unchanged.
7. `pnpm run format:check`.
8. Independent fresh-context review of the combined diff (shared state machine, security/cookie/redirect boundaries, accessibility/RTL, RLS/evidence truthfulness); fix findings and re-run affected gates.
9. **Code-simplification round:** audit the branch changes with the code-simplification practice for clarity without behaviour change (no test weakening, targeted tests before/after); fix findings and re-run affected gates.
10. **Visual review round:** run the local app (with the showcase env), capture screenshots of every new/changed tour state at 1440 desktop, 390 phone, and 768 tablet, in EN and representative AR/RTL, and compare them against the Doop `TR-01`–`TR-12` frames and the plan's copy/state rules. A fresh reviewer inspects the real-app screenshots for hierarchy, spacing, fit/overflow, focus/44px targets, note-neutral reveal truthfulness, and RTL direction/isolation; fix discrepancies and re-run the screenshots and affected gates.
11. Manual first-time 90-second timing note.
12. Confirm local-only: no merge/push/deploy/hosted claims; no code outside scope; generated files restored.

## 8. Out of scope / rejected

- Dedicated `/demo` namespace with no modal tour, floating coachmarks or sample-reply autofill.
- No privileged internal-note probe, synthetic progress flags, “RevealCard seen” state or DB `tour_skipped_at` column; no localStorage/query-only skip.
- No RLS/permission shortcuts, softened P-21/recovery, or schema changes.
- No new dependencies, hosted/public enablement, Doop frame edits without approval, or weakening existing tests/assertions.
- No forced step order for visitors who already have real database rows advancing progress; only the explicit ordering gates in §3.2.
