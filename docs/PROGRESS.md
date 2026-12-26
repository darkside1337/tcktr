# Tcktr — Progress

**As of:** 2026-12-26. Portfolio showcase local build and verification are complete on `feat/portfolio-showcase` at **`d817d29`** (main base `f582a18`). **Local-only build/test; hosting, deployment, push and public enablement were not performed.** This file is rewritten wholesale whenever it drifts. It is current state only and is not authoritative for anything; the documents it points to are.

## Current milestone / slice

Main remains at S-00 through S-12 complete (core helpdesk; S-13 portfolio release still open on `main`); i18n Phase A through Phase 3 are merged to `main` and Phase 4's scoped subset remains on `feat/i18n-phase-4` awaiting owner review/merge as previously recorded. The portfolio showcase was built and verified locally on `feat/portfolio-showcase` from `main` base `f582a18`, with the plan at [portfolio-showcase.md](plans/portfolio-showcase.md).

**Showcase branch state (`d817d29`, never pushed to `main`):** one plan commit, locked Wave 0 contracts and local Auth session-mint spike, WP-DB migration/gate/assignments and integration tests, WP-SERVICE lifecycle service/routes/cron and purge tests, WP-UI-KIT Showcase components plus `Demo` en/ar catalog and i18n wiring, WP-UI-WIRING lobby/layout/page guides, WP-PRODUCT seams, WP-UPLOADS uploads-off refusal/affordances, WP-E2E standalone Playwright harness/specs, WP-DOCS [ADR-0030](adr/0030-showcase-sandbox-lifecycle.md), [SPEC](SPEC.md), [FLOWS](FLOWS.md), [UI-REFERENCE](UI-REFERENCE.md) and [DESIGN](DESIGN.md) Display 36/44 reconciliation, plus follow-up fixes and simplification merges.

The locally built Showcase provides: the `DEMO_ENABLED=1` `/` lobby (kill switch off keeps the existing redirect), POST-only start/switch/reset/exit and `CRON_SECRET` cron, private registry/issuance tables and the P-25–P-33 definer register, fresh Supabase Auth identities and SSR-minted real sessions per assignment, the seeded Harbour Supply 10-ticket baseline with Maya Chen/Jordan Blake/Priya Nair, DemoBar with confirmations, inline TourGuide/RevealCard tour steps and Explore freely, uploads off by default (`DEMO_UPLOADS_ENABLED=0`), and Auth-before-domain purge. There is no `/demo` route and no mock UI.

## Final local verification evidence

Run on the final merged `feat/portfolio-showcase` tree at `d817d29`; verbose log at `/tmp/opencode/showcase-final.log`. **All listed checks are local-only; no hosted or pilot gate is claimed.**

| Command                       | Result                                                                                                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run verify:full`        | **EXIT 0** — check-generated-files, `format:check`, `typecheck` and `lint` passed; Vitest unit + integration **255 files / 2733 tests passed**; main Playwright e2e **319 passed** (3.5 min). |
| `pnpm run db:gate`            | **EXIT 0** — snapshot hash `03561e12e658b5139b179b695e44c17f0f8ad72302fcae0106696a23c5e77a6c`; **10 public tables, 23 policies, 48 functions, 42 indexes**.                                   |
| `pnpm run db:gate:selftest`   | **EXIT 0** — deliberate mutation rejected; cleanup restored the clean schema.                                                                                                                 |
| `pnpm run build`              | **EXIT 0** — `next build` compiled and generated successfully.                                                                                                                                |
| `pnpm run test:e2e:showcase`  | **EXIT 0** — **17 passed** (52.3 s); approved Showcase journey, states, accessibility and mobile viewport on its standalone config/port.                                                      |
| `pnpm run i18n:release-check` | **EXIT 0** — no equal Arabic values outside the allowlist and no parity exemptions.                                                                                                           |
| `pnpm run format:check`       | Post-docs check is run by the orchestrator after the closeout docs commit (plan §8.5 #6); code ran green inside `verify:full` above.                                                          |

## Reviews and audits

- **WP0 local Auth spike — PASS** (`/tmp/opencode/showcase-spike.md`): Admin create of a confirmed `.invalid` user → SSR `signInWithPassword` session mint → `requireUser`/RLS path → Admin delete idempotently; `Secure` cookies accepted on localhost production; stale cookie fails after deletion. Local evidence only.
- **R1 DB/security review — PASS after fix:** initial blocking slug-history defect (`seed_activate` could collide with `organization_slugs` history) was fixed by probing both `organizations.slug` and `organization_slugs.slug` with assignment-derived fallbacks; rename-then-seed regression added; re-review passed with grants/definers/cap/TTL/purge/fixture cells passing.
- **R2 whole-diff review — final PASS:** initial 2 blocking findings fixed (removed-member P-21 DemoBar recovery; persona `full_name` metadata); follow-up OrgChrome stale hidden/duplicate-main fixed (path-scoped suppression, single `main`, pre-hydration `:has` hide); final review passed with no new blocking findings.
- **Showcase e2e:** final **17/17 green**. Gate 2 was initially red on `Origin:null` same-origin form POST, E2E hardcoded slug and an account label-content-name mismatch; all fixed and re-verified.
- **Visual audits against approved Showcase frames:** first audit found 5 blocking issues (guide/Reveal visual order above `h1` with DOM `h1` first; bounded ticket thread collapse; phone TourGuide header overlap; phone DemoBar truncation/Arabic overlap; borderless secondary buttons) plus minors; all blocking issues fixed and visual rechecks passed. Two accepted minor deviations were deliberately not changed and remain known non-blocking frame-parity deviations: existing product chrome on the SH-06 dashboard stat-card/header styling, and the rail editor staying open after assignment (M6/M7).
- **Code simplification:** whole-branch pass split across 5 non-overlapping audits (server/API, UI kit, app wiring, product seams, E2E) using the official code-simplification skill; all merged with rendered markup/behaviour preserved, and unit/e2e gates green.

## Deferred hosted and public gates — UNCLAIMED

The following plan §7 gates remain required before hosting or public use. They were **not** executed by this local build and are explicitly **UNCLAIMED**:

1. **Hosted foundation — UNCLAIMED:** complete S-13 deployment and hosted [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates) proofs on the normal app (A2 hosted pooler / Data API closure, hosted Storage/Realtime/avatar proofs as applicable), README with architecture/ERD/ADRs/tests, the 60-second hidden-note video, and a local quickstart tested from a clean clone.
2. **Dedicated demo environment — UNCLAIMED:** separate disposable demo Supabase project and deployment with no SMTP and no Google OAuth requirement for demo entry; current Supabase/Vercel free-tier limits checked (project slot, pause, Vercel Hobby cron cadence); hosted upload-block verification through app config or Storage settings; hosted cross-assignment/retired-token isolation and purge tests passing.
3. **Pilot and decision — UNCLAIMED:** share README + video with ~5 developers/hiring people with a one-week response deadline and decide then; fallback if dropped is README + video + tested local quickstart with no shared demo stage.
4. **Public enablement — UNCLAIMED:** only after the above, set `DEMO_ENABLED=1` with a dedicated demo project, lower demo storage limits, per-IP/global caps, kill switch and monitoring; Turnstile only if abuse appears; optional Realtime second-window demo remains optional.

No hosting, cloud project, deployment, push, README/video publication, pilot, public enablement or Turnstile work is performed or claimed here. Local Auth/RLS/purge evidence does not substitute for the hosted gates above.

## Pointers

| Question                                     | Document                                                    |
| -------------------------------------------- | ----------------------------------------------------------- |
| What is required, and how is success judged? | [PRD.md](PRD.md)                                            |
| What is the technical contract?              | [SPEC.md](SPEC.md)                                          |
| Showcase lifecycle and privileged decisions? | [ADR-0030](adr/0030-showcase-sandbox-lifecycle.md)          |
| Showcase plan and deferred gates?            | [plans/portfolio-showcase.md](plans/portfolio-showcase.md)  |
| What is built next, and in what order?       | [ROADMAP.md](ROADMAP.md)                                    |
| Which screen, state or route?                | [FLOWS.md](FLOWS.md)                                        |
| Which frame, and what is code-time?          | [UI-REFERENCE.md](UI-REFERENCE.md)                          |
| Visual language, tokens and primitives?      | [DESIGN.md](DESIGN.md)                                      |
| Conventions and the quality bar?             | [AGENTS.md](../AGENTS.md), [CONSTRAINTS.md](CONSTRAINTS.md) |
