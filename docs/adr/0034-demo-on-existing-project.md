---
id: ADR-0034
title: Showcase demo on the existing Vercel project and Supabase database
status: Accepted
date: 2026-12-28
deciders: project owner
supersedes: ADR-0030 (decision 10 only), ADR-0033 (demo-separation constraints only)
affects:
  [
    SPEC §3,
    SPEC §12,
    SPEC §17,
    SPEC §19,
    SPEC §20,
    ARCHITECTURE,
    DEPLOYMENT,
    ROADMAP,
    PROGRESS,
    S-13 plan,
    portfolio showcase plan,
  ]
---

## Context

[ADR-0030](0030-showcase-sandbox-lifecycle.md) decision 10 required the hosted
Showcase to run in its own disposable Supabase project and deployment, separate
from real accounts. [ADR-0033](0033-vercel-hobby-hosting.md) kept normal
production at `DEMO_ENABLED=0` and required a separate demo Vercel
project/deployment, a dedicated demo Supabase project and an external scheduler
every 10 minutes before demo enablement. No separate demo projects were
provisioned and no scheduler was configured.

On 2026-12-28 the owner made a deliberate departure: the Showcase demo runs on
the **existing** Vercel project `tcktr` (`https://tcktr.vercel.app`) and the
**existing** Supabase project `mxkjvdiukaibfgsustwy`. Hosted data is the
owner's test data; no separate demo Vercel project or Supabase project will be
created. The owner also decided demo is enabled **before the pilot**. This ADR
accepts the resulting risks; it is not a claim that other launch gates passed.

Safety review before adoption confirmed: `/login` and `/auth/callback` are
unaffected and direct routes still work; purge deletes only demo-created
deterministic `@demo.invalid` Auth users and snapshots the registry
organisation, persona organisations and storage paths; demo seeding never
mutates existing organisations and picks only free slugs; RLS, policies and
grants are unchanged. The shared `sb-*` Supabase Auth cookie caveat remains and
is accepted below.

## Decision

1. **Shared Vercel project and Supabase database.** The Showcase runs on the
   existing production Vercel project `tcktr` and existing Supabase project
   `mxkjvdiukaibfgsustwy`; preview deployments stay at `DEMO_ENABLED=0`.
   Production sets `DEMO_ENABLED=1` (production scope only),
   `DEMO_UPLOADS_ENABLED=0`, leaves `DEMO_SIGN_IN_URL` unset and reuses the
   existing `CRON_SECRET`, database and Supabase credentials. With
   `DEMO_SIGN_IN_URL` unset the lobby hides its Sign in link; the owner
   navigates to `/login` directly. No schema, RLS, policy or grant change is
   part of this decision.

2. **External scheduler and lazy sweep fallback.** A new Cloudflare scheduled
   Worker `tcktr-demo-cron` with cron `*/10 * * * *` is to call
   `GET https://tcktr.vercel.app/api/cron/demo` with
   `Authorization: Bearer CRON_SECRET`. The Worker binds `CRON_SECRET` as a
   Worker secret, logs the response status and does not expose the secret. The
   legacy Cloudflare `tcktr` Worker, Hyperdrive and CA stay retained and
   untouched pending separate retirement approval. `/api/cron/demo` keeps its
   blank-401-without-secret and idempotent bounded, resumable sweep contract;
   it remains out of `vercel.json` because Vercel Hobby cron is daily-only.
   The bounded lazy sweep at demo start/switch/reset remains the fallback when
   the scheduler fails or misses a run, so expired assignments do not wait
   indefinitely to free cap slots; failed purges keep their snapshot and are
   retried by the next sweep or lazy pass.

3. **Required fixes for the shared deployment.** The avatar upload Server
   Action refuses uploads when demo is enabled and uploads are off, matching
   the attachment refusal. Client IP derivation for the per-IP issuance limit
   prefers `x-vercel-forwarded-for`, then `x-forwarded-for`, then `x-real-ip`,
   taking the rightmost valid IP so a visitor-forged leftmost chain entry is
   not trusted behind an appending proxy.

4. **Demo before pilot, other gates open.** Enabling demo before the pilot is
   an owner decision and sequencing change only. It does not mark any other
   launch gate passed or claimed: write Server Actions/mutations,
   attachments/avatars/Storage/Realtime hosted proofs, programmatic OAuth
   exchange proof, Phase 7 README/ERD/screenshots/video/clean-clone quickstart,
   pilot, public enablement, Arabic/M5 and Cloudflare deletion (legacy
   Worker/Hyperdrive/CA) remain open/unclaimed.

5. **Kill switch.** Setting `DEMO_ENABLED=0` and redeploying restores the
   normal `/` redirect and product routes, makes demo routes 404, and restores
   normal attachment/avatar handling. The scheduler may remain running while
   demo is off (the cron route stays protected, bounded and idempotent) or its
   trigger may be removed.

## Options considered

- **Separate demo Vercel project and disposable Supabase project (original
  ADR-0030/ADR-0033 boundary).** Rejected: extra projects and credentials for a
  portfolio showcase whose hosted data is the owner's test data; the isolation
  benefits are traded for the accepted shared-project risks below.
- **Vercel Hobby demo cron every 10 minutes.** Rejected: Hobby allows daily
  best-effort cron only; the legacy Cloudflare app Worker failed the Free CPU
  gate and Workers Paid is not approved.
- **Lazy sweep only, no external scheduler.** Rejected: expired or stale
  assignments could hold one of the 8 active-cap slots until the next demo
  action. The Cloudflare scheduler plus bounded lazy fallback is chosen.
- **Disable uploads only for demo personas.** Rejected: `DEMO_UPLOADS_ENABLED=0`
  already refuses uploads globally while demo is enabled; accepting that global
  effect is simpler than adding demo branches to real-org upload authorization.
- **CAPTCHA/Turnstile now.** Deferred: abuse protection is revisited only if
  abuse appears; no CAPTCHA is added for this launch.

## Consequences

- ADR-0030 decision 10 and ADR-0033's demo-separation constraints are amended
  or superseded only as recorded here; both files remain append-only and
  unchanged. The rest of ADR-0033 (Vercel Hobby, `fra1`, Supavisor pooler on
  port 6543, `DATABASE_SSL_CA`, daily attachments cron, one `CRON_SECRET`,
  legacy Cloudflare retention) and ADR-0030's sandbox lifecycle, limits,
  privileged operations and purge ordering remain in force.
- Accepted risks:
  - Normal `/` becomes the Showcase lobby for every visitor while demo is on.
  - Unset `DEMO_SIGN_IN_URL` hides the lobby Sign in link; the owner uses
    `/login` directly.
  - Shared Supabase Auth cookie name `sb-*`: demo start/switch overwrites an
    owner session in the same browser and Exit clears `sb-*` cookies, logging
    the owner out; a lingering valid demo assignment cookie can also render
    demo chrome around real-organisation pages while RLS still bounds data.
  - Shared Auth/database/Storage/purge blast radius: demo users share the
    project with owner accounts; normal purge is scoped to deterministic
    `@demo.invalid` users and snapshot organisations/storage paths, but a demo
    persona added to a real organisation puts that organisation in purge scope.
  - `DEMO_UPLOADS_ENABLED=0` disables attachments and avatar uploads globally,
    including real organisations, while demo is on.
  - Known bounded purge race: an organisation created between the purge
    snapshot and Auth-user deletion can escape snapshot scope (inherent in the
    ADR-0030 snapshot/Auth-delete ordering).
  - No real emails are sent (synthetic confirmed `@demo.invalid` identities, no
    SMTP); no CAPTCHA is present; rightmost-IP header parsing improves per-IP
    accounting on Vercel but cannot stop arbitrary headers outside Vercel or a
    trusted proxy.
- Verification status: **pending**. Deploy with `DEMO_ENABLED=0` first and
  verify normal `/`, `/login`, the scheduler with demo off, and the existing
  owner baseline; then set `DEMO_ENABLED=1` on production only, redeploy, and
  run the full hosted demo verification (lobby, start, mission, persona switch,
  reset, exit, purge/cron, caps/limits, upload refusal, cookies/no-store,
  `/login`, and owner accounts/organisations unchanged), then verify kill
  switch off and restore on. Record results in [PROGRESS](../PROGRESS.md); do
  not claim them passed before they are recorded.
- Rotating `CRON_SECRET` requires updating the Vercel production variable and
  redeploying, and updating the Cloudflare `tcktr-demo-cron` Worker secret in
  the same change. Retiring or deleting `tcktr-demo-cron` is separate from the
  retained legacy Cloudflare resources.

## References

[SPEC §3](../SPEC.md#3-technology-baseline),
[SPEC §12](../SPEC.md#12-storage-design--baseline--od-12-d2),
[SPEC §17](../SPEC.md#17-environment-and-deployment),
[SPEC §19](../SPEC.md#19-architecture-decision-records-required),
[SPEC §20](../SPEC.md#20-technical-spikes-and-release-gates),
[DEPLOYMENT](../DEPLOYMENT.md), [ARCHITECTURE](../ARCHITECTURE.md),
[ROADMAP](../ROADMAP.md), [PROGRESS](../PROGRESS.md),
[S-13 Vercel Hobby plan](../plans/s13-vercel-hobby.md),
[portfolio showcase plan](../plans/portfolio-showcase.md),
[ADR-0030](0030-showcase-sandbox-lifecycle.md),
[ADR-0033](0033-vercel-hobby-hosting.md)
