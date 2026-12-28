# Deployment — Vercel Hobby

This document owns the operator-facing deployment procedure, environment variable/secret names and rollback steps. Hosting decisions and limits belong to [ADR-0033](adr/0033-vercel-hobby-hosting.md) (superseding [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md) and [ADR-0032](adr/0032-github-actions-deployment-orchestrator.md)), the demo-on-existing-project departure to [ADR-0034](adr/0034-demo-on-existing-project.md), [SPEC §17](SPEC.md#17-environment-and-deployment) and the [S-13 Vercel Hobby plan](plans/s13-vercel-hobby.md). Historical Cloudflare phases and failed Free-plan CPU evidence remain in [PROGRESS](PROGRESS.md) and the [historical plan](plans/s13-cloudflare-vinext.md). Never commit secret values.

## Vercel projects and origins

| Target      | Vercel project / deployment                                                                | Origin                            | Supabase project                         | Region             |
| ----------- | ------------------------------------------------------------------------------------------ | --------------------------------- | ---------------------------------------- | ------------------ |
| Production  | Vercel project `tcktr` (team `darkside1337s-projects`), Git production branch `main`       | `https://tcktr.vercel.app`        | `mxkjvdiukaibfgsustwy` (`eu-central-1`)  | `fra1` (Frankfurt) |
| Preview     | branch deployments from Git integration                                                    | per-deployment Vercel preview URL | `mxkjvdiukaibfgsustwy`                   | `fra1` (Frankfurt) |
| Demo (same) | production deployment of the same Vercel project `tcktr`, `DEMO_ENABLED=1` production only | `https://tcktr.vercel.app`        | `mxkjvdiukaibfgsustwy` (shared database) | `fra1` (Frankfurt) |

Normal production is a low-traffic personal/non-commercial portfolio showcase on the Vercel **Hobby** plan; no paid plan, add-on, Workers Paid or Durable Object spike is approved. The Vercel project `tcktr` was created under team `darkside1337s-projects`, with production and preview env vars configured; Git integration deploys production from `main` and creates previews from branches; function region `fra1` matches Supabase project `mxkjvdiukaibfgsustwy`. `NEXT_PUBLIC_APP_URL` is exactly `https://tcktr.vercel.app`. **Demo runs on this existing Vercel project and existing Supabase database** ([ADR-0034](adr/0034-demo-on-existing-project.md), amending ADR-0030 decision 10 and ADR-0033 demo-separation constraints); no separate demo Vercel or Supabase project is used, and previews stay `DEMO_ENABLED=0`. Hosted verification status and evidence are owned by [PROGRESS](PROGRESS.md): preview `dpl_8Cqc52PLtXc7dLjjQxaHPyKGJ6xm` passed basic checks; baseline production `dpl_2vBy33DcADGyrDTPgHEUiNEWgFns` from `main` `21ea3da` at `https://tcktr.vercel.app` (region `fra1`, public without Vercel Auth protection) passed 45/45 smoke checks; hosted demo on this shared project/database is verified from commit `1f24ed7` (demo-off/kill-switch 20/20, full demo 100/100, kill-switch 20/20, restored demo-on READY). The `DATABASE_URL` port 6543 transaction-pooler path was re-applied and verified via DB-backed cron; remaining unclaimed proofs are listed in [PROGRESS](PROGRESS.md).

## Preview and production workflow

1. **Preview first:** push/use a branch so Vercel Git integration creates a preview deployment with preview-scoped env vars (`DEMO_ENABLED=0`, `DEMO_UPLOADS_ENABLED=0`). Run the preview smoke, database-path/tenant-isolation/fixture-cleanup checks and representative authenticated flows; record results. Preview must not share demo state or replace production Auth URLs.
2. **Production:** merge to `main` (or trigger the Git-connected production deployment) after preview gates pass. Confirm the deployment is assigned `https://tcktr.vercel.app` and uses `fra1`.
3. `NEXT_PUBLIC_*` values, including `NEXT_PUBLIC_APP_URL`, are inlined at build time; change the Vercel environment variable and redeploy rather than expecting a runtime change.
4. Vercel project environment variables are environment-scoped. Production and preview share the existing Vercel project, Supabase project and `CRON_SECRET`, but each scope keeps its own values: preview keeps `DEMO_ENABLED=0`, may set `I18N_ARABIC_ENABLED=1` for preview exercise, and uses its per-deployment preview origin/URL; production sets `DEMO_ENABLED=1`, leaves `DEMO_SIGN_IN_URL` unset and sets `DEMO_UPLOADS_ENABLED=0` per [ADR-0034](adr/0034-demo-on-existing-project.md). See the environment table for all values.

## Supabase Auth URLs

The shared Supabase project (`mxkjvdiukaibfgsustwy`) Auth is configured: **Site URL** `https://tcktr.vercel.app` and redirect URLs for production `/auth/callback`, localhost callbacks and the preview wildcard; only those two Auth settings were changed (diff zero updates during deploy). Add any further callback URL only when needed and never replace the production Site URL with a preview origin. Demo uses the same project and Auth URLs ([ADR-0034](adr/0034-demo-on-existing-project.md)). The owner confirmed real Google sign-in manually at `https://tcktr.vercel.app`; a programmatic OAuth exchange proof remains unclaimed.

## Environment variables (names only; values are not committed)

These are configured as Vercel project environment variables for the normal project (`Production` and `Preview` scopes); names only, values are not committed. Demo on production shares the existing project and database per [ADR-0034](adr/0034-demo-on-existing-project.md); preview keeps `DEMO_ENABLED=0`.

| Variable                               | Production baseline (and preview)                                                                                                      | Production with demo on (ADR-0034)                                                    |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | `https://mxkjvdiukaibfgsustwy.supabase.co`                                                                                             | same shared Supabase project URL                                                      |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | normal project publishable key (client-safe)                                                                                           | same publishable key                                                                  |
| `NEXT_PUBLIC_APP_URL`                  | `https://tcktr.vercel.app` (exact production origin; previews use their match/validation per preview scope)                            | `https://tcktr.vercel.app`                                                            |
| `DATABASE_URL`                         | Supabase Supavisor **transaction pooler on port `6543`** with restricted `tcktr_login` role (transaction mode, no prepared statements) | same Supavisor transaction pooler port `6543` path                                    |
| `DATABASE_SSL_CA`                      | base64-encoded Supabase CA bundle; **kept** and required for non-loopback hosts (never weakened)                                       | same CA                                                                               |
| `SUPABASE_SECRET_KEY`                  | server-only secret key (never `NEXT_PUBLIC_*`)                                                                                         | same server-only secret key                                                           |
| `CRON_SECRET`                          | single shared bearer secret for `/api/cron/attachments` and `/api/cron/demo`                                                           | same shared secret; bound on Cloudflare Worker `tcktr-demo-cron` (same rotated value) |
| `DEMO_ENABLED`                         | `0` on preview (production baseline before demo-on deploy)                                                                             | `1` on production only                                                                |
| `DEMO_UPLOADS_ENABLED`                 | `0`                                                                                                                                    | `0` (refuses attachments and avatar uploads globally, including real organisations)   |
| `DEMO_SIGN_IN_URL`                     | not set/ignored while `DEMO_ENABLED=0`                                                                                                 | unset (hides lobby Sign in link; owner navigates to `/login` directly)                |
| `I18N_ARABIC_ENABLED`                  | `0` on production until M5; preview may use `1` for preview exercise                                                                   | `0` until M5                                                                          |

Migration-only (local/CI, not a Vercel runtime value): `DIRECT_DATABASE_URL` uses the Supabase direct connection for `drizzle-kit migrate`; runtime request traffic uses the Supavisor transaction pooler on port 6543. No schema or RLS changes are part of the Vercel move. `.env.local` may hold local operator values only and must stay gitignored. Never print secret values in logs, CI or docs.

## Cron, Hobby limits and demo scheduling

- **Hobby limits and tradeoffs:** Vercel Hobby is for personal/non-commercial use and allows only daily cron scheduling (best-effort, no second-level guarantee); no paid plan or add-on is approved. This fits the daily attachment cleanup and low-traffic showcase but cannot run the 10-minute demo sweep as a Vercel cron on normal production.
- **Attachments cleanup:** `/api/cron/attachments` remains scheduled daily `0 3 * * *` (UTC) in `vercel.json`, protected by `Authorization: Bearer CRON_SECRET`.
- **Demo cron is external:** the `*/10 * * * *` `/api/cron/demo` entry has been removed from `vercel.json`; demo uses the deployed Cloudflare Worker `tcktr-demo-cron` described below, not a Vercel cron.
- One `CRON_SECRET` protects both cron routes. Rotating it requires updating the Vercel production env var, redeploying, and updating the Cloudflare `tcktr-demo-cron` Worker secret in the same change.

## Demo on the existing project (ADR-0034)

- **Shared project and database:** the Showcase demo runs on the existing Vercel project `tcktr` at `https://tcktr.vercel.app` and existing Supabase project `mxkjvdiukaibfgsustwy`; no separate demo project or database is used. Production sets `DEMO_ENABLED=1`, leaves `DEMO_SIGN_IN_URL` unset and sets `DEMO_UPLOADS_ENABLED=0`; preview keeps `DEMO_ENABLED=0`. Hosted data is the owner's test data.
- **Scheduler:** Cloudflare scheduled Worker `tcktr-demo-cron` (version `c6eae37b-d595-4e3d-b553-170afad43728`, Free account, workers.dev/previews disabled) with trigger `*/10 * * * *` calls `GET https://tcktr.vercel.app/api/cron/demo` with `Authorization: Bearer CRON_SECRET`, binding `CRON_SECRET` as a Worker secret (never committed or printed; the same rotated value is set on Vercel production and preview). The schedule is verified; scheduled invocation verified (observability live tail: 2026-12-28T21:30:02Z, scheduledTime 1798493401, event cron-demo status 200, outcome ok, wallTimeMs 653, cpuTimeMs 0, stateless). Non-2xx responses are logged. The route keeps its blank-401-without-secret, bounded and idempotent sweep contract.
- **Verification (2026-12-28):** from `main` `1f24ed7`: demo-off deploy `dpl_3MUtXodxwEAuDNxiaDKzbxnrzY3G` passed demo-off/kill-switch checks 20/20; production-only `DEMO_ENABLED=1` deploy `dpl_5hwHjAdSUm5R7qZd2NxRbAQvwhhh` passed hosted full demo smoke 100/100; kill-switch deploy `dpl_CEpFVdMSNZmS1JHG8jdCsozmcou6` passed 20/20; restored demo-on deploy `dpl_9EK9FeaikKmiHkDAxLn5e2kRL7Jt` is READY with `/` 200 lobby, `/login` 200, callback 307, owner baseline exact and demo tables zero. Full evidence is in [PROGRESS](PROGRESS.md).
- **Lazy sweep fallback:** the bounded lazy sweep at demo start/switch/reset remains the fallback if the scheduler fails or misses a run; failed purges keep their resumable snapshot and are retried by the next sweep or lazy pass.
- **Kill switch:** set `DEMO_ENABLED=0` (production) and redeploy. `/` returns to the normal redirect, demo routes return 404, and attachment/avatar upload handling returns to normal. The scheduler may remain while demo is off or its trigger can be removed.
- **Accepted risks (owned by [ADR-0034](adr/0034-demo-on-existing-project.md)):** while demo is on, normal `/` serves the Showcase lobby; unset `DEMO_SIGN_IN_URL` hides the lobby Sign in link (use `/login` directly); demo start/switch overwrites the shared Supabase `sb-*` session cookie and Exit clears `sb-*` cookies, logging the owner out; shared Auth/database/Storage/purge blast radius (purge is scoped to deterministic `@demo.invalid` users and snapshot organisations/storage paths); uploads are disabled globally, including real organisations; known bounded purge race; no real emails; no CAPTCHA (per-IP header parsing improved but not a guarantee outside Vercel/trusted proxies).

## Cloudflare retirement

The Cloudflare/vinext configuration, worker entry and `.github/workflows/deploy.yml` are discarded on the S-13 Vercel branch. Historical records remain in [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md), [ADR-0032](adr/0032-github-actions-deployment-orchestrator.md), [the historical plan](plans/s13-cloudflare-vinext.md) and [PROGRESS](PROGRESS.md).

The Cloudflare `tcktr` cron trigger and its workers.dev/preview URLs are disabled (cron list empty and URLs disabled verified pre-deploy). Worker `tcktr`, Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` and CA remain retained and are not deleted (owner approval needed); retire them only with owner approval and record what was removed. The `tcktr-demo-cron` scheduler Worker ([ADR-0034](adr/0034-demo-on-existing-project.md), version `c6eae37b-d595-4e3d-b553-170afad43728`) is separate from legacy retirement and remains active while demo uses it; scheduled invocation verified (observability live tail: 2026-12-28T21:30:02Z, scheduledTime 1798493401, event cron-demo status 200, outcome ok, wallTimeMs 653, cpuTimeMs 0, stateless).

## Local validation (no deploy)

```bash
NEXT_PUBLIC_APP_URL=https://tcktr.vercel.app DEMO_ENABLED=0 pnpm run build
pnpm run verify
```

Run database checks with the migration-only `DIRECT_DATABASE_URL`; request-path verification uses the pooler host/port 6543 and `DATABASE_SSL_CA` in the hosted preview/production environment. Local validation does not replace hosted verification; hosted evidence is recorded in [PROGRESS](PROGRESS.md).

## Rollback

Vercel deployments and database migrations are independent per project/environment.

1. **Application rollback:** in the Vercel project, promote/roll back to the previous production deployment (or revert the commit on `main` and redeploy through Git integration). Confirm `https://tcktr.vercel.app` serves the rolled-back deployment. Demo shares this project and database; use `DEMO_ENABLED=0` plus a redeploy to disable demo separately from application rollback. Record the deployment/commit restored.
2. **Database rollback:** Drizzle migrations are forward-only. Before applying a migration to a hosted project, take/confirm a Supabase backup or dump for that project. Roll back by restoring that project's backup or applying a reviewed compensating migration through `drizzle-kit migrate` with that project's `DIRECT_DATABASE_URL`; do not attempt to undo a migration by rolling back application code. Record the project/version restored and re-run the schema gate/Data API/hosted-path checks afterward.
3. **Secret rotation:** update the Vercel project environment variable(s), redeploy; rotate the Cloudflare `tcktr-demo-cron` Worker `CRON_SECRET` in the same change. Never put values in config or logs.
4. **Cloudflare fallback boundary:** the retained Worker/Hyperdrive remain only pending owner-approved retirement; once retired, use Vercel deployment rollback, not Cloudflare, as the rollback path.
