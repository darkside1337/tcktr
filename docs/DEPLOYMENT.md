# Deployment — Cloudflare Workers

This document owns the operator-facing deployment procedure, environment variable/secret names and rollback steps. Hosting decisions and limits belong to [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md), [ADR-0032](adr/0032-github-actions-deployment-orchestrator.md), [SPEC §17](SPEC.md#17-environment-and-deployment) and the [S-13 plan](plans/s13-cloudflare-vinext.md). Never commit secret values.

## Workers and origins

| Target       | Worker       | Origin                                        | Supabase project           | Hyperdrive                                                         |
| ------------ | ------------ | --------------------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| `production` | `tcktr`      | `https://tcktr.darkside1337.workers.dev`      | `mxkjvdiukaibfgsustwy`     | `9ef4823a21fc43fd90849ad9d52ad133` (`tcktr-normal`, eu-central-1)  |
| `demo`       | `tcktr-demo` | `https://tcktr-demo.darkside1337.workers.dev` | dedicated project, Phase 6 | Phase 6; `CLOUDFLARE_DEMO_HYPERDRIVE_ID` overrides the placeholder |

Both Workers use the Workers Free plan, `compatibilityDate: 2026-12-28`, `nodejs_compat`, workers.dev routing, targeted placement `{ mode: "targeted", region: "aws:eu-central-1" }`, the normal daily cron `0 3 * * *`, and (demo only) the `*/10 * * * *` demo cron. Observability is enabled with redacted query strings, logs sampled at 10% (`invocationLogs: false`), traces at 5%, Issues enabled and source maps uploaded from the Vite build. Scheduled handlers are not affected by placement; direct `scheduled()` dispatch remains the v1 choice, but it is unverified for CPU: the Phase 5 gate measured only the HTTP cron dispatcher routes, not a direct `scheduled()` trigger. The first production deploy of `tcktr` (version `17efaf10-9fa1-4039-b507-dca24c1714f5`, deployment `7cb4f106-ec9f-4823-a523-156d53b226f2`) succeeded on 2026-12-28; the Free-plan CPU gate failed and S-13 is stopped pending an owner decision (see [PROGRESS](PROGRESS.md)).

## GitHub environments and configuration

`.github/workflows/deploy.yml` runs only on `workflow_dispatch` initially. Its CI job calls `.github/workflows/ci.yml` with `force_heavy: true`, so the static, database and Full-gate jobs must pass even for a docs-only ref. Deployment jobs target the protected GitHub environments `production` and `demo`; both require reviewer approval (`darkside1337`). The first hosted deploy was `production` via `workflow_dispatch` run 52362068989 on 2026-12-28 (protected `production` environment approved); `demo` remains gated on the normal Worker CPU gate. Push-to-`main` auto-deploy for the normal Worker is **NOT enabled** because the Free-plan CPU gate failed (Error 1102; see [PROGRESS](PROGRESS.md)); never upgrade to a paid plan.

### Environment variables (public/build-time)

Set as environment **variables** on `production` (already configured) and later on `demo`:

| Variable                               | `production` value                         | `demo` value                                                                 |
| -------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | `https://mxkjvdiukaibfgsustwy.supabase.co` | Phase 6 demo project URL                                                     |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | normal project publishable key             | Phase 6 demo publishable key                                                 |
| `NEXT_PUBLIC_APP_URL`                  | `https://tcktr.darkside1337.workers.dev`   | `https://tcktr-demo.darkside1337.workers.dev`                                |
| `DEMO_SIGN_IN_URL`                     | not needed (`DEMO_ENABLED=0`)              | normal-app origin/login, e.g. `https://tcktr.darkside1337.workers.dev/login` |
| `CLOUDFLARE_DEMO_HYPERDRIVE_ID`        | not needed                                 | Phase 6 demo Hyperdrive ID (required for demo deploy; overrides placeholder) |

### Environment secrets (runtime/CI only)

| Secret                  | Purpose                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | least-privilege deploy token (`Workers: Admin`, `Account Settings: Read` for new Workers) |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID                                                                     |
| `SUPABASE_SECRET_KEY`   | Worker runtime secret (`bindings.secret()`)                                               |
| `CRON_SECRET`           | Worker runtime secret used by `scheduled()`/cron routes                                   |

`production` has all four secrets. `demo` currently has only the two Cloudflare values; its Supabase secrets and `CRON_SECRET` are set when the dedicated demo project is provisioned in Phase 6. The token is scoped to this account and is not committed. `.env.local` may hold `CLOUDFLARE_DEPLOY_API_TOKEN` (local deploy token under a non-resolving name so local `cf` OAuth is not overridden) and `SUPABASE_SECRET_KEY` for local operator work only.

## Build and deploy flow

The normal production build uses mode `production`; the demo build uses mode `demo`. `NEXT_PUBLIC_*` values and `DEMO_SIGN_IN_URL` are baked into each build, so the two Workers are always built in separate jobs with environment-scoped values.

- **First deploy of a new Worker (`first_deploy: true`):** builds with `pnpm exec vite build --mode <mode>`, writes declared runtime secrets to a temporary JSON file from GitHub environment secrets, then runs `pnpm exec cf deploy --prebuilt --mode <mode> --secrets-file "$RUNNER_TEMP/worker-secrets.env"` and removes the file. This is the documented first-deploy secrets flow required by `bindings.secret()`; the vinext wrapper does not expose `--secrets-file`.
- **Subsequent deploys (`first_deploy: false`):** runs the generated vinext wrapper `pnpm exec vinext-cloudflare deploy --env <mode>`. The build output carries the declared secret bindings and `cf deploy` keeps existing secret values (`keepSecrets`); no secret values are printed or committed.
- The deploy jobs run `pnpm exec cf workers types` before building, matching the `build` script's Worker-type generation requirement.

Trigger from the GitHub Actions UI (**Deploy** → **Run workflow**) or, once the workflow is on the default branch:

```bash
gh workflow run deploy.yml --ref main -f target=production -f first_deploy=true
```

Approve the waiting `production` (or `demo`) environment job in GitHub before it deploys. The first normal production deploy ran via run 52362068989 on 2026-12-28; the Phase 5 Free-plan CPU gate failed and S-13 is stopped pending owner decision (see [PROGRESS](PROGRESS.md)). No demo deploy has run.

### Local validation (no deploy)

```bash
NEXT_PUBLIC_APP_URL=https://tcktr.darkside1337.workers.dev DEMO_ENABLED=0 \
  pnpm exec vite build --mode production
pnpm exec cf deploy --prebuilt --mode production --dry-run
```

For demo mode use `--mode demo`, `NEXT_PUBLIC_APP_URL=https://tcktr-demo.darkside1337.workers.dev`, `DEMO_ENABLED=1`, and a hosted absolute `DEMO_SIGN_IN_URL` on the normal origin. Never use `pnpm run build:vinext -- --mode demo`: pnpm passes the extra `--` through to Vite, which leaves the build in production mode.

`cf` locally uses the authenticated OAuth profile or `CLOUDFLARE_API_TOKEN`; CI uses the environment-scoped token. `cf deploy --prebuilt` validates without credentials via `--dry-run`.

## Rollback

Worker version/deployment rollback is independent for `tcktr` and `tcktr-demo`; database migrations are independent per Supabase project.

1. List deployments and identify the previous version (newest deployment first):
   ```bash
   pnpm exec cf workers deployments list --worker tcktr --per-page 10
   pnpm exec cf workers versions list --worker tcktr
   ```
2. Point 100% of traffic at the previous version (this creates a new deployment; it does not rewrite history):
   ```bash
   pnpm exec cf workers deployments create --worker tcktr --strategy percentage \
     --versions '[{"version_id":"<previous-version-id>","percentage":100}]'
   ```
   Rollback can be refused if secrets or binding resources changed; review the Cloudflare error and do not bypass deployment checks without recording why. For the demo Worker use `--worker tcktr-demo`.
3. Database rollback: Drizzle migrations are forward-only and Workers never run DDL. Before applying a migration to a hosted project, take/confirm a Supabase backup or dump for that project. Roll back by restoring that project's backup or applying a reviewed compensating migration through `drizzle-kit migrate` with that project's `DIRECT_DATABASE_URL`; do not attempt to undo a migration by rolling back Worker code. Record the project/version restored and re-run the schema gate/Data API/Worker-path checks afterward.

Secret rotation is separate from code rollback: update the GitHub environment secret, then either redeploy with `first_deploy: true` (uploads the secrets file) or update the Worker with `cf workers secrets update`/`bulk-edit` using the documented secrets flow; never put values in config or logs.
