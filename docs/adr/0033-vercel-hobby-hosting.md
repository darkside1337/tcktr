---
id: ADR-0033
title: Vercel Hobby hosting with Supabase
status: Accepted
date: 2026-12-28
deciders: project owner
supersedes: ADR-0031, ADR-0032
affects:
  [
    SPEC §3,
    SPEC §5,
    SPEC §12,
    SPEC §17,
    SPEC §19,
    SPEC §20,
    ARCHITECTURE,
    DEPLOYMENT,
    ROADMAP,
    PROGRESS,
    S-13 plan,
  ]
---

## Context

[ADR-0031](0031-cloudflare-workers-vinext-hosting.md) selected Cloudflare Workers + `vinext` on the Workers Free plan as the spike-gated S-13 hosting target, and [ADR-0032](0032-github-actions-deployment-orchestrator.md) made GitHub Actions the deployment orchestrator. The first hosted production Worker deploy and smoke succeeded on 2026-12-28, but the Free-plan **10 ms CPU per HTTP request/Cron Trigger** gate failed: a 515-request/23-flow sequential probe returned 169× HTTP 503 (Error 1102, "Worker exceeded CPU time limit."); the GraphQL window recorded 504 requests = 325 success, 167 `exceededResources`, 12 `scriptThrewException`, average CPU 28.7 ms. Public `/` (24.5 ms), `/login` (22.7 ms) and `/design-system` (255 ms) exceeded the limit, and measured authenticated routes succeeded at ~10–82 ms (ticket detail telemetry sample 152 ms). The probe recorded 16 wall 500s (13 vinext lazy route-module load exceptions `null`/`undefined` and 3 notifications route catch-all) judged CPU/runtime-induced, not proven application bugs. There was no bounded in-contract Free-plan optimization, and the owner rejected Workers Paid and a Durable Object spike.

The owner decided to move S-13 to **Vercel Hobby** for a low-traffic personal/non-commercial portfolio showcase: exact production domain `https://tcktr.vercel.app`; Vercel Git integration with production on `main` and previews on branches; function region `fra1` (Frankfurt, `eu-central-1`) matching Supabase project `mxkjvdiukaibfgsustwy`. Supabase remains the database, identity, storage and Realtime provider with no schema or RLS changes.

## Decision

1. **Hosting target.** S-13 targets **Vercel Hobby + Supabase**. The Vercel project `tcktr` (team `darkside1337s-projects`) hosts the Next.js application at `https://tcktr.vercel.app`; the Vercel Git integration deploys production from `main` and previews from branches; serverless functions run in `fra1`; Supabase project `mxkjvdiukaibfgsustwy` remains the database, identity, storage and Realtime provider. This is a personal/non-commercial low-traffic portfolio showcase on the Hobby plan; no paid plan, Workers Paid, paid add-on or Durable Object spike is approved. Hobby's non-commercial constraint and daily-only best-effort cron are accepted tradeoffs: the daily attachment cleanup fits, while the 10-minute demo sweep needs the separate demo project plus an external scheduler.

2. **Supersession and history.** This ADR supersedes ADR-0031 and ADR-0032. The Cloudflare Workers + vinext configuration, worker entry and GitHub Actions deployment workflow are discarded on the S-13 Vercel branch; their historical decisions and Phases 0–5 evidence remain in ADR-0031, ADR-0032, the [historical Cloudflare/vinext plan](../plans/s13-cloudflare-vinext.md), [spikes/A2.md](../spikes/A2.md) and [PROGRESS](../PROGRESS.md). The Cloudflare `tcktr` cron trigger and workers.dev/preview URLs are disabled; Worker `tcktr`, Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` and CA are retained and not deleted (owner approval needed).

3. **Database connection.** `DATABASE_URL` uses the Supabase **Supavisor transaction pooler on port 6543** with the restricted `tcktr_login` role and the existing transaction-local `SET LOCAL ROLE tcktr_app`/claims contract; the port 6543 path was re-applied and verified via DB-backed cron, and measured production DB-backed flows/tenant isolation passed smoke. `DIRECT_DATABASE_URL` remains migration-only over the direct connection. `DATABASE_SSL_CA` (base64-encoded Supabase CA) is kept and certificate/hostname verification must not be weakened. No schema or RLS changes are required; the historical Hyperdrive proof remains historical evidence.

4. **Environment and origins.** Production and preview env vars are configured on the normal Vercel project. Normal production keeps `DEMO_ENABLED=0`, `DEMO_UPLOADS_ENABLED=0` and `I18N_ARABIC_ENABLED=0` (until M5); `NEXT_PUBLIC_APP_URL` is `https://tcktr.vercel.app`. Hosted Supabase Auth is configured with Site URL `https://tcktr.vercel.app` and redirect URLs for production `/auth/callback`, localhost callbacks and the preview wildcard; only those two Auth settings changed. Build-time `NEXT_PUBLIC_*` values require a redeploy when changed. One `CRON_SECRET` protects both cron routes; secret values are never committed.

5. **Cron, demo and external scheduler.** `/api/cron/attachments` remains daily at `0 3 * * *` (UTC) and fits Vercel Hobby's daily cron. The every-10-minute `*/10 * * * *` demo cron has been removed from `vercel.json` and is not configured on normal production. Before demo is enabled, a **separate demo Vercel project/deployment** with demo-only environment variables and its own Supabase project is required, together with an **external scheduler every 10 minutes calling the protected `GET /api/cron/demo` route with `Authorization: Bearer CRON_SECRET`**. No external scheduler is configured yet, so demo stays disabled/unclaimed; the route keeps its blank-401 and idempotent sweep contracts.

6. **Verification and claims.** Hosted Vercel baseline verification is recorded in [PROGRESS](../PROGRESS.md): preview `dpl_8Cqc52PLtXc7dLjjQxaHPyKGJ6xm` passed basic checks; production `dpl_2vBy33DcADGyrDTPgHEUiNEWgFns` deployed from `main` `21ea3da` at `https://tcktr.vercel.app` (region `fra1`, public without Vercel Auth protection), passed 45/45 smoke checks including tenant isolation/fixture cleanup/baseline restoration and cron auth, and the owner confirmed manual Google sign-in. Remaining unclaimed: write Server Actions/mutations, attachments/avatars/Storage/Realtime hosted proofs, programmatic OAuth exchange proof, demo lifecycle/scheduler, Cloudflare resource deletion. Do not claim unclaimed checks passed until recorded in [PROGRESS](../PROGRESS.md) or a linked evidence file. Deployment procedure, variable names and rollback are owned by [DEPLOYMENT.md](../DEPLOYMENT.md); execution order and gates by the [S-13 Vercel plan](../plans/s13-vercel-hobby.md).

## Options considered

- **Cloudflare Workers Free optimization / OpenNext.** Rejected: the 10 ms Free CPU limit failed on public and authenticated SSR flows and no bounded in-contract optimization plausibly meets it; OpenNext shares the Free plan limit. The owner declined Workers Paid and a Durable Object spike.
- **Workers Paid or Durable Objects.** Rejected by the owner's cost constraint; not selected.
- **Reduced scope on a free Workers plan.** Not selected; the owner chose Vercel Hobby to keep the S-13 product and Showcase scope.
- **Vercel Hobby + Supabase (chosen).** Fits a low-traffic personal/non-commercial portfolio showcase, keeps Supabase and the Next.js code unchanged, and avoids the Workers Free CPU cap. Accepted tradeoffs: Hobby is restricted to personal/non-commercial use, has daily-only best-effort cron rather than minute-level scheduling, and has no paid add-on fallback; the 10-minute demo sweep therefore needs an external scheduler and a separate demo deployment rather than a normal-production cron.

## Consequences

- S-13 docs and operator procedure move to Vercel Hobby with Git integration (production from `main`, previews from branches), region `fra1`, Supabase Supavisor transaction pooler port 6543 and `DATABASE_SSL_CA` retained; ADR-0031/0032 and the Cloudflare/vinext plan remain historical and are not edited.
- The Cloudflare/vinext config, worker entry and deploy workflow are discarded on this branch; the Cloudflare cron trigger and workers.dev/preview URLs are disabled while Worker/Hyperdrive/CA remain retained (not deleted; owner approval needed). Historical failed-gate evidence is preserved in PROGRESS and the historical plan.
- Normal production runs with `DEMO_ENABLED=0` and without the `*/10` demo cron. Demo cannot be enabled on normal production; it requires the separate demo Vercel project/deployment, demo env vars only, its own Supabase project and a configured external 10-minute scheduler calling protected `GET /api/cron/demo` with `Authorization: Bearer CRON_SECRET`.
- Measured hosted verification is recorded in PROGRESS (preview basic checks, production 45/45 smoke with tenant isolation/fixture cleanup/baseline restoration, owner manual Google sign-in, runtime logs/errors clean, Protection Bypass secret revoked). Write Server Actions/mutations, attachments/avatars/Storage/Realtime hosted proofs, programmatic OAuth exchange proof, demo lifecycle/scheduler and Cloudflare resource deletion remain unclaimed/pending owner approval.
- No schema or RLS change is introduced; `DIRECT_DATABASE_URL` stays migration-only and the direct upload transport ([ADR-0021](0021-authenticated-direct-attachment-upload.md)) remains unchanged.

## References

[SPEC §3](../SPEC.md#3-technology-baseline),
[SPEC §5](../SPEC.md#5-identity-sessions-and-authentication),
[SPEC §12](../SPEC.md#12-storage-design--baseline--od-12-d2),
[SPEC §17](../SPEC.md#17-environment-and-deployment),
[SPEC §19](../SPEC.md#19-architecture-decision-records-required),
[SPEC §20](../SPEC.md#20-technical-spikes-and-release-gates),
[DEPLOYMENT](../DEPLOYMENT.md),
[ARCHITECTURE](../ARCHITECTURE.md),
[ROADMAP](../ROADMAP.md),
[PROGRESS](../PROGRESS.md),
[S-13 Vercel Hobby plan](../plans/s13-vercel-hobby.md),
[historical S-13 Cloudflare/vinext plan](../plans/s13-cloudflare-vinext.md),
[ADR-0031](0031-cloudflare-workers-vinext-hosting.md),
[ADR-0032](0032-github-actions-deployment-orchestrator.md),
[ADR-0021](0021-authenticated-direct-attachment-upload.md),
[ADR-0030](0030-showcase-sandbox-lifecycle.md)
