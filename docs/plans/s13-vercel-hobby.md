# S-13 — Portfolio release with Vercel Hobby + Supabase

**Status:** Approved by the owner on 2026-12-28; Phase 0 docs and Phase 1 configuration cleanup/local verification are complete on branch `feat/s13-vercel-hobby` (from `b66fc3d`, uncommitted). Local gates passed: Prettier, typecheck, lint, unit (199 files/2228 tests), integration (69 files/789 tests), generated-files check and `next build`. This plan supersedes the historical [Cloudflare Workers + vinext plan](s13-cloudflare-vinext.md) and is owned by [ADR-0033](../adr/0033-vercel-hobby-hosting.md) (superseding [ADR-0031](../adr/0031-cloudflare-workers-vinext-hosting.md) and [ADR-0032](../adr/0032-github-actions-deployment-orchestrator.md)). The historical Phase 5 Free-plan CPU gate failed; the Cloudflare/vinext config, worker entry and deploy workflow are discarded on this branch. **No hosted Vercel verification has run or passed yet**, and no external demo scheduler is configured yet.

**Owner decisions (2026-12-28):**

1. Hosting is **Vercel Hobby + Supabase** for a low-traffic personal/non-commercial portfolio showcase; exact production domain `https://tcktr.vercel.app`; project `tcktr` under team `darkside1337s-projects`; no Workers Paid, paid add-on or Durable Object spike. Hobby's non-commercial restriction and daily-only best-effort cron are accepted tradeoffs.
2. Vercel Git integration deploys production from `main` and previews from branches; function region `fra1` (Frankfurt, `eu-central-1`) matches Supabase project `mxkjvdiukaibfgsustwy`; production and preview env vars are configured.
3. Normal production currently uses `DEMO_ENABLED=0`, the `*/10 * * * *` demo cron is removed, and no external scheduler is configured yet. Before enabling demo, provision a separate demo Vercel project/deployment with demo env vars only and an external scheduler every 10 minutes calling protected `GET /api/cron/demo` with `Authorization: Bearer CRON_SECRET`.
4. Attachment cleanup stays daily at `0 3 * * *`; one `CRON_SECRET`; `DATABASE_SSL_CA` kept; `DATABASE_URL` uses the Supabase Supavisor transaction pooler on port 6543 (read-only tested with transaction-local `set_config`); no schema or RLS changes.
5. The Cloudflare `tcktr` cron trigger and workers.dev/preview URLs are disabled; the Worker and Hyperdrive are kept dormant until Vercel is verified, then retired. The Cloudflare/vinext config, worker entry and deploy workflow are discarded on this branch; historical evidence remains in the superseded ADRs, historical plan, [spikes/A2.md](../spikes/A2.md) and [PROGRESS](../PROGRESS.md).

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
- Hosted Supabase Auth is configured: **Site URL** `https://tcktr.vercel.app`, redirect URLs for production `/auth/callback`, localhost callbacks and the preview wildcard; only those two Auth settings changed. The owner completes real Google OAuth at production as a Phase 3 gate (pending).
- The Cloudflare/vinext configuration (`cloudflare.config.ts`, `vite.config.ts`), `worker/index.ts` and `.github/workflows/deploy.yml` are discarded on this branch. `vercel.json` keeps `/api/cron/attachments` at `0 3 * * *` and removes `/api/cron/demo` at `*/10 * * * *`. Keep `next dev`/`next build`, Vitest, Playwright, `db:gate` and existing CI checks working; never weaken them.
- The Cloudflare `tcktr` cron trigger and workers.dev/preview URLs are disabled. The Worker `tcktr` and Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` stay dormant until Vercel is verified; retire them afterward and record what was removed. Historical Cloudflare evidence stays in the superseded ADRs/plan and PROGRESS.

## 4. Database path

No schema, RLS, role or privilege changes. `DATABASE_URL` uses the Supabase Supavisor **transaction pooler on port 6543** with the restricted `tcktr_login` role; the port 6543 path was tested read-only with transaction-local `set_config`, which is not a full hosted gate. `DIRECT_DATABASE_URL` stays migration-only on the direct endpoint. `DATABASE_SSL_CA` is kept and non-loopback TLS certificate/hostname verification must not be weakened. The existing `lib/db` transaction-local `SET LOCAL ROLE tcktr_app` and verified claims contract remains unchanged; `pg` is used in transaction mode (no prepared statements). The hosted Vercel path must still re-prove role/claims isolation, timeouts, Data API closure and read-after-write freshness; the historical Hyperdrive proof in [spikes/A2.md](../spikes/A2.md) is not Vercel evidence.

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
- **Exit (met on branch; no hosted claim):** local gates recorded; Cloudflare-specific deploy path discarded; all hosted Vercel checks remain pending/unclaimed.

### Phase 2 — Vercel preview verification (first hosted gate)

- The Vercel project `tcktr` (team `darkside1337s-projects`) is created with Git integration, production branch `main` and production/preview env vars configured. Deploy a branch preview and verify preview-scoped env vars. Keep `DEMO_ENABLED=0`; keep normal production untouched.
- Run preview smoke: `/` redirect, `/login`, `/design-system`, `/auth/callback` provider-error redirect, `/api/cron/attachments` and `/api/cron/demo` blank-401/200-with-secret, security headers/no-store, fonts/avatar path, and `pnpm run db:gate` against local only as before.
- Prove the hosted Vercel database path through its Supavisor transaction pooler port 6543 + `DATABASE_SSL_CA`: custom-role login, `tcktr_app` role and both claims, tenant isolation/no cross-tenant reads with a temporary fixture, timeouts/rollback, Data API closure and read-after-write freshness. Record results in PROGRESS/evidence.
- Exercise representative authenticated flows and Server Actions in preview. **Fixture cleanup:** remove temporary users/organisations/tickets/artifacts, restore the Supabase Auth user list to its original count, and remove temporary cookies/scripts; record the cleanup.
- **Exit:** preview hosted gates recorded (not merely asserted); production still undeployed or unchanged; blockers fixed before Phase 3.

### Phase 3 — Production Vercel deployment and hosted verification

- Enable production from `main` at `https://tcktr.vercel.app` with the configured production env vars (`NEXT_PUBLIC_APP_URL=https://tcktr.vercel.app`, `DEMO_ENABLED=0`, `DEMO_UPLOADS_ENABLED=0`, `I18N_ARABIC_ENABLED=0`, `DATABASE_URL` pooler `:6543`, `DATABASE_SSL_CA`, single `CRON_SECRET`). Hosted Supabase Auth is already configured (Site URL and redirects above); confirm it is unchanged.
- Verify production smoke, then **owner Google OAuth sign-in end-to-end at the production origin** (the owner performs the Google account flow). Verify tenant isolation and fixture cleanup on production, no secret/PII logging, security headers/no-store, daily attachment cleanup route auth (and that the Vercel cron schedule is the only scheduled job), and absence of the `*/10` demo cron.
- Record hosted Storage/Realtime/avatar proofs, authenticated write/action flows (create ticket, replies, attachment reserve/verify, avatar, membership/admin actions) and any remaining [SPEC §20](../SPEC.md#20-technical-spikes-and-release-gates) gates. Do not claim a gate passed without recorded evidence.
- After Vercel is verified: confirm the already-disabled Cloudflare `tcktr` cron trigger and workers.dev/preview URLs remain disabled, then retire the dormant Worker `tcktr` and Hyperdrive `9ef4823a21fc43fd90849ad9d52ad133` and record the retirement.
- **Exit:** normal production hosted gates recorded; owner Google OAuth at production recorded; no open release blocker on measured flows; Cloudflare resources retired only after Vercel verification.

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
| Preview first                              | Branch preview verified before production; preview env vars separate; `DEMO_ENABLED=0`. **Pending.**                                                                                                                        |
| Production smoke and headers               | `https://tcktr.vercel.app` served via Git integration from `main`; routes, no-store, security headers. **Pending.**                                                                                                         |
| Database path                              | Supavisor transaction pooler `:6543`, `tcktr_login`/`tcktr_app`, claims, timeouts, Data API closure, fresh reads, CA verification. **Pending (historical Hyperdrive A2 does not substitute).**                              |
| Tenant isolation and fixture cleanup       | Temporary cross-tenant fixture proves isolation, then all temp users/orgs/tickets/artifacts are removed and Auth user count restored; recorded. **Pending.**                                                                |
| Owner Google OAuth at production           | Hosted Supabase Auth Site URL/redirects are configured; owner completes real Google sign-in at `https://tcktr.vercel.app`. **Pending.**                                                                                     |
| Hosted Storage/Realtime/avatar/write flows | Hosted uploads/downloads/cleanup, Realtime notifications/revocation, private avatars, create/reply/attachment/avatar/membership mutations recorded. **Pending.**                                                            |
| Cron                                       | Attachments daily `0 3 * * *` with one `CRON_SECRET`; normal project has no `*/10` demo cron; demo route protected; external 10-minute demo scheduler configured before demo. **Scheduler not configured; demo unclaimed.** |
| Cloudflare retirement                      | `tcktr` cron trigger and workers.dev/preview URLs are disabled; Worker/Hyperdrive kept dormant until Vercel verified, then retired. **Pending Vercel verification.**                                                        |
| Demo deployment                            | Separate demo Vercel project/deployment, demo env vars only, dedicated Supabase, external scheduler, isolation/purge/kill-switch proofs. **Unclaimed.**                                                                     |
| Portfolio artifacts and pilot              | README/ERD/screenshots/video/clean-clone quickstart, pilot decision and public enablement. **Unclaimed (Phase 7).**                                                                                                         |

## 8. Ownership and disallowed duplication

- [ADR-0033](../adr/0033-vercel-hobby-hosting.md) owns the hosting decision, rejected options and consequences; ADR-0031/0032 are historical and append-only.
- [SPEC §17](../SPEC.md#17-environment-and-deployment) owns the environment contract; [DEPLOYMENT.md](../DEPLOYMENT.md) owns operator steps, variable names and rollback; [PROGRESS](../PROGRESS.md) owns current state and gate evidence; [ROADMAP](../ROADMAP.md) owns S-13 delivery.
- This plan owns S-13 execution order and exit tests for the Vercel Hobby target. Do not restate schema/RLS predicates or secrets here; link to their owners.
