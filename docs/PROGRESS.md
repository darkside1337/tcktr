# Tcktr — Progress

**As of:** 2026-12-27. `main` and `origin/main` are at **`0c686ba`**. S-00 through S-12 are complete; the portfolio Showcase, lobby Option A, tour refinement and i18n Phase 4 are merged to `main`, and CI reliability fixes (`fix/ci-flakiness-f1-f2`, merge `e39eb8e`, follow-ups `0ff15e6`/`0c686ba`) are merged. **S-13 (Portfolio release) is open and in planning:** the owner selected **Cloudflare Workers + vinext** (spike-gated, OpenNext fallback) and promoted the Showcase into S-13 on 2026-12-27. [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md), [the S-13 Cloudflare/vinext plan](plans/s13-cloudflare-vinext.md) and the reconciled PROGRESS/plans/SPEC/ARCHITECTURE/ROADMAP changes are on branch `docs/s13-cloudflare-vinext-plan`; they are not yet merged or pushed. **No Worker implementation, hosted deployment, dedicated demo environment, pilot or public enablement has been performed or claimed.** This file is rewritten wholesale whenever it drifts; it is current state only and is not authoritative for anything.

## Current milestone / slice

**S-13 — Portfolio release** is the only remaining v1 slice. Its scope now includes promotion of the Showcase as the seeded demo deliverable: a normal application deployment and a dedicated demo deployment, each with its own Supabase project. Execution order, decisions and exit tests are owned by [plans/s13-cloudflare-vinext.md](plans/s13-cloudflare-vinext.md); the hosting decision is [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md).

Completed locally and merged on `main`:

- **Portfolio Showcase** (`feat/portfolio-showcase`, `eacc10c`): `DEMO_ENABLED=1` lobby and POST-only lifecycle routes, private registry/issuance tables and P-25–P-33 definers, fresh Supabase Auth identities and SSR-minted sessions, Harbour Supply 10-ticket baseline, DemoBar, inline TourGuide/RevealCard, uploads off by default, Auth-before-domain purge. Plan: [portfolio-showcase.md](plans/portfolio-showcase.md).
- **Showcase lobby Option A** (`feat/showcase-lobby-option-a`, `37c6064`): `DEMO_SIGN_IN_URL` validator and fail-closed config, responsive header/footer, locale switcher and sign-in link. Plan: [showcase-lobby-option-a.md](plans/showcase-lobby-option-a.md).
- **Showcase tour refinement** (`feat/showcase-tour-refinement`, `a2672b0`): PRE–S4 guidance, note-neutral reveal, Resume/free-play, recovery, RTL/accessibility/mobile matrix. Plan: [showcase-tour-refinement.md](plans/showcase-tour-refinement.md).
- **i18n Phase 4 scoped subset** (`feat/i18n-phase-4`, merged through `a9a532f`): locale switcher/action, release-check gate, payload/measurement gates and Arabic corrections. Plan: [i18n-next-intl.md](plans/i18n-next-intl.md).
- **CI reliability** (`fix/ci-flakiness-f1-f2`, merge `e39eb8e`, `0ff15e6`, `0c686ba`): test isolation, deterministic fixtures, CI caching/reporting and e2e stability fixes.

Existing local evidence for the merged showcase/i18n work is recorded in the plan documents and the commits above (unit/integration/e2e, db gate/selftest, build, i18n release-check, independent reviews, simplification and visual reviews). **All hosted, cloud-project, deployment, pilot and public-enablement evidence remains unclaimed.** The pre-existing untracked `docs/ci-flakiness-audit.md` is not committed by this reconciliation.

## S-13 planning state (branch `docs/s13-cloudflare-vinext-plan`, not merged)

- **Hosting decision:** Cloudflare Workers + `vinext`, spike-gated; Cloudflare Workers + OpenNext is the fallback; Supabase stays the database, identity, storage and Realtime provider. Normal and demo deployments are separate Workers with separate Supabase projects.
- **Static compatibility evidence (2026-12-26):** `pnpm dlx vinext@latest check` in this checkout reported **100% compatible — 22 supported, 0 partial, 0 issues** (8/8 imports, 5/5 libraries including `next-intl` with the existing `i18n/request.ts`, App Router structure and `proxy.ts`). This is a static scan only, not runtime or database proof.
- **Official docs checked (2026-12-27):** vinext Cloudflare deployment/caching/differences/OpenNext migration, Cloudflare Next.js guide, Workers limits/pricing, Cron Triggers, Hyperdrive + Supabase and OpenNext custom Worker docs. Recorded constraints include: Workers Free is 10 ms CPU per request and per Cron Trigger with 100k requests/day; Workers Paid is $5/month minimum with 10M requests and 30M CPU ms included and 30 s default CPU per HTTP/cron invocation; Hyperdrive requires the Supabase Direct connection endpoint; vinext requires server env bindings declared in `cloudflare.config.ts`; cron triggers move to `triggers.scheduled()` + a custom Worker entry; the primary cache choice is no persistent cache with a `revalidatePath`/force-dynamic verification, falling back to Workers Response Store only if needed.
- **Known portability work planned (not implemented):** module-global `pg.Pool` in `lib/db/client.ts` must become request-scoped on Workers with a Worker-path A2 proof; `app/design-system/_data/tokens.ts` must stop reading `app/globals.css` with `readFileSync`; `vercel.json` crons move to Cloudflare Cron Triggers; Worker env bindings/preview-production split; Worker preview spike before hosted deployment.
- **Still open owner items:** manual first-time 90-second Showcase tour timing and owner copy/frame approval (`TR-01`–`TR-12` Draft); i18n owner Arabic-diff reviews are pending, so **M3/M4/M5 are not claimed** and `I18N_ARABIC_ENABLED` stays `0` in production.

## Deferred hosted and public gates — UNCLAIMED

These remain required before S-13, hosting or public use, and were **not** executed or claimed:

1. **Worker-preview spike and portability enablers — UNCLAIMED:** per-request DB connection refactor, design-system token source, cron handler, env bindings, `vinext init`/build/preview and target checks; OpenNext fallback decision if vinext fails.
2. **Hosted foundation — UNCLAIMED:** normal Cloudflare Worker deployment; Worker-path A2/Data API closure; hosted Storage/Realtime/avatar proofs; README with architecture/ERD/screenshots/ADRs/tests; 60-second hidden-note video; clean-clone quickstart.
3. **Dedicated demo environment — UNCLAIMED:** dedicated disposable Supabase project and demo Worker; no SMTP/Google OAuth requirement for demo entry; uploads blocked; hosted cross-assignment/retired-token isolation and purge proofs; cron sweep; current plan limits checked.
4. **Pilot and decision — UNCLAIMED:** share README + video with ~5 developers/hiring people with a one-week response deadline and decide then; fallback if dropped is README + video + tested local quickstart with no shared demo stage.
5. **Public enablement — UNCLAIMED:** only after the above, set `DEMO_ENABLED=1` on the dedicated demo deployment with lower storage limits, per-IP/global caps, kill switch and monitoring; Turnstile only if abuse appears; optional Realtime second-window demo remains optional.

No cloud project, Worker deployment, push of this branch, README/video publication, pilot, public enablement or Turnstile work is performed or claimed here. Local Auth/RLS/purge evidence does not substitute for hosted gates.

## Reviews and audits

- Showcase WP0 local Auth spike, R1 DB/security review, R2 whole-diff review, visual audits, code-simplification pass, lobby Option A reviews and tour refinement code/visual reviews are recorded in their plans/commits; findings were fixed and local gates passed.
- CI reliability fixes merged through `e39eb8e` and follow-ups `0ff15e6`/`0c686ba`.
- S-13 planning changes (this branch) are subject to independent review; review findings, if any, are handled on the branch before merge.

## Pointers

| Question                                     | Document                                                          |
| -------------------------------------------- | ----------------------------------------------------------------- |
| What is required, and how is success judged? | [PRD.md](PRD.md)                                                  |
| What is the technical contract?              | [SPEC.md](SPEC.md)                                                |
| Hosting decision and fallback?               | [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md)         |
| S-13 execution plan and phases?              | [plans/s13-cloudflare-vinext.md](plans/s13-cloudflare-vinext.md)  |
| Showcase lifecycle and privileged decisions? | [ADR-0030](adr/0030-showcase-sandbox-lifecycle.md)                |
| Showcase plans?                              | [portfolio-showcase.md](plans/portfolio-showcase.md) and siblings |
| i18n plan and status?                        | [plans/i18n-next-intl.md](plans/i18n-next-intl.md)                |
| What is built next, and in what order?       | [ROADMAP.md](ROADMAP.md)                                          |
| Which screen, state or route?                | [FLOWS.md](FLOWS.md)                                              |
| Which frame, and what is code-time?          | [UI-REFERENCE.md](UI-REFERENCE.md)                                |
| Visual language, tokens and primitives?      | [DESIGN.md](DESIGN.md)                                            |
| Conventions and the quality bar?             | [AGENTS.md](../AGENTS.md), [CONSTRAINTS.md](CONSTRAINTS.md)       |
