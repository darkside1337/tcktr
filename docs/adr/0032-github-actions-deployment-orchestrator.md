---
id: ADR-0032
title: GitHub Actions deployment orchestrator for Cloudflare Workers
status: Accepted
date: 2026-12-27
deciders: project owner
supersedes: none
affects: [SPEC §17, SPEC §19, SPEC §20, PROGRESS, S-13 plan]
---

## Context

[ADR-0031](0031-cloudflare-workers-vinext-hosting.md) selects Cloudflare Workers + `vinext` on the Workers Free plan as the spike-gated S-13 hosting target, with OpenNext as the fallback, dedicated normal and demo Workers with separate Supabase projects, and Worker build/deploy through the generated vinext wrapper script. It does not fix how normal and demo deployments are orchestrated, gated, supplied with environment-specific build values and runtime secrets, or rolled back.

The owner approved a GitHub Actions deployment orchestrator contract on 2026-12-27. This ADR records that decision. It adds to ADR-0031 without reversing any hosting, database, caching, cron or Free-plan decision; it does not edit ADR-0031. Workflow implementation is deferred to Phase 4 of the [S-13 plan](../plans/s13-cloudflare-vinext.md); no deploy workflow exists yet, and this ADR makes no deployed or hosted-proof claim.

## Decision

1. **Canonical orchestrator and gate.** GitHub Actions is the canonical deployment orchestrator and gating layer for the normal Worker and the dedicated demo Worker. The generated vinext wrapper script performs the Worker build+deploy (the generated scripts visible in the working-tree `package.json` are `dev:vinext`, `build:vinext`, `start:vinext` and `deploy:vinext`, with `deploy:vinext` running `vinext-cloudflare deploy`; exact names and modes must be re-confirmed against the Phase 2 output during Phase 4). `cf` remains the tool for resources, secrets, Hyperdrive, observability and inspection. There is no Cloudflare Git integration or Workers Builds integration.
2. **Gate order and no PR/fork deploys.** Deployment workflows run only after the existing static, database and full CI jobs pass. They never deploy on pull requests or forks. Workflow files are plan/CI artifacts, not deployment evidence; hosted claims still require recorded runs and gates.
3. **Two protected GitHub Environments.** `production` owns the normal Worker and `demo` owns the dedicated demo Worker. Each environment holds its own Supabase/build settings and separate runtime secrets. Normal and demo have **separate build+deploy jobs** because `NEXT_PUBLIC_*` values, including `NEXT_PUBLIC_APP_URL`, are inlined at build time and the built artifact must match its environment.
4. **Secrets, permissions and concurrency.** Each environment supplies a least-privilege `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, plus environment-specific Supabase/build variables or secrets. Worker runtime secrets are injected through `bindings.secret()`/secrets-file flows and never committed. The workflow uses minimal `contents: read` permissions, never prints secrets to logs, sets a concurrency group per environment and requires reviewers on protected environments.
5. **Dispatch-first rollout.** The first hosted deploys are `workflow_dispatch` only: the normal Worker first, for the Free-plan CPU feasibility gate, and the demo Worker after. Automatic deploy on push to `main` for the normal Worker is enabled only after the Free-plan CPU gate passes. The demo Worker remains protected/manual initially; this decision does not add automatic demo deployment.
6. **Independent rollback.** Normal and demo Worker versions roll back independently, and database migrations roll back independently per environment. Phase 4 documents both rollback paths before hosted proofs; Phase 7 reproduces them in the README.

## Consequences

- Phase 4 implements the workflow with separate normal/demo build+deploy jobs, protected-environment settings, run gating, concurrency and reviewer controls; Phases 5 and 6 require `workflow_dispatch`-only first deploys and independent rollback; Phase 7 documents deployment and rollback.
- Secret issuance and rotation move into the protected GitHub Environments (with the Worker bindings/secrets maintained per environment), while operator inspection and resource management stay with `cf`/Cloudflare MCP.
- A misconfigured environment or build-time `NEXT_PUBLIC_*` value can target the wrong origin/project, so environment separation, required reviewers, per-environment concurrency and separate builds are controls rather than convenience.
- No other ADR-0031 decision changes: hosting target/fallback, cache-disabled Hyperdrive, Worker database lifecycle, Free-plan-only constraint and the dedicated Showcase boundary remain as recorded there and in [ADR-0030](0030-showcase-sandbox-lifecycle.md).

## References

[ADR-0031](0031-cloudflare-workers-vinext-hosting.md),
[ADR-0030](0030-showcase-sandbox-lifecycle.md),
[SPEC §17](../SPEC.md#17-environment-and-deployment),
[SPEC §19](../SPEC.md#19-architecture-decision-records-required),
[SPEC §20](../SPEC.md#20-technical-spikes-and-release-gates),
[S-13 Cloudflare/vinext plan](../plans/s13-cloudflare-vinext.md),
[PROGRESS](../PROGRESS.md)
