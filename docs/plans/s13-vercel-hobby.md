# S-13 — Portfolio release with Vercel Hobby + Supabase

**Status:** Approved by the owner on 2026-12-28; Phase 0 docs and Phase 1 configuration cleanup/local verification are complete on `main` at `21ea3da` (migration commit `1f35941` from `b66fc3d`; docs verification update uncommitted). Local gates passed: Prettier, typecheck, lint, unit (199 files/2228 tests), integration (69 files/789 tests), generated-files check and `next build`; parent `pnpm run verify` passed 268 files/3017 tests; fresh review clean after the docs fix. **Hosted verification is recorded in [PROGRESS](../PROGRESS.md): preview `dpl_8Cqc52PLtXc7dLjjQxaHPyKGJ6xm` passed basic checks; production deployed from `main` at `21ea3da` to `https://tcktr.vercel.app` as `dpl_2vBy33DcADGyrDTPgHEUiNEWgFns` (target production, region `fra1`, public without Vercel Auth protection), production smoke passed 45/45 checks, and the owner confirmed manual Google sign-in at production.** This plan supersedes the historical [Cloudflare Workers + vinext plan](s13-cloudflare-vinext.md) and is owned by [ADR-0033](../adr/0033-vercel-hobby-hosting.md) (superseding [ADR-0031](../adr/0031-cloudflare-workers-vinext-hosting.md) and [ADR-0032](../adr/0032-github-actions-deployment-orchestrator.md)). The historical Phase 5 Free-plan CPU gate failed; the Cloudflare/vinext config, worker entry and deploy workflow are discarded on this branch. **Unclaimed: write Server Actions/mutations, attachments/avatars/Storage/Realtime hosted proofs, programmatic real OAuth exchange proof (manual owner sign-in only), demo lifecycle/scheduler (demo off, no external scheduler configured), Cloudflare resource deletion (Worker/Hyperdrive/CA retained pending owner approval), and Phase 7 artifacts/pilot/public enablement.**

**Owner decisions (2026-12-28):**

1. Hosting is **Vercel Hobby + Supabase** for a low-traffic personal/non-commercial portfolio showcase; exact production domain `https://tcktr.vercel.app`; project `tcktr` under team `darkside1337s-projects`; no Workers Paid, paid add-on or Durable Object spike. Hobby's non-commercial restriction and daily-only best-effort cron are accepted tradeoffs.
2. Vercel Git integration deploys production from `main` and previews from branches; function region `fra1` (Frankfurt, `eu-central-1`) matches Supabase project `mxkjvdiukaibfgsustwy`; production and preview env vars are configured.
3. Normal production currently uses `DEMO_ENABLED=0`, the `*/10 * * * *` demo cron is removed, and no external scheduler is configured yet. Before enabling demo, provision a separate demo Vercel project/deployment with demo env vars only and an external scheduler every 10 minutes calling protected `GET /api/cron/demo` with `Authorization: Bearer CRON_SECRET`.
4. Attachment cleanup stays daily at `0 3 * * *`; one `CRON_SECRET`; `DATABASE_SSL_CA` kept; `DATABASE_URL` uses the Supabase Supavisor transaction pooler on port 6543 (re-applied and verified via DB-backed cron); no schema or RLS changes.
5. The Cloudflare `tcktr` cron trigger and workers.dev/preview URLs are disabled; Worker `tcktr`, Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` and CA are retained and not deleted (owner approval needed). The Cloudflare/vinext config, worker entry and deploy workflow are discarded on this branch; historical evidence remains in the superseded ADRs, historical plan, [spikes/A2.md](../spikes/A2.md) and [PROGRESS](../PROGRESS.md).

## 1. Scope and non-goals

**In scope:** Vercel Hobby normal deployment at `https://tcktr.vercel.app`; Git-integrated production/preview workflow; Supabase Supavisor transaction pooler port 6543 with CA retained; daily attachments cron; cleanup of discarded Cloudflare/vinext config, worker and deploy workflow and removal of the normal-project `*/10` demo cron; hosted Vercel preview-first verification (smoke, database path/tenant isolation/fixture cleanup, owner Google OAuth at production, hosted Storage/Realtime/avatar/write-action proofs); dedicated demo Vercel project/deployment + demo Supabase + external 10-minute scheduler before enabling demo; Phase 7 README/architecture/ERD/screenshots/video/clean-clone/pilot/public enablement.

**Not in scope:** schema/RLS changes, new privileged operations, a new secret beyond the existing names, direct-upload transport changes (ADR-0021), enabling Arabic in production before M5, enabling `DEMO_ENABLED=1` on normal production, any paid plan/add-on/overage, Workers Paid, a Durable Object spike, product features, or creating the root README in this docs phase (Phase 7 owns it).

## 2. Target architecture and topology

```mermaid
flowchart LR
  U[Browser]
  VN[Normal Vercel Hobby project: https://tcktr.vercel.app, fra1]
  VD[Separate demo Vercel project/deployment: demo env vars only]
  CR[Vercel Cron: attachments daily]
  EX[External scheduler every 10 min: GET /api/cron/demo with Bearer CRON_SECRET]
  SN[(Normal Supabase project mxkjvdiukaibfgsustwy)]
  SD[(Dedicated demo Supabase project)]
  U -->|HTTPS + session cookies| VN
  U -->|HTTPS + demo cookies| VD
  CR -->|Authorization Bearer CRON_SECRET| VN
  EX -->|Authorization Bearer CRON_SECRET| VD
  VN -->|Supavisor transaction pooler :6543 + TLS CA| SN
  VD -->|Supavisor transaction pooler :6543 + TLS CA| SD
  U -->|direct Storage + Realtime + Auth PKCE| SN
  U -->|direct Storage + Realtime + Auth PKCE| SD
```

- **Production:** Vercel project `tcktr` (team `darkside1337s-projects`), Git integration, production branch `main`, origin `https://tcktr.vercel.app`, function region `fra1`, Supabase project `mxkjvdiukaibfgsustwy` (`eu-central-1`), `NEXT_PUBLIC_APP_URL=https://tcktr.vercel.app`, production env vars configured.
- **Previews:** branch deployments from Git integration with preview-scoped env vars; previews never share demo state and keep `DEMO_ENABLED=0`. Preview verification runs first (Phase 2).
- **Demo:** a separate Vercel project/deployment with demo-only env vars and a dedicated Supabase project, provisioned only after the normal Vercel deployment is verified (Phase 6). The demo is never enabled on the normal production project.

## 3. Environment, configuration and retirement

Environment variable names and operator steps are owned by [SPEC §17](../SPEC.md#17-environment-and-deployment) and [DEPLOYMENT.md](../DEPLOYMENT.md); nothing in this plan restates secret values. `NEXT_PUBLIC_*` values are baked at build time and require a redeploy when changed.

- Vercel project `tcktr` (team `darkside1337s-projects`) has production and preview env vars configured: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`, `DATABASE_URL` (Supavisor transaction pooler port 6543), `DATABASE_SSL_CA`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `DEMO_ENABLED=0`, `DEMO_UPLOADS_ENABLED=0`, `I18N_ARABIC_ENABLED=0` on production (preview may use `I18N_ARABIC_ENABLED=1`); `DIRECT_DATABASE_URL` is migration-only. Demo env vars are set only on the demo project; `DEMO_SIGN_IN_URL` stays off/ignored on normal production and points to `https://tcktr.vercel.app/login` on demo.
- Hosted Supabase Auth is configured: **Site URL** `https://tcktr.vercel.app`, redirect URLs for production `/auth/callback`, localhost callbacks and the preview wildcard; only those two Auth settings changed (diff zero updates during deploy). The owner confirmed real Google sign-in manually at production; a programmatic OAuth exchange proof remains unclaimed.
- The Cloudflare/vinext configuration (`cloudflare.config.ts`, `vite.config.ts`), `worker/index.ts` and `.github/workflows/deploy.yml` are discarded on this branch. `vercel.json` keeps `/api/cron/attachments` at `0 3 * * *` and removes `/api/cron/demo` at `*/10 * * * *`. Keep `next dev`/`next build`, Vitest, Playwright, `db:gate` and existing CI checks working; never weaken them.
- The Cloudflare `tcktr` cron trigger and workers.dev/preview URLs are disabled. Worker `tcktr`, Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` and CA are retained and not deleted (owner approval needed); retire them only with owner approval and record what was removed. Historical Cloudflare evidence stays in the superseded ADRs/plan and PROGRESS.

## 4. Database path

No schema, RLS, role or privilege changes. `DATABASE_URL` uses the Supabase Supavisor **transaction pooler on port 6543** with the restricted `tcktr_login` role; the port 6543 path was re-applied and verified via DB-backed cron, and production DB-backed flows/tenant isolation passed smoke. `DIRECT_DATABASE_URL` stays migration-only on the direct endpoint. `DATABASE_SSL_CA` is kept and non-loopback TLS certificate/hostname verification must not be weakened. The existing `lib/db` transaction-local `SET LOCAL ROLE tcktr_app` and verified claims contract remains unchanged; `pg` is used in transaction mode (no prepared statements). The historical Hyperdrive proof in [spikes/A2.md](../spikes/A2.md) is not Vercel evidence.

## 5. Cron, demo scheduling and Hobby limits

- **Hobby limits and tradeoffs:** Vercel Hobby is limited to personal/non-commercial use, allows only daily best-effort cron (no second-level guarantee), and has no approved paid plan/add-on fallback. The daily cleanup fits; the 10-minute demo sweep cannot use normal-production Vercel cron and needs a separate demo project plus an external scheduler.
- `/api/cron/attachments` stays daily `0 3 * * *` (UTC) via Vercel Cron with `Authorization: Bearer CRON_SECRET`; this fits the Hobby daily cron cadence. One `CRON_SECRET` protects both routes.
- The normal production project has no demo cron: `/api/cron/demo` `*/10 * * * *` has been removed from `vercel.json`. The protected route stays in the app with blank-401 without the secret and its idempotent sweep contract.
- **Demo cannot be enabled yet.** Before `DEMO_ENABLED=1` on the separate demo Vercel project/deployment (with demo env vars only and a demo Supabase project), an external scheduler must be configured to call `GET /api/cron/demo` (the demo deployment origin) every 10 minutes with `Authorization: Bearer CRON_SECRET`. No external scheduler is configured yet; demo remains unclaimed until Phase 6.

## 6. Phases and exit criteria

### Phase 0 — Documentation and owner decision (this branch)

- Record [ADR-0033](../adr/0033-vercel-hobby-hosting.md), its ADR index row, SPEC §3/§5/§12/§17/§19/§20, DEPLOYMENT, PROGRESS, ARCHITECTURE, ROADMAP, this plan, the historical banners on the superseded plan and [spikes/A2.md](../spikes/A2.md). Preserve the failed Cloudflare Free-plan gate evidence historically.
- **Exit (met on branch):** touched docs pass Prettier; no code/config/test/root-README change in this docs phase; no unverified hosted Vercel claim.

### Phase 1 — Configuration cleanup and local verification

- The Cloudflare/vinext config, worker entry and deploy workflow are discarded; the `*/10` demo cron is removed from `vercel.json` while attachments remains daily `0 3 * * *`; Cloudflare-only tooling is removed only where no longer used (pins/dependencies handled by the implementation slice).
- Kept `next dev`/`next build`, Playwright/Vitest, `db:gate`/selftest, lint, typecheck and format green; confirmed no schema/RLS change; verified local production build with `NEXT_PUBLIC_APP_URL=https://tcktr.vercel.app` and `DEMO_ENABLED=0`. Local gates passed: Prettier, typecheck, lint, unit (199 files/2228 tests), integration (69 files/789 tests), generated-files check and `next build`.
- **Exit (met on branch):** local gates recorded; Cloudflare-specific deploy path discarded.

### Phase 2 — Vercel preview verification (first hosted gate; basic checks passed 2026-12-28)

- The Vercel project `tcktr` (team `darkside1337s-projects`) is created with Git integration, production branch `main` and production/preview env vars configured. Preview deployment `dpl_8Cqc52PLtXc7dLjjQxaHPyKGJ6xm` passed basic checks. Pre-deploy configuration confirmed all required production/preview env names set, `DEMO_ENABLED=0`, `DATABASE_URL` pooler port 6543 re-applied/verified via DB-backed cron, region `fra1`, Supabase Auth diff zero updates for `https://tcktr.vercel.app` + approved redirect URLs, and Cloudflare `tcktr` cron list empty with workers.dev/preview URLs disabled.
- Run preview smoke: `/` redirect, `/login`, `/design-system`, `/auth/callback` provider-error redirect, `/api/cron/attachments` and `/api/cron/demo` blank-401/200-with-secret, security headers/no-store, fonts/avatar path, and `pnpm run db:gate` against local only as before.
- Prove the hosted Vercel database path through its Supavisor transaction pooler port 6543 + `DATABASE_SSL_CA`: custom-role login, `tcktr_app` role and both claims, tenant isolation/no cross-tenant reads with a temporary fixture, timeouts/rollback, Data API closure and read-after-write freshness. Record results in PROGRESS/evidence.
- Exercise representative authenticated flows and Server Actions in preview. **Fixture cleanup:** remove temporary users/organisations/tickets/artifacts, restore the Supabase Auth user list to its original count, and remove temporary cookies/scripts; record the cleanup.
- **Exit (basic preview checks met):** preview deployment `dpl_8Cqc52PLtXc7dLjjQxaHPyKGJ6xm` passed basic checks; production verification recorded in Phase 3 and PROGRESS.

### Phase 3 — Production Vercel deployment and hosted verification (measured smoke complete 2026-12-28; remaining proofs unclaimed)

- Production deployed from `main` at `21ea3da` to `https://tcktr.vercel.app`, deployment `dpl_2vBy33DcADGyrDTPgHEUiNEWgFns`, target production, region `fra1`, public reachable without Vercel Auth protection, with the configured production env vars (`NEXT_PUBLIC_APP_URL=https://tcktr.vercel.app`, `DEMO_ENABLED=0`, `DEMO_UPLOADS_ENABLED=0`, `I18N_ARABIC_ENABLED=0`, `DATABASE_URL` pooler `:6543`, `DATABASE_SSL_CA`, single `CRON_SECRET`). Hosted Supabase Auth diff zero updates; owner confirmed real Google sign-in manually (programmatic OAuth exchange proof unclaimed). Production smoke passed **45/45** checks including public/auth/headers/no-store, cron 401/200 auth for both routes, temp fixtures/cleanup/baseline restoration, dashboard/queue/filter/pagination redirect/ticket detail, organisations picker, customer internal-note exclusion, cross-tenant 404 anti-oracle all directions and session refresh cookie rotation; Vercel runtime errors none/logs empty; Protection Bypass secret revoked. Full evidence in [PROGRESS](../PROGRESS.md).
- Record remaining unclaimed hosted proofs: write Server Actions/mutations (create ticket, replies, attachment reserve/verify, avatar, membership/admin actions), attachments/avatars/Storage/Realtime proofs and programmatic OAuth exchange. Do not claim those passed without recorded evidence.
- After Vercel is verified: confirm the already-disabled Cloudflare `tcktr` cron trigger and workers.dev/preview URLs remain disabled. Worker `tcktr`, Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` and CA remain retained and are not deleted (owner approval needed); retire and record only after approval.
- **Exit:** measured production smoke/isolation/fixture cleanup recorded; remaining unclaimed proofs listed; Cloudflare resources not deleted pending owner approval.

### Phase 6 — Dedicated demo project/deployment and scheduler (unclaimed)

- Provision a separate demo Vercel project/deployment with demo-only env vars and a dedicated disposable demo Supabase project; do not reuse normal production env vars or database. Set `DEMO_ENABLED=1`, `DEMO_UPLOADS_ENABLED=0`, `DEMO_SIGN_IN_URL=https://tcktr.vercel.app/login`, Supabase Auth URLs for the demo origin and bounded demo config.
- Configure the external scheduler every 10 minutes calling protected `GET /api/cron/demo` on the demo deployment with `Authorization: Bearer CRON_SECRET` **before** enabling demo. Verify hosted upload refusal, cross-assignment/retired-token isolation, resumable purge, cron sweep and kill switch; record results.
- **Exit:** demo gates recorded; normal production unchanged with `DEMO_ENABLED=0`; demo isolation/purge verified; external scheduler documented and configured.

### Phase 7 — Portfolio artifacts, pilot and public enablement

- Write the root README (clean-checkout quickstart, architecture diagram, ERD, ADR index, test commands/counts, environment table, Vercel Hobby deployment/rollback and limits/known limitations); capture screenshots and the 60-second hidden-note video; verify every SPEC §19 ADR and milestone gate has a recorded result.
- Test the README quickstart from a clean clone; run the pilot with ~5 developers/hiring reviewers and a one-week response deadline; decide from the result. Only after the above, enable the public demo with monitoring, caps, kill switch and abuse path (Turnstile only if abuse appears).
- Close owner items: manual first-time 90-second tour timing and copy/frame approval for `TR-01`–`TR-12`; i18n Arabic-diff reviews remain pending and Arabic stays off in production until M5.
- **Exit:** [ROADMAP](../ROADMAP.md) S-13, [PRD §12](../PRD.md) criterion 12 and [SPEC §22](../SPEC.md#22-definition-of-technical-completion) hold with recorded evidence, not assertions.

## 7. Verification gates and unclaimed items

| Gate                                       | Requirement / current state                                                                                                                                                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preview first                              | Preview `dpl_8Cqc52PLtXc7dLjjQxaHPyKGJ6xm` passed basic checks; preview env names set separate; `DEMO_ENABLED=0`. **Passed (basic checks).**                                                                                |
| Production smoke and headers               | `https://tcktr.vercel.app` deployed from `main` `21ea3da` as `dpl_2vBy33DcADGyrDTPgHEUiNEWgFns`, region `fra1`; 45/45 smoke checks passed (routes, no-store, headers, tenant isolation). **Passed (measured smoke).**       |
| Database path                              | Supavisor transaction pooler `:6543` re-applied and verified via DB-backed cron; production DB-backed flows/tenant isolation passed; historical Hyperdrive A2 remains separate. **Verified for measured production flows.** |
| Tenant isolation and fixture cleanup       | Temporary cross-tenant fixtures proved 404 anti-oracle all directions; cleanup removed all temp users/orgs/tickets/messages/slugs/profiles; baseline restored exactly with zero residuals. **Passed.**                      |
| Owner Google OAuth at production           | Hosted Supabase Auth Site URL/redirects configured (diff zero updates); owner confirmed real Google sign-in manually at `https://tcktr.vercel.app`. **Manual confirmation; programmatic exchange proof unclaimed.**         |
| Hosted Storage/Realtime/avatar/write flows | Hosted uploads/downloads/cleanup, Realtime notifications/revocation, private avatars, create/reply/attachment/avatar/membership mutations recorded. **Unclaimed.**                                                          |
| Cron                                       | Attachments daily `0 3 * * *` with one `CRON_SECRET`; normal project has no `*/10` demo cron; both cron routes verified blank-401/200 JSON; no external scheduler configured; demo off/unclaimed.                           |
| Cloudflare retirement                      | `tcktr` cron trigger and workers.dev/preview URLs disabled; Worker/Hyperdrive/CA retained (not deleted, owner approval needed). **Retirement pending owner approval.**                                                      |
| Demo deployment                            | Separate demo Vercel project/deployment, demo env vars only, dedicated Supabase, external scheduler, isolation/purge/kill-switch proofs. **Unclaimed.**                                                                     |
| Portfolio artifacts and pilot              | README/ERD/screenshots/video/clean-clone quickstart, pilot decision and public enablement. **Unclaimed (Phase 7).**                                                                                                         |

## 8. Ownership and disallowed duplication

- [ADR-0033](../adr/0033-vercel-hobby-hosting.md) owns the hosting decision, rejected options and consequences; ADR-0031/0032 are historical and append-only.
- [SPEC §17](../SPEC.md#17-environment-and-deployment) owns the environment contract; [DEPLOYMENT.md](../DEPLOYMENT.md) owns operator steps, variable names and rollback; [PROGRESS](../PROGRESS.md) owns current state and gate evidence; [ROADMAP](../ROADMAP.md) owns S-13 delivery.
- This plan owns S-13 execution order and exit tests for the Vercel Hobby target. Do not restate schema/RLS predicates or secrets here; link to their owners.
