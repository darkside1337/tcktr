---
id: ADR-0031
title: Cloudflare Workers and vinext hosting with Supabase
status: Accepted
date: 2026-12-27
deciders: project owner
supersedes: none
affects:
  [SPEC §3, SPEC §17, SPEC §19, SPEC §20, ARCHITECTURE, ROADMAP, PROGRESS]
---

## Context

The technical baseline named Vercel + Supabase for hosting ([SPEC §3](../SPEC.md#3-technology-baseline)). The owner has chosen to evaluate moving the Next.js application to Cloudflare Workers with `vinext` for S-13 (Portfolio release), with **OpenNext as a spike-gated fallback**, while keeping Supabase for PostgreSQL, Auth, Storage and Realtime.

The repository is a Next.js 16.5.1 App Router application that uses `next-intl`, `next/font/google`, a `next/image` use (avatars), `proxy.ts` (Node middleware/proxy), Server Actions with a 3 MB body limit, security headers from `next.config.ts`, `revalidatePath` in mutations, `pg` + Drizzle with transaction-scoped `SET LOCAL ROLE tcktr_app` and `set_config` claims, and Vercel cron entries for `/api/cron/attachments` and `/api/cron/demo`.

On 2026-12-26 the owner ran `pnpm dlx vinext@latest check` against this checkout. It reported **100% compatible — 22 supported, 0 partial, 0 issues**: 8/8 imports (`next/navigation`, `next/server`, `next/headers`, `next/link`, `next/cache`, `next/image`, `server-only`, `next/font/google`), 5/5 libraries (`next-themes`, `next-intl` — with the existing request config at `i18n/request.ts`, `tailwindcss`, `lucide-react`, `zod`), App Router structure and `proxy.ts`. That check is a static compatibility scan only; it is not a runtime, database, hosting or isolation proof.

Known runtime hazards identified before planning:

- `lib/db/client.ts` caches a module-level `pg.Pool` (`max: 3`) across requests. Workers must not share sockets or pools between requests; a per-request connection/pool model is required, and the hosted Worker database path (Hyperdrive or direct Supavisor) must re-prove the transaction-local role and claims contract.
- **Hyperdrive query caching is enabled by default** (`max_age` 60 s, `stale_while_revalidate` 15 s), does not purge on writes, and applies to eligible `SELECT` responses. Cloudflare's [query-caching guide](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/) directs authentication, sessions, permissions and fresh-read workloads to a cache-disabled configuration. Tcktr's RLS-scoped reads cannot risk serving another caller's cached rows or stale data after a mutation, so the Worker path requires cache-disabled Hyperdrive (for normal and demo) plus cross-identity and read-after-write proofs.
- `app/design-system/_data/tokens.ts` reads `app/globals.css` with `readFileSync` at module load; Worker runtime has no project filesystem path.
- `vercel.json` is not read by vinext; cron routes must move to Cloudflare Cron Triggers (`triggers.scheduled()` in `cloudflare.config.ts`) and a custom Worker `scheduled()` entry.
- Server-only env vars must be declared as Worker bindings/secrets; `NEXT_PUBLIC_*` values are inlined at build time.
- `revalidatePath` is called by mutations. The app has no ISR/Cache Components, and **every page route exports `dynamic = "force-dynamic"` except `app/design-system/page.tsx`**; neither `app/layout.tsx` nor `app/o/[orgSlug]/layout.tsx` exports it, and `revalidatePath("/o/[orgSlug]", "layout")` targets the organisation layout. The updated vinext caching guide states that `revalidatePath` skips the edge purge when every App route that could serve the path sets `dynamic = "force-dynamic"`; the primary choice is no persistent cache only after those exports are added or the exception is proven safe. If the precondition cannot be met, configure Workers Response Store (R2 + SQLite Durable Object) or prove a safe removal before deployment; a silent no-op is not accepted.
- `vinext` is beta and its public compatibility dashboard currently exercises Next.js 16.2.6/16.4.6, while this repository pins 16.5.1. OpenNext supports all Next.js 16 minor and patch versions.
- **Owner constraint (2026-12-27): Cloudflare Workers Free plan only; no paid plan, paid add-ons or upgrade is allowed.** Cloudflare's current limits/pricing (checked 2026-12-27): Workers Free gives **10 ms CPU per HTTP request and per Cron Trigger**, 100,000 requests/day, 50 subrequests, 64 env vars, 5 cron triggers, 6 simultaneous outgoing connections, 128 MB memory and 64 MiB Worker size; it includes Hyperdrive (100,000 queries/day), SQLite Durable Objects and R2 (10 GB-month, 1 M Class A / 10 M Class B operations). Observability on Free includes 0.5 GB/day ingestion with 7-day retention and stops ingesting at the daily allowance instead of billing overage. Workers Paid exists but is out of scope by owner constraint; if a required flow exceeds the Free CPU/limit, S-13 must optimize, choose a free alternative or stop/report to the owner rather than upgrade. Cloudflare Cron Triggers also solve the Vercel Hobby daily-cron limitation for the 10-minute demo sweep.

The dedicated Showcase Supabase project and deployment boundary remains [ADR-0030](0030-showcase-sandbox-lifecycle.md). Direct browser-to-Storage uploads remain [ADR-0021](0021-authenticated-direct-attachment-upload.md); the Vercel body-size rationale recorded there is historical and does not reopen that transport decision.

## Options considered

- **Keep Vercel + Supabase (current baseline).** Not selected as the S-13 target by the owner; it would only be reconsidered by the owner if both Cloudflare adapters fail. It preserves the existing runtime assumptions, but Vercel Hobby cron cadence cannot run the 10-minute demo sweep and the owner prefers Cloudflare.
- **Cloudflare Workers with OpenNext.** Transforms the real `next build` output and explicitly supports all Next.js 16 patch versions, so Next.js plugins (`next-intl`), Server Actions internals and font/image behaviour retain Next.js semantics. Rejected as the first choice because Cloudflare recommends vinext as the default, OpenNext carries a larger Worker bundle and additional cache infrastructure, and the owner chose to evaluate vinext first. Kept as the **fallback** if the Worker-preview spike finds a blocking vinext incompatibility.
- **Cloudflare Pages with static export or `next-on-pages`.** Rejected: the app requires SSR, Server Actions, session cookies, RLS-bound database reads and route handlers and is not a static export; the Edge-runtime-only Pages path is not the target architecture.
- **Cloudflare Workers with vinext (chosen).** Cloudflare's recommended path for Next.js on Workers; passes `vinext check` 100% on this checkout; keeps `app/`, `next.config.ts` and `next dev` working while adding Vite/Worker build commands; smaller Worker output and native Cloudflare Cron Triggers. Accepted **spike-gated**: hosted deployment only after the runtime and database proofs below pass.

## Decision

1. **Hosting target.** The S-13 target is **Cloudflare Workers + `vinext`**, with Supabase remaining the database, identity, storage and Realtime provider. The `Vercel + Supabase` baseline in SPEC §3 is replaced by this decision once the ADR is recorded; `vercel.json` and Vercel-specific deployment configuration remain legacy until the S-13 implementation removes or supersedes them.

2. **Spike-gated adoption on the Free plan.** Before any hosted deployment or public claim, a bounded Worker-preview spike (see the S-13 plan) must prove: `vinext init`/build/preview works non-destructively; `next-intl` locale switch/RTL, `proxy.ts` session refresh, Server Actions within the 3 MB limit, security headers, fonts and avatar images work; the Worker database path proves the A2 transaction-role/claims isolation, cache-disabled Hyperdrive reads and TLS contract through Hyperdrive or direct Supavisor; the design-system token read, cron triggers, env bindings and `revalidatePath` behaviour are resolved. Because local preview does not prove the Free plan's **10 ms CPU per HTTP request and per Cron Trigger**, an early deployed Free-plan CPU gate must measure representative routes/actions/sweeps via `$workers.cpuTimeMs`/Error 1102 before hosted proofs; if a required flow consistently exceeds 10 ms CPU, optimize, use a free alternative or stop and report to the owner — **never upgrade to Workers Paid or add paid add-ons**. If an adapter-only blocking incompatibility appears (not the shared Free CPU limit), use **Cloudflare Workers + OpenNext** for S-13 instead; OpenNext does not remove the Free CPU limit. Do not silently weaken tests, RLS, headers or behaviour to fit vinext or the free tier.

3. **Request database connection model.** The Node process-global `pg.Pool` is not carried to Workers. The Worker path will create a connection/client per request (or use the selected Cloudflare-supported connection mechanism with `maxUses: 1` / request cache semantics) and the `lib/db` test seam will preserve fail-closed behaviour. Hyperdrive is the preferred Cloudflare path; [Cloudflare's Supabase guide](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/) requires the **Direct connection** endpoint rather than the Supabase pooled connection string as the Hyperdrive origin, with Hyperdrive performing pooling. **Hyperdrive query caching must be disabled** for both normal and demo configurations (create the config with `cf hyperdrive create`, then `cf hyperdrive edit <id> --caching-disabled`; Wrangler's create flag is Wrangler-only), and the proof must cover cross-identity cached-read and read-after-write checks. **Worker TLS is a separate path from the Node/local `DATABASE_SSL_CA` check:** the Worker connects to the Hyperdrive endpoint, while Hyperdrive connects to Supabase over TLS and may require its own server-CA/client-certificate configuration ([Hyperdrive TLS troubleshooting](https://developers.cloudflare.com/hyperdrive/observability/troubleshooting/)); `lib/db` needs an explicitly tested Worker-specific connection-config path rather than reusing `buildDatabaseConnectionConfig()` blindly against the Hyperdrive URL. The hosted database path must re-prove the `tcktr_login` custom role, `SET LOCAL ROLE tcktr_app`, both `set_config` claims, TLS/CA handling, connection/statement/idle timeouts, concurrent isolation and Data API closure. A0's Supavisor evidence does not substitute for this proof, and the Node/local `DATABASE_SSL_CA` contract must not be weakened or bypassed.

4. **Dedicated deployments and projects.** The normal application and the Showcase demo are separate Workers/deployments with separate Supabase projects as required by ADR-0030. `DEMO_ENABLED=1` is set only on the demo deployment; `I18N_ARABIC_ENABLED` stays off in production until the M5 release gate is complete; preview/production modes are explicit in the Worker configuration. No secrets are committed.

5. **Cron and background sweeps.** `/api/cron/attachments` (daily, `0 3 * * *` UTC) and `/api/cron/demo` (every 10 minutes, `*/10 * * * *` UTC) move from `vercel.json` to Cloudflare Cron Triggers in `cloudflare.config.ts` (`triggers.scheduled()`) driven by a custom Worker `scheduled` entry that calls the authenticated route or the server-only sweep code with the same `CRON_SECRET` contract. Route `maxDuration` hints are not a Worker guarantee; each sweep must fit the **Free plan's 10 ms CPU per Cron Trigger** (within the 15-minute wall-time limit). If a sweep cannot fit, reduce its batch size/use lazy sweeps or a free external Node scheduler; do not upgrade to Workers Paid.

6. **Caching and revalidation.** The application has no ISR or Cache Components. All page routes export `dynamic = "force-dynamic"` except `app/design-system/page.tsx`; neither root nor organisation layout exports it. The primary vinext configuration is **no persistent cache** (`--cdn-cache=none --data-cache=none`) only after Phase 1 adds the missing dynamic exports (or records why the exception is safe) and the spike confirms every route that could serve a revalidated path satisfies vinext's force-dynamic precondition and that `revalidatePath` has no observable effect on dynamic responses. If that precondition is not met or cache behaviour needs changing, configure Workers Response Store (R2 + SQLite Durable Object; self-contained or service-binding mode) or prove a safe removal before deployment. No silent no-op revalidation is accepted as shipped behaviour.

7. **Environment and build-time values.** Server-only values are declared on the Worker (`bindings.text()`/`bindings.secret()` for vinext, or the chosen adapter's config) in addition to local `.env` files; `NEXT_PUBLIC_*` values, including `NEXT_PUBLIC_APP_URL`, are supplied at build time and must match runtime validation for `DEMO_SIGN_IN_URL`. Security headers in `next.config.ts` are verified under the Worker build.

8. **Unchanged boundaries.** RLS, privileged operations, the P-25–P-33 definer register, direct-to-Storage uploads, Supabase Auth/Storage/Realtime and the existing test seams remain unchanged. Worker hosting must not introduce a service-role bypass, a demo branch in authorization, or a second database access path.

9. **Evidence and claims.** This ADR records the hosting decision, not a deployed or hosted proof. Until the S-13 plan's hosted gates are run and recorded, A2 on the Worker path, hosted Storage/Realtime/avatar proofs, dedicated-demo isolation/purge, the pilot and public enablement remain **unclaimed**. The `vinext check` 100% result is static evidence only.

## Consequences

- S-13 gains a portability phase before deployment: per-request database connection handling, a design-system token source that works without `readFileSync(process.cwd())`, Worker cron entry, env bindings and cache/revalidation resolution. These are shared in part with OpenNext if the fallback is taken.
- Developers keep `next dev`, `next build`, Vitest and Playwright as the local toolchain; Worker scripts and preview add a second build/deploy path and a separate smoke check. `pnpm-workspace.yaml` may need explicit `allowBuilds` entries for Vite/workerd/esbuild dependencies, and new dependencies are subject to the repository's pnpm trust policy.
- The Free-plan-only constraint is the main feasibility risk: SSR, `next-intl`, auth/session checks, Server Actions and cron work may exceed the Free plan's 10 ms CPU per HTTP request/Cron Trigger. Measure real CPU on a deployed Free Worker early; if required flows cannot fit, stop and return to the owner with evidence rather than assuming paid capacity. OpenNext has the same Free CPU limit. Observability throughput is capped at the Free allowance (0.5 GB/day, 7-day retention; ingestion stops at the cap, not billed), so configure sampling; R2/SQLite DO/Hyperdrive free allowances must be confirmed before relying on them and no paid add-on may be enabled.
- Preview and production deployments are configured per Worker mode; local `.env` behavior and the demo build-time validation remain separate from deployed secrets.
- The owner's chosen path is reversible at the app layer: both adapters keep `app/` and `next.config.ts`, and the vinext migration guide covers OpenNext-to-vinext. The decision does not require rewriting feature code or tests to fit an adapter.
- S-13 cannot claim completion until the hosted normal app, dedicated demo deployment, README/ERD/screenshots/video/clean-clone quickstart and pilot gates have recorded results under [ROADMAP](../ROADMAP.md) and [SPEC §20](../SPEC.md#20-technical-spikes-and-release-gates).

## References

[SPEC §3](../SPEC.md#3-technology-baseline),
[SPEC §17](../SPEC.md#17-environment-and-deployment),
[SPEC §19](../SPEC.md#19-architecture-decision-records-required),
[SPEC §20](../SPEC.md#20-technical-spikes-and-release-gates),
[vinext Cloudflare deployment](https://vinext.dev/docs/deploying/cloudflare),
[vinext caching guide](https://vinext.dev/docs/guides/caching),
[vinext differences](https://vinext.dev/docs/reference/differences),
[Cloudflare Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/),
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[Observability pricing](https://developers.cloudflare.com/observability/pricing/),
[Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/),
[Hyperdrive + Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/),
[Hyperdrive query caching](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/),
[Hyperdrive TLS troubleshooting](https://developers.cloudflare.com/hyperdrive/observability/troubleshooting/),
[ARCHITECTURE](../ARCHITECTURE.md),
[ROADMAP](../ROADMAP.md),
[PROGRESS](../PROGRESS.md),
[S-13 Cloudflare/vinext plan](../plans/s13-cloudflare-vinext.md),
[ADR-0021](0021-authenticated-direct-attachment-upload.md),
[ADR-0030](0030-showcase-sandbox-lifecycle.md)
