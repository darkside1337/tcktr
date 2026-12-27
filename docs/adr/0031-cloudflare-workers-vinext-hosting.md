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
- `app/design-system/_data/tokens.ts` reads `app/globals.css` with `readFileSync` at module load; Worker runtime has no project filesystem path.
- `vercel.json` is not read by vinext; cron routes must move to Cloudflare Cron Triggers (`triggers.scheduled()` in `cloudflare.config.ts`) and a custom Worker `scheduled()` entry.
- Server-only env vars must be declared as Worker bindings/secrets; `NEXT_PUBLIC_*` values are inlined at build time.
- `revalidatePath` is called by mutations. The app has no ISR/Cache Components and every page route is `dynamic = "force-dynamic"`; the updated vinext caching guide states that `revalidatePath` skips the edge purge when every App route that could serve the path sets `dynamic = "force-dynamic"`, so the primary choice is no persistent cache. If any route or layout does not satisfy that precondition, configure Workers Response Store (R2 + SQLite Durable Object) or prove a safe removal before deployment; a silent no-op is not accepted.
- `vinext` is beta and its public compatibility dashboard currently exercises Next.js 16.2.6/16.4.6, while this repository pins 16.5.1. OpenNext supports all Next.js 16 minor and patch versions.
- Cloudflare's current limits/pricing (checked 2026-12-27): Workers Free gives 10 ms CPU per HTTP request and per Cron Trigger, 100,000 requests/day, 50 subrequests, 64 env vars and 5 cron triggers; Workers Paid is $5/month minimum with 10 million requests and 30 million CPU ms included, 30 s default CPU per HTTP request and per Cron Trigger (intervals under 1 hour; 5 min max, 15 min for intervals of 1 hour or more), 10,000 subrequests, 128 env vars and 1,000 cron triggers. Both plans cap a Worker at 6 simultaneous outgoing connections waiting for headers, 128 MB memory and 64 MiB Worker size, and include Hyperdrive (Free 100,000 queries/day, Paid unlimited). Workers Paid is therefore expected for S-13; Cloudflare Cron Triggers also solve the Vercel Hobby daily-cron limitation for the 10-minute demo sweep.

The dedicated Showcase Supabase project and deployment boundary remains [ADR-0030](0030-showcase-sandbox-lifecycle.md). Direct browser-to-Storage uploads remain [ADR-0021](0021-authenticated-direct-attachment-upload.md); the Vercel body-size rationale recorded there is historical and does not reopen that transport decision.

## Options considered

- **Keep Vercel + Supabase (current baseline).** Not selected as the S-13 target by the owner; it would only be reconsidered by the owner if both Cloudflare adapters fail. It preserves the existing runtime assumptions, but Vercel Hobby cron cadence cannot run the 10-minute demo sweep and the owner prefers Cloudflare.
- **Cloudflare Workers with OpenNext.** Transforms the real `next build` output and explicitly supports all Next.js 16 patch versions, so Next.js plugins (`next-intl`), Server Actions internals and font/image behaviour retain Next.js semantics. Rejected as the first choice because Cloudflare recommends vinext as the default, OpenNext carries a larger Worker bundle and additional cache infrastructure, and the owner chose to evaluate vinext first. Kept as the **fallback** if the Worker-preview spike finds a blocking vinext incompatibility.
- **Cloudflare Pages with static export or `next-on-pages`.** Rejected: the app requires SSR, Server Actions, session cookies, RLS-bound database reads and route handlers and is not a static export; the Edge-runtime-only Pages path is not the target architecture.
- **Cloudflare Workers with vinext (chosen).** Cloudflare's recommended path for Next.js on Workers; passes `vinext check` 100% on this checkout; keeps `app/`, `next.config.ts` and `next dev` working while adding Vite/Worker build commands; smaller Worker output and native Cloudflare Cron Triggers. Accepted **spike-gated**: hosted deployment only after the runtime and database proofs below pass.

## Decision

1. **Hosting target.** The S-13 target is **Cloudflare Workers + `vinext`**, with Supabase remaining the database, identity, storage and Realtime provider. The `Vercel + Supabase` baseline in SPEC §3 is replaced by this decision once the ADR is recorded; `vercel.json` and Vercel-specific deployment configuration remain legacy until the S-13 implementation removes or supersedes them.

2. **Spike-gated adoption.** Before any hosted deployment or public claim, a bounded Worker-preview spike (see the S-13 plan) must prove: `vinext init`/build/preview works non-destructively; `next-intl` locale switch/RTL, `proxy.ts` session refresh, Server Actions within the 3 MB limit, security headers, fonts and avatar images work; the Worker database path proves the A2 transaction-role/claims isolation and TLS contract through Hyperdrive or direct Supavisor; the design-system token read, cron triggers, env bindings and `revalidatePath` behaviour are resolved. If a blocking incompatibility appears, use **Cloudflare Workers + OpenNext** for S-13 instead; do not silently weaken tests, RLS, headers or behaviour to force vinext. If both adapters fail, stop and return the host decision to the owner.

3. **Request database connection model.** The Node process-global `pg.Pool` is not carried to Workers. The Worker path will create a connection/client per request (or use the selected Cloudflare-supported connection mechanism with `maxUses: 1` / request cache semantics) and the `lib/db` test seam will preserve fail-closed behaviour. Hyperdrive is the preferred Cloudflare path; [Cloudflare's Supabase guide](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/) requires the **Direct connection** endpoint rather than the Supabase pooled connection string as the Hyperdrive origin, with Hyperdrive performing pooling. The hosted database path must re-prove the `tcktr_login` custom role, `SET LOCAL ROLE tcktr_app`, both `set_config` claims, TLS/CA handling, connection/statement/idle timeouts, concurrent isolation and Data API closure. A0's Supavisor evidence does not substitute for this proof, and the Node/local `DATABASE_SSL_CA` contract must not be weakened.

4. **Dedicated deployments and projects.** The normal application and the Showcase demo are separate Workers/deployments with separate Supabase projects as required by ADR-0030. `DEMO_ENABLED=1` is set only on the demo deployment; `I18N_ARABIC_ENABLED` stays off in production until the M5 release gate is complete; preview/production modes are explicit in the Worker configuration. No secrets are committed.

5. **Cron and background sweeps.** `/api/cron/attachments` (daily, `0 3 * * *` UTC) and `/api/cron/demo` (every 10 minutes, `*/10 * * * *` UTC) move from `vercel.json` to Cloudflare Cron Triggers in `cloudflare.config.ts` (`triggers.scheduled()`) driven by a custom Worker `scheduled` entry that calls the authenticated route or the server-only sweep code with the same `CRON_SECRET` contract. Route `maxDuration` hints are not a Worker guarantee; each sweep must stay within the chosen plan's CPU/time budget (Cron Triggers have a 15-minute wall-time limit, and Free gives only 10 ms CPU per invocation).

6. **Caching and revalidation.** The application has no ISR or Cache Components, and every page route is `dynamic = "force-dynamic"`. The primary vinext configuration is therefore **no persistent cache** (`--cdn-cache=none --data-cache=none`), with a spike check that every route that could serve a revalidated path satisfies vinext's force-dynamic precondition and that `revalidatePath` has no observable effect on dynamic responses. If that precondition is not met or cache behaviour needs changing, configure Workers Response Store (R2 + SQLite Durable Object; self-contained or service-binding mode) or prove a safe removal before deployment. No silent no-op revalidation is accepted as shipped behaviour.

7. **Environment and build-time values.** Server-only values are declared on the Worker (`bindings.text()`/`bindings.secret()` for vinext, or the chosen adapter's config) in addition to local `.env` files; `NEXT_PUBLIC_*` values, including `NEXT_PUBLIC_APP_URL`, are supplied at build time and must match runtime validation for `DEMO_SIGN_IN_URL`. Security headers in `next.config.ts` are verified under the Worker build.

8. **Unchanged boundaries.** RLS, privileged operations, the P-25–P-33 definer register, direct-to-Storage uploads, Supabase Auth/Storage/Realtime and the existing test seams remain unchanged. Worker hosting must not introduce a service-role bypass, a demo branch in authorization, or a second database access path.

9. **Evidence and claims.** This ADR records the hosting decision, not a deployed or hosted proof. Until the S-13 plan's hosted gates are run and recorded, A2 on the Worker path, hosted Storage/Realtime/avatar proofs, dedicated-demo isolation/purge, the pilot and public enablement remain **unclaimed**. The `vinext check` 100% result is static evidence only.

## Consequences

- S-13 gains a portability phase before deployment: per-request database connection handling, a design-system token source that works without `readFileSync(process.cwd())`, Worker cron entry, env bindings and cache/revalidation resolution. These are shared in part with OpenNext if the fallback is taken.
- Developers keep `next dev`, `next build`, Vitest and Playwright as the local toolchain; Worker scripts and preview add a second build/deploy path and a separate smoke check. `pnpm-workspace.yaml` may need explicit `allowBuilds` entries for Vite/workerd/esbuild dependencies, and new dependencies are subject to the repository's pnpm trust policy.
- Cloudflare Workers Paid (about $5/month) is the expected plan for SSR and cron CPU headroom; plan limits and free-tier behavior must be confirmed in the spike rather than assumed.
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
[Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/),
[Hyperdrive + Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/),
[ARCHITECTURE](../ARCHITECTURE.md),
[ROADMAP](../ROADMAP.md),
[PROGRESS](../PROGRESS.md),
[S-13 Cloudflare/vinext plan](../plans/s13-cloudflare-vinext.md),
[ADR-0021](0021-authenticated-direct-attachment-upload.md),
[ADR-0030](0030-showcase-sandbox-lifecycle.md)
