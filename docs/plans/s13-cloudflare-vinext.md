# S-13 — Portfolio release with Cloudflare Workers + vinext

**Status:** planning complete (2026-12-27). Phase 0 (documentation reconciliation, ADR-0031 and this plan) is recorded on branch `docs/s13-cloudflare-vinext-plan`; implementation and deployment have not started. All hosted, deployment, pilot and public-enablement gates remain **unclaimed** until recorded as passed.

**Decisions locked by the owner (2026-12-27):**

1. Hosting target is **Cloudflare Workers + vinext**, spike-gated, with **Cloudflare Workers + OpenNext** as the fallback if the Worker-preview spike finds a blocking vinext incompatibility. Supabase remains the database, identity, storage and Realtime provider.
2. The already-built **Showcase is promoted into S-13** as the seeded demo deliverable: one normal application Worker and one dedicated demo Worker, each with its own Supabase project.
3. Documentation reconciliation and this plan precede any implementation.

**Basis and evidence:**

- [ADR-0031](../adr/0031-cloudflare-workers-vinext-hosting.md) owns the hosting decision, options rejected, consequences and unclaimed gates.
- `pnpm dlx vinext@latest check` was run on this checkout on 2026-12-26: **100% compatible — 22 supported, 0 partial, 0 issues** (8/8 imports, 5/5 libraries, App Router structure and `proxy.ts`). It is a static compatibility scan only, not a runtime or database proof.
- Official documentation was checked on 2026-12-27, not assumed from memory: [vinext Cloudflare deployment](https://vinext.dev/docs/deploying/cloudflare), [vinext caching](https://vinext.dev/docs/guides/caching), [vinext differences](https://vinext.dev/docs/reference/differences), [vinext OpenNext migration](https://vinext.dev/docs/getting-started/migrating-from-opennext), [Cloudflare Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Hyperdrive + Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/), [OpenNext custom Worker](https://opennext.js.org/cloudflare/howtos/custom-worker).
- Existing Showcase contracts remain in [portfolio-showcase.md](portfolio-showcase.md), [SPEC §17.1](../SPEC.md#171-showcase-tour-guide-and-cookie-contract) and [ADR-0030](../adr/0030-showcase-sandbox-lifecycle.md); this plan does not restate them.

## 1. Scope and non-goals

**In scope:** portability enablers, Worker-preview spike, Cloudflare configuration (bindings, secrets, caching choice, cron triggers), Worker-path database/A2 proof, hosted normal deployment and SPEC §20 hosted proofs, dedicated Showcase deployment and hosted isolation/purge proofs, README/architecture diagram/ERD/screenshots/60-second hidden-note video/clean-clone quickstart, ADR completeness and the pilot/public-enablement decision.

**Not in scope:** product features, schema or RLS changes, new privileged operations, changing Supabase services, reverting direct-to-Storage uploads (ADR-0021), enabling Arabic in production, or moving the pilot ahead of the hosted gates. No new dependencies without owner approval; `vinext`, Vite and Cloudflare tooling are expected additions, not yet installed.

## 2. Current facts that shape the work

- Next.js **16.5.1** App Router, React **19.3.1**, TypeScript 6.0.3, `next-intl` 4.17.4, Drizzle `1.0.0-rc.6`, `pg` 8.23.1, `@supabase/ssr` 0.12.7.
- Every page route exports `dynamic = "force-dynamic"`; no ISR, no Cache Components, no `"use cache"`. `revalidatePath` is called by mutations as cache hygiene.
- Request DB access uses a module-global `pg.Pool` (`max: 3`) in `lib/db/client.ts` with `SET LOCAL ROLE tcktr_app` and two `set_config` claims inside a transaction. `DATABASE_SSL_CA` pins the Supabase CA for non-loopback hosts.
- `app/design-system/_data/tokens.ts` reads `app/globals.css` with `readFileSync(process.cwd(), ...)` at module load.
- `proxy.ts` (Next.js 16 Node proxy) refreshes Supabase session cookies via `getClaims()` and carries no authorization authority.
- `next.config.ts` supplies security headers and `experimental.serverActions.bodySizeLimit = "3mb"`; `vercel.json` declares crons for `/api/cron/attachments` (daily) and `/api/cron/demo` (every 10 minutes).
- `.env` values are not copied into a vinext Worker: server-only vars must be declared in `cloudflare.config.ts` (`bindings.text()` / `bindings.secret()`); `NEXT_PUBLIC_*` values are inlined at build time. `process.env` sees declared string bindings under Node compatibility.

## 3. Target architecture and contracts

### 3.1 Topology

```mermaid
flowchart LR
  U[Browser]
  WN[Normal Worker: Cloudflare Workers + vinext]
  WD[Demo Worker: Cloudflare Workers + vinext]
  CT[Cron Triggers]
  HD[Hyperdrive or Worker DB path]
  SN[(Normal Supabase project)]
  SD[(Demo Supabase project)]
  U -->|HTTPS + session cookies| WN
  U -->|HTTPS + demo cookies| WD
  CT -->|scheduled| WN
  CT -->|scheduled| WD
  WN --> HD --> SN
  WD --> HD --> SD
  U -->|direct Storage + Realtime + Auth PKCE| SN
  U -->|direct Storage + Realtime + Auth PKCE| SD
```

The browser reaches Supabase directly for Auth, Storage and Realtime in both deployments. `NEXT_PUBLIC_APP_URL` and `DEMO_SIGN_IN_URL` must match the built Worker origin; the demo Worker points `DEMO_SIGN_IN_URL` at the normal application origin, never the other way around.

### 3.2 Configuration files

- `vite.config.ts`: `vinext()` plus the generated Cloudflare Vite plugin; `imagesOptimizer()` only if Cloudflare Images is chosen (recommended choice: `--image-optimization=none`, verify the avatar path, because the app has one avatar `next/image` use).
- `cloudflare.config.ts`: `defineConfig`, `bindings`, `defineWorker` from `cf/config`; Worker name, entrypoint, `compatibilityDate`, generated `ASSETS` binding and `assets.runWorkerFirst` patterns; bindings for `HYPERDRIVE` (if selected), server env and secrets; `triggers.scheduled({ schedule })` entries from `cf/config`; per-mode configuration (`mode`, `isPreview`) for preview vs production.
- Custom `worker/index.ts` (the exact entrypoint path is fixed by init/config): forwards `fetch` to `vinext/server/fetch-handler` and implements `scheduled(controller, env, ctx)` for the two sweeps.
- `tsconfig.json`: include `.cloudflare/types`; `.gitignore` and ESLint ignore `.cloudflare/**`, `.vinext/**`, `dist/**` (generated Build Output is not committed). Keep existing `NEXT_DIST_DIR` build/test paths working; vinext's build output is separate.

### 3.3 Database connection and A2 proof

- Workers must not reuse a module-global `pg.Pool` across requests. The Worker path creates a connection/client per request (for example `new Client({ connectionString })` or a request-scoped pool with `maxUses: 1`), while the Node/local path keeps its existing pool behaviour and test seam. `lib/db` must still bind `SET LOCAL ROLE tcktr_app` and both claims inside one transaction and fail closed outside the wrapper.
- Hyperdrive is the preferred Cloudflare path: [Cloudflare's Supabase guide](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/) says to use the **Direct connection** string (not the Supabase pooled connection string) as the Hyperdrive origin; Hyperdrive performs pooling. The origin login is the restricted `tcktr_login` role, not the migration role. Verify TLS/CA behaviour end-to-end (Hyperdrive terminates origin TLS; the Worker connection string points at Hyperdrive; the Node/local `DATABASE_SSL_CA` contract must not be weakened).
- Re-prove on the Worker path: custom-role login, `SET LOCAL ROLE tcktr_app`, both `set_config` claims, no identity bleed across reused Hyperdrive connections with concurrent requests, `statement_timeout` / `idle_in_transaction_session_timeout`, rollback, Data API closure, and `tcktr_app` fail-closed outside `lib/db`. Record the result in [docs/spikes/A0.md](../spikes/A0.md) (extension note) and a new hosted Worker-path proof record; A0's Supavisor result does not substitute.
- Migrations and schema gates continue to run on the Node/migration path with `DIRECT_DATABASE_URL`; Workers never run DDL.

### 3.4 Environment, preview and secrets

Declare every server-only value from [SPEC §17](../SPEC.md#17-environment-and-deployment) in `cloudflare.config.ts` (`bindings.text()` or `bindings.secret()`). Local development can use `.env` files and shell variables, but a `.dev.vars*` file replaces `.env`/shell values entirely; if used, it must hold every secret. Production secrets stay attached to the Worker across deploys; plain-text variables not declared in config are removed on deploy. A first deploy that references a `bindings.secret()` needs the documented prebuilt deploy + secrets-file flow.

Environment split:

| Setting                                    | Normal preview               | Normal production            | Demo Worker                                                |
| ------------------------------------------ | ---------------------------- | ---------------------------- | ---------------------------------------------------------- |
| `I18N_ARABIC_ENABLED`                      | `1` (preview exercise)       | `0` until M5                 | `0` unless explicitly approved                             |
| `DEMO_ENABLED`                             | `0`                          | `0`                          | `1` on the dedicated demo Worker                           |
| `DEMO_UPLOADS_ENABLED`                     | `0`                          | `0`                          | `0` (unless hosted upload proof needs a controlled toggle) |
| `NEXT_PUBLIC_APP_URL` / `DEMO_SIGN_IN_URL` | build-time and runtime match | build-time and runtime match | demo origin / normal-app sign-in origin                    |

`NEXT_PUBLIC_*` values are build-time inputs; the `DEMO_SIGN_IN_URL` fail-closed validation in `next.config.ts` must pass in the build environment as well as at runtime.

### 3.5 Caching and revalidation

Primary configuration: **no persistent cache** — `vinext init --platform=cloudflare --cdn-cache=none --data-cache=none --image-optimization=none --no-prerender --no-warm-cache` (confirm prompts/flags at init time). This matches the [vinext caching guide](https://vinext.dev/docs/guides/caching): pages are intentionally dynamic and the app has no ISR or data cache; `revalidatePath()` skips edge purges when every App route that could serve the path is `dynamic = "force-dynamic"`, and no edge cache exists to purge. Verify that every route that could serve a revalidated path has that export (pages already do; check whether route `layout.tsx` files need it for vinext's held-layout and dynamic classification parity).

If the spike shows a revalidation or caching behaviour that requires a persistent cache, switch to **Workers Response Store** (self-contained or service-binding): `--cdn-cache=response-store --data-cache=none` with R2 bucket + SQLite Durable Object; service-binding mode needs the cache Worker deployed first (`build:vinext`, `deploy:response-store`, then `deploy:vinext`). The [caching guide](https://vinext.dev/docs/guides/caching) notes Workers Cache purge limits (5 requests/minute, burst 25, shared across the account) and that a refused purge leaves stale responses. Do not deploy either cache `revalidatePath` or a no-op behaviour without recording which one is in effect.

### 3.6 Cron triggers

`vercel.json` is not read by vinext. Move schedules to `triggers.scheduled()` in `cloudflare.config.ts` and a custom Worker `scheduled()` entry:

- `/api/cron/attachments`: `0 3 * * *` (UTC).
- `/api/cron/demo`: `*/10 * * * *` (UTC), only on the demo Worker.

The scheduled handler either calls the server-only sweep functions directly or calls the existing route with the same `CRON_SECRET` bearer contract; keep the route's auth, `no-store`, idempotency and blank-401 behaviour. Cron trigger changes can take minutes to propagate. Local testing uses the Cloudflare dev server's `/cdn-cgi/local/scheduled` route (or Local Explorer); do not wait for wall-clock cron schedules in tests. Route `maxDuration = 60` is a hint, not a Worker guarantee.

### 3.7 Worker platform limits to design against (checked 2026-12-27)

From Cloudflare's [limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/) pages:

- **Workers Free:** 100,000 requests/day, **10 ms CPU per HTTP request and per Cron Trigger**, 50 subrequests/request, 64 env vars, 5 cron triggers, 128 MB memory, 64 MiB Worker size.
- **Workers Paid:** minimum **$5/month** per account, 10 million requests and 30 million CPU ms included monthly, default **30 s CPU** per HTTP request and per Cron Trigger with intervals under 1 hour (5 min maximum; 15 min for cron intervals of 1 hour or more), 10,000 subrequests, 128 env vars, 1,000 cron triggers. Redeploy after upgrading to apply the Paid CPU default.
- Both plans: 6 simultaneous outgoing connections waiting for headers per request; 100 MB request body limit on Free/Pro domains; Hyperdrive included (Free 100,000 queries/day, Paid unlimited); Durable Objects SQLite backend available on both plans; R2 free tier 10 GB-month.
- SSR + auth + database work is unlikely to fit 10 ms CPU reliably; assume Workers Paid for S-13 and verify actual CPU in the spike rather than relying on the free tier.

## 4. Phases and exit criteria

### Phase 0 — Documentation reconciliation, ADR and plan (complete on branch)

- Reconcile stale PROGRESS/plan/ARCHITECTURE statements with `main` (`0c686ba`): Showcase, lobby Option A, tour refinement and i18n Phase 4 are merged; preserve the open owner items (tour timing, copy/frame approval, i18n M3/M4/M5 unclaimed, Arabic off in production).
- Add ADR-0031, ADR index entry, SPEC §3/§17/§19/§20 and ARCHITECTURE hosting references; promote Showcase into S-13 in ROADMAP; record the `vinext check` evidence and the official-doc checks here.
- **Exit:** touched docs pass Prettier; independent review has no blocking findings; no code, dependency or deployment change.

### Phase 1 — Portability enablers (local only, no cloud deploy)

- Refactor `lib/db` to support a per-request connection/pool on the Worker path while keeping Node/local pool semantics and the existing `configureTestPool` / `resetTestPoolConfig` seam. Add unit tests that pin request separation and fail-closed behaviour; keep integration/RLS suites green.
- Replace the `readFileSync` token source with a build-time-safe module (generated tokens or raw import that works in both `next build` and vinext); keep `/design-system` output identical.
- Extract cron sweep work behind server-only functions callable from a `scheduled` handler without changing route auth/response contracts; add route/handler tests at the existing seam.
- Audit `revalidatePath` call sites and dynamic-export coverage; decide any needed `layout.tsx` `force-dynamic` or cache adapter before enabling the Worker preview. Verify `next/font/google` and `next/image` behaviour with no image optimizer.
- Add Worker source config once init is run (Phase 2) or prepare the refactor without installing new packages yet; do not change feature code or tests beyond the seams above.
- **Exit:** `pnpm run verify:unit`, `pnpm run test:integration`, `pnpm run db:gate`, `pnpm run db:gate:selftest`, `pnpm run build` and `pnpm run format:check` pass; no hosted claim.

### Phase 2 — Worker-preview spike (local workerd; bounded to ~2 working days)

- Re-run `pnpm dlx vinext check`; run `pnpm dlx vinext init --platform=cloudflare --cdn-cache=none --data-cache=none --image-optimization=none --no-prerender --no-warm-cache` (or the flag set confirmed by the updated docs at execution time); inspect every generated/changed file; add `.cloudflare/types` to tsconfig and generated directories to ESLint/gitignore; check `pnpm-workspace.yaml` `allowBuilds`/trust-policy requirements for Vite/workerd/esbuild.
- Build with `pnpm run build:vinext` and start the built Worker locally; run targeted Playwright/browser checks for: lobby and product routes, EN/AR locale switch and RTL, session refresh and `/auth/callback` via `proxy.ts`, Server Actions including the 3 MB body limit and avatar, security headers, fonts, P-21 not-found context, design-system, `/api/avatars/[userId]`, and the local scheduled trigger endpoint.
- Check the database path from local workerd where possible (local Supabase/Hyperdrive emulation); if local workerd cannot reach a local Postgres/Hyperdrive origin, record the limitation and defer the hosted DB proof to Phase 3 rather than inventing evidence.
- **Exit:** decision recorded — vinext passes, or blocking incompatibility triggers the OpenNext fallback; all existing Node/Next tests remain green and unchanged in assertions; no deployment.

### Phase 3 — Worker database/A2 proof (hosted Supabase; owner-approved project access)

- Create/configure the normal hosted Supabase project access and Hyperdrive configuration against the **Direct connection** endpoint using the restricted `tcktr_login` role; confirm TLS/CA handling and custom-role login.
- Run the Worker-path probes from §3.3 and record evidence, including concurrent identity isolation, timeout behaviour and Data API closure. If Hyperdrive fails while direct Supavisor works (or vice versa), record which path is selected and update ADR-0031/SPEC §6/§20 through a reviewed follow-up; do not silently switch adapters or weaken RLS.
- **Exit:** Worker-path A2 proof passes and is recorded; no ordinary query runs outside `lib/db`; `pnpm run db:gate` remains green.

### Phase 4 — Cloudflare deployment configuration and CI

- Finalize `cloudflare.config.ts` modes and Worker names (normal and demo), all env bindings/secrets, Hyperdrive binding if selected, cron triggers, cache/image choices and `runWorkerFirst` asset routing; verify security headers and `NEXT_PUBLIC_*` build-time values.
- Add the Worker build/dry-run checks to the documented command set and CI where appropriate; keep `next dev`, `next build`, Vitest, `test:e2e:prod` and `test:e2e:showcase` working as the local/CI harness. Remove/retire `vercel.json` only after the replacement triggers and deploy path are verified; update `.env.example`, `.gitignore` and docs.
- **Exit:** a local dry-run/build succeeds; the secret list and deployment commands are documented (no secret values); preview/production separation is verified.

### Phase 5 — Hosted foundation (normal application)

- Provision the normal Supabase project, apply reviewed migrations with `DIRECT_DATABASE_URL`, configure Google OAuth redirect URLs, Storage buckets/policies, Realtime publication and environment values.
- Deploy the normal Worker from documented instructions; run and record hosted [SPEC §20](../SPEC.md#20-technical-spikes-and-release-gates) proofs: Worker-path A2/Data API closure, hosted Storage upload/download/cleanup, hosted Realtime notifications/revocation, private avatar upload/download, security headers/no-store, and a hosted smoke journey. Record commands/results in PROGRESS and the relevant spike/README evidence.
- **Exit:** S-13 hosted foundation gates have recorded results; unsupported or failed items are explicitly listed, not asserted.

### Phase 6 — Dedicated Showcase deployment

- Provision a separate disposable Supabase project for the Showcase and deploy the demo Worker separately; set `DEMO_ENABLED=1`, `DEMO_UPLOADS_ENABLED=0`, normal-app `DEMO_SIGN_IN_URL`, demo cron triggers, caps/TTLs and kill switch; lower demo storage limits per plan §7.
- Verify hosted upload refusal, hosted cross-assignment isolation, retired-token/stale-session rejection on reads/writes/organisation creation, resumable purge completeness, and the cron sweep. Record results.
- **Exit:** dedicated-demo gates recorded; normal and demo environments share no identity, database or Storage state; `DEMO_ENABLED=0` still leaves the normal app unchanged.

### Phase 7 — Portfolio artifacts, pilot and public enablement

- Write README (clean-checkout quickstart, architecture diagram, ERD, ADR index, test commands and counts, environment table, Cloudflare deployment/rollback and known limitations); capture the 60-second hidden-note video and screenshots; verify every SPEC §19 ADR and every milestone gate has a recorded result.
- Test the README quickstart from a clean clone. Run the pilot with ~5 developers/hiring reviewers and a one-week response deadline; decide from the result. Only after the above, enable the public demo with monitoring, caps, kill switch and abuse-path (Turnstile only if abuse appears).
- Close the owner items: manual first-time 90-second tour timing and copy/frame approval for `TR-01`–`TR-12`; i18n Arabic-diff reviews remain pending and Arabic stays off in production until M5.
- **Exit:** [ROADMAP](../ROADMAP.md) S-13, [PRD §12](../PRD.md) criterion 12 and [SPEC §22](../SPEC.md#22-definition-of-technical-completion) hold with recorded evidence, not assertions.

## 5. Test seams and evidence map

| Seam                          | What this plan must exercise                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain (unit)                 | per-request DB config/pool decisions, token parsing or generated token source, cron handler dispatch, env/config validation                       |
| Schema / privileged operation | unchanged migration/gate/selftest; Worker-path connection proves role/claims isolation and fail-closed `tcktr_app`                                |
| Feature operation             | existing lifecycle/feature tests stay green after DB/cron refactors; hosted Storage/avatar/Realtime proofs recorded                               |
| RLS policy                    | existing local RLS suite plus Worker-path A2 proof; no policy/predicate changes                                                                   |
| HTTP surface                  | Worker preview + hosted checks for headers, no-store, proxy session refresh, cron auth, Server Action body limit, redirect/P-21 context           |
| Journey                       | existing Playwright suites against local Next harness; targeted Worker preview smoke; hosted normal smoke and hosted demo journey/isolation/purge |

## 6. Risks and fallback rules

- **vinext beta / version matrix:** the public compatibility dashboard exercises Next 16.2.6/16.4.6 while this repo pins 16.5.1. The static `vinext check` result is not runtime proof; watch build logs for `Error` lines and do not trust exit 0 alone. Run the spike before hosted deployment.
- **Fallback trigger:** any blocking failure in next-intl/RTL, `proxy.ts`/session refresh, Server Actions, headers, DB/A2 path, cron or revalidate behaviour during Phases 2–3 switches S-13 to **Cloudflare Workers + OpenNext**; if both fail, stop and return the host choice to the owner. Do not weaken tests, RLS, security headers or routing to fit an adapter.
- **Database path:** Hyperdrive requires the direct Supabase endpoint, not the pooled string; `DATABASE_SSL_CA` handling and `tcktr_login` custom-role login may need a Worker-specific connection path. Validate before changing the Node path.
- **Caching:** default no persistent cache must be confirmed against the updated vinext precondition for `revalidatePath`; Response Store adds R2 + Durable Object + optional cache Worker and shared purge limits.
- **Platform limits:** Workers Free 10 ms CPU/request is likely insufficient (Workers Paid $5/month expected); 6 simultaneous outgoing connections, 64/128 env vars, 64 MiB Worker size and 100 MB request bodies are known bounds. `maxDuration` is not enforced.
- **pnpm/toolchain:** new Vite/workerd/esbuild dependencies may need explicit `allowBuilds` and will be checked by the existing trust policy; no lockfile bypasses.
- **Local harness:** the Node/Next production and dev servers in `playwright.config.ts`/`playwright.prod.config.ts` remain the primary E2E harness; Worker preview adds its own smoke path, so no existing gate is replaced by a weaker one.

## 7. Likely touch points

Implementation (later phases) will likely touch `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `eslint.config.mjs`, `.gitignore`, `.env.example`, `vite.config.ts` (new), `cloudflare.config.ts` (new), `worker/index.ts` (new), `next.config.ts`, `vercel.json`, `lib/db/*`, `app/design-system/_data/tokens.ts`, cron routes/sweep modules, `scripts/db/*` only if the Worker connection path requires configuration, and docs. Phase 0+1 documentation work touches only `docs/adr/0031-*`, `docs/adr/README.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md`, `docs/plans/s13-cloudflare-vinext.md`, and the status headers of the merged Showcase/i18n plans.

## 8. Documentation ownership

- ADR-0031 is append-only; later changes to the decision require a new ADR.
- SPEC owns the normative hosting/environment contract (§3, §17, §19, §20); ARCHITECTURE owns orientation; ROADMAP owns S-13; PROGRESS owns current state and gate evidence; this plan owns the execution order, choices and exit tests.
- Every hosted result is recorded in PROGRESS (or a linked spike/evidence file) with command/date/environment; no claim is made from local evidence alone.
