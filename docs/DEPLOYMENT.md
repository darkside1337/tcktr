# Deployment — Vercel Hobby

This document owns the operator-facing deployment procedure, environment variable/secret names and rollback steps. Hosting decisions and limits belong to [ADR-0033](adr/0033-vercel-hobby-hosting.md) (superseding [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md) and [ADR-0032](adr/0032-github-actions-deployment-orchestrator.md)), [SPEC §17](SPEC.md#17-environment-and-deployment) and the [S-13 Vercel Hobby plan](plans/s13-vercel-hobby.md). Historical Cloudflare phases and failed Free-plan CPU evidence remain in [PROGRESS](PROGRESS.md) and the [historical plan](plans/s13-cloudflare-vinext.md). Never commit secret values.

## Vercel projects and origins

| Target     | Vercel project / deployment                                                          | Origin                                                       | Supabase project                                                        | Region             |
| ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------ |
| Production | Vercel project `tcktr` (team `darkside1337s-projects`), Git production branch `main` | `https://tcktr.vercel.app`                                   | `mxkjvdiukaibfgsustwy` (`eu-central-1`)                                 | `fra1` (Frankfurt) |
| Preview    | branch deployments from Git integration                                              | per-deployment Vercel preview URL                            | normal project (`mxkjvdiukaibfgsustwy`)                                 | `fra1` (Frankfurt) |
| Demo       | separate Vercel project/deployment, demo env vars only                               | dedicated demo origin (derived from the demo Vercel project) | dedicated demo Supabase project (separate project, not yet provisioned) | `fra1` (Frankfurt) |

Normal production is a low-traffic personal/non-commercial portfolio showcase on the Vercel **Hobby** plan; no paid plan, add-on, Workers Paid or Durable Object spike is approved. The Vercel project `tcktr` was created under team `darkside1337s-projects`, with production and preview env vars configured; Git integration deploys production from `main` and creates previews from branches; function region `fra1` matches Supabase project `mxkjvdiukaibfgsustwy`. `NEXT_PUBLIC_APP_URL` is exactly `https://tcktr.vercel.app`. Demo is never enabled on the normal production project. Hosted verification status and evidence are owned by [PROGRESS](PROGRESS.md): preview `dpl_8Cqc52PLtXc7dLjjQxaHPyKGJ6xm` passed basic checks; production `dpl_2vBy33DcADGyrDTPgHEUiNEWgFns` from `main` `21ea3da` is live at `https://tcktr.vercel.app` (region `fra1`, public without Vercel Auth protection) and passed 45/45 smoke checks. The `DATABASE_URL` port 6543 transaction-pooler path was re-applied and verified via DB-backed cron; remaining unclaimed proofs are listed in [PROGRESS](PROGRESS.md).

## Preview and production workflow

1. **Preview first:** push/use a branch so Vercel Git integration creates a preview deployment with preview-scoped env vars (`DEMO_ENABLED=0`, `DEMO_UPLOADS_ENABLED=0`). Run the preview smoke, database-path/tenant-isolation/fixture-cleanup checks and representative authenticated flows; record results. Preview must not share demo state or replace production Auth URLs.
2. **Production:** merge to `main` (or trigger the Git-connected production deployment) after preview gates pass. Confirm the deployment is assigned `https://tcktr.vercel.app` and uses `fra1`.
3. `NEXT_PUBLIC_*` values, including `NEXT_PUBLIC_APP_URL`, are inlined at build time; change the Vercel environment variable and redeploy rather than expecting a runtime change.
4. Vercel project environment variables are environment-scoped; demo env vars belong only to the separate demo Vercel project/deployment. Never reuse normal production secrets or the normal Supabase project for demo.

## Supabase Auth URLs

The normal Supabase project (`mxkjvdiukaibfgsustwy`) Auth is configured: **Site URL** `https://tcktr.vercel.app` and redirect URLs for production `/auth/callback`, localhost callbacks and the preview wildcard; only those two Auth settings were changed (diff zero updates during deploy). Add any further callback URL only when needed and never replace the production Site URL with a preview origin. The dedicated demo Supabase project uses its own demo-origin URLs. The owner confirmed real Google sign-in manually at `https://tcktr.vercel.app`; a programmatic OAuth exchange proof remains unclaimed.

## Environment variables (names only; values are not committed)

These are configured as Vercel project environment variables for the normal project (`Production` and `Preview` scopes); names only, values are not committed:

| Variable                               | `production` / `preview`                                                                                                               | `demo` (separate project only)                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`             | `https://mxkjvdiukaibfgsustwy.supabase.co`                                                                                             | dedicated demo Supabase project URL                                                  |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | normal project publishable key (client-safe)                                                                                           | demo project publishable key                                                         |
| `NEXT_PUBLIC_APP_URL`                  | `https://tcktr.vercel.app` (exact production origin; previews use their match/validation per preview scope)                            | dedicated demo origin                                                                |
| `DATABASE_URL`                         | Supabase Supavisor **transaction pooler on port `6543`** with restricted `tcktr_login` role (transaction mode, no prepared statements) | demo project Supavisor transaction pooler port `6543`                                |
| `DATABASE_SSL_CA`                      | base64-encoded Supabase CA bundle; **kept** and required for non-loopback hosts (never weakened)                                       | demo project CA                                                                      |
| `SUPABASE_SECRET_KEY`                  | server-only secret key (never `NEXT_PUBLIC_*`)                                                                                         | demo project secret key                                                              |
| `CRON_SECRET`                          | single shared bearer secret for `/api/cron/attachments` and `/api/cron/demo`                                                           | same bearer contract on the demo project (one `CRON_SECRET`)                         |
| `DEMO_ENABLED`                         | `0` on normal production (and preview)                                                                                                 | `1` only on the separate demo deployment, after the external scheduler is configured |
| `DEMO_UPLOADS_ENABLED`                 | `0`                                                                                                                                    | `0` unless a controlled hosted upload proof needs it                                 |
| `DEMO_SIGN_IN_URL`                     | not set/ignored while `DEMO_ENABLED=0`                                                                                                 | `https://tcktr.vercel.app/login`                                                     |
| `I18N_ARABIC_ENABLED`                  | `0` on production until M5; preview may use `1` for preview exercise                                                                   | `0` unless explicitly approved                                                       |

Migration-only (local/CI, not a Vercel runtime value): `DIRECT_DATABASE_URL` uses the Supabase direct connection for `drizzle-kit migrate`; runtime request traffic uses the Supavisor transaction pooler on port 6543. No schema or RLS changes are part of the Vercel move. `.env.local` may hold local operator values only and must stay gitignored. Never print secret values in logs, CI or docs.

## Cron, Hobby limits and demo scheduling

- **Hobby limits and tradeoffs:** Vercel Hobby is for personal/non-commercial use and allows only daily cron scheduling (best-effort, no second-level guarantee); no paid plan or add-on is approved. This fits the daily attachment cleanup and low-traffic showcase but cannot run the 10-minute demo sweep as a Vercel cron on normal production.
- **Attachments cleanup:** `/api/cron/attachments` remains scheduled daily `0 3 * * *` (UTC) in `vercel.json`, protected by `Authorization: Bearer CRON_SECRET`.
- **Normal production demo cron removed:** the `*/10 * * * *` `/api/cron/demo` entry has been removed from `vercel.json`; normal production keeps `DEMO_ENABLED=0` and has no demo scheduled job.
- **Demo scheduling:** before enabling demo (`DEMO_ENABLED=1` on the separate demo Vercel project/deployment with demo env vars only and its own Supabase project), configure an **external scheduler every 10 minutes** to call the protected `GET /api/cron/demo` route on the demo origin with `Authorization: Bearer CRON_SECRET`. No external scheduler is configured yet; without it the demo sweep does not run and demo remains disabled/unclaimed. Keep the route's blank-401-without-secret and idempotent sweep contracts.
- One `CRON_SECRET` protects both cron routes. Rotating it requires updating the Vercel env var, redeploying, and updating the external demo scheduler in the same change.

## Cloudflare retirement

The Cloudflare/vinext configuration, worker entry and `.github/workflows/deploy.yml` are discarded on the S-13 Vercel branch. Historical records remain in [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md), [ADR-0032](adr/0032-github-actions-deployment-orchestrator.md), [the historical plan](plans/s13-cloudflare-vinext.md) and [PROGRESS](PROGRESS.md).

The Cloudflare `tcktr` cron trigger and its workers.dev/preview URLs are disabled (cron list empty and URLs disabled verified pre-deploy). Worker `tcktr`, Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` and CA remain retained and are not deleted (owner approval needed); retire them only with owner approval and record what was removed.

## Local validation (no deploy)

```bash
NEXT_PUBLIC_APP_URL=https://tcktr.vercel.app DEMO_ENABLED=0 pnpm run build
pnpm run verify
```

Run database checks with the migration-only `DIRECT_DATABASE_URL`; request-path verification uses the pooler host/port 6543 and `DATABASE_SSL_CA` in the hosted preview/production environment. Local validation does not replace hosted verification; hosted evidence is recorded in [PROGRESS](PROGRESS.md).

## Rollback

Vercel deployments and database migrations are independent per project/environment.

1. **Application rollback:** in the Vercel project, promote/roll back to the previous production deployment (or revert the commit on `main` and redeploy through Git integration). Confirm `https://tcktr.vercel.app` serves the rolled-back deployment. Demo rolls back independently in its own Vercel project. Record the deployment/commit restored.
2. **Database rollback:** Drizzle migrations are forward-only. Before applying a migration to a hosted project, take/confirm a Supabase backup or dump for that project. Roll back by restoring that project's backup or applying a reviewed compensating migration through `drizzle-kit migrate` with that project's `DIRECT_DATABASE_URL`; do not attempt to undo a migration by rolling back application code. Record the project/version restored and re-run the schema gate/Data API/hosted-path checks afterward.
3. **Secret rotation:** update the Vercel project environment variable(s), redeploy; rotate the external demo scheduler's `CRON_SECRET` in sync when it exists. Never put values in config or logs.
4. **Cloudflare fallback boundary:** the retained Worker/Hyperdrive remain only pending owner-approved retirement; once retired, use Vercel deployment rollback, not Cloudflare, as the rollback path.
