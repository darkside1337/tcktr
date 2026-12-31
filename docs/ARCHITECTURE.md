# Tcktr — Architecture Overview

## Living documentation

This file is an orientation and index, with linked authoritative documents and ADRs owning their respective facts.

| Document                            | Owns                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| [PRD](PRD.md)                       | Product intent: requirements, priorities, personas and success criteria.          |
| [SPEC](SPEC.md)                     | The normative technical contract: schema, policies, invariants and gates.         |
| ARCHITECTURE (this file)            | Orientation and index: where things live, how pieces fit and where to read next.  |
| [ROADMAP](ROADMAP.md)               | Delivery: milestones, capability slices, order, dependencies and exit criteria.   |
| [FLOWS](FLOWS.md)                   | Information architecture: screen inventory, states, routes and journeys.          |
| [PROGRESS](PROGRESS.md)             | Current state: what exists, what has passed and what is blocked.                  |
| [AGENTS](../AGENTS.md)              | Engineering conventions and working rules.                                        |
| [SEAMS](SEAMS.md)                   | The six canonical test seams: what each catches and misses.                       |
| [CONSTRAINTS](CONSTRAINTS.md)       | The enforceable quality bar and what lowering it looks like.                      |
| [DESIGN](DESIGN.md)                 | Visual language: colour roles, typography, spacing, motion, components and voice. |
| [UI-REFERENCE](UI-REFERENCE.md)     | Screen-to-frame index, composition, geometry and code-time limits.                |
| [PORTING](PORTING.md)               | Translation procedure: build order, primitive rules and port-time limits.         |
| [ADRs](adr/README.md) (`docs/adr/`) | Decision record: context, options considered, decision and consequences.          |

Every fact has exactly one owner; other documents point to it rather than copying it. Project structure, data stores and integrations are inventory sections that are candidates for regeneration from the repository rather than hand-editing, so they cannot silently rot. Schema and grant invariants are mechanically checked by the drift gate in [SPEC §18](SPEC.md#18-migration-and-schema-workflow), making “living” a checked property for that layer.

This document is an orientation and reasoning aid. It does not supersede requirements or the technical contract: the [PRD](PRD.md) owns product intent and the [SPEC](SPEC.md) owns normative technical behaviour. References below identify the source of truth; this document explains how its parts fit together. The S-00 to S-12 vertical slices and the local Showcase/i18n work are built; S-13 Vercel Hobby hosting, the deployment and the hosted proofs remain the target until recorded (hosting decision: [ADR-0033](adr/0033-vercel-hobby-hosting.md), superseding ADR-0031/ADR-0032; demo-on-existing-project decision: [ADR-0034](adr/0034-demo-on-existing-project.md); Showcase identity/session/route/purge hardening: [ADR-0035](adr/0035-showcase-isolation-and-security-hardening.md)).

## 1. Project Structure

The layout is three layers: `app/` composes routes and HTTP endpoints, `features/` owns vertical business slices, and `lib/` supplies shared technical infrastructure. [SPEC §4.1](SPEC.md#41-three-layer-directory-structure--baseline) owns the directory tree, file conventions and the rule that feature files are created only when useful; this document does not copy the tree, so it cannot drift from the contract.

`app/` composes features; feature modules own business rules; `lib/` supplies reusable infrastructure. Keeping these boundaries prevents route shells and shared helpers from becoming competing owners of authorization or domain behaviour. No `services/`, `repositories/` or controller layer is implied. The exact conventions and prohibitions are in [SPEC §4](SPEC.md#4-application-architecture-and-code-organization).

Internationalisation (ADR-0025) adds shared infrastructure: `i18n/` for locale/config/request wiring, `messages/` for the `en`/`ar` catalogs, and `lib/i18n/` for small shared helpers (locale mapping, action-translation seam, error-to-copy resolver, formatting/bidi utilities). Feature copy remains feature-owned by namespace; `proxy.ts` stays routing-hints only. Phase 1's RTL and pseudo-RTL groundwork is in place: the root layout wraps Base UI's `DirectionProvider` and sets `dir`, and Arabic typography is scoped by `:lang(ar)`. Phase 2's error contract is in place: `lib/observability` taxonomy errors carry `{code, params}`, mutations and domain validation throw stable codes, actions resolve copy through `getActionTranslator()` and per-feature `Errors`/`Validation` namespaces, and the two client Zod forms use narrow `Validation` slices. Phase 3's Arabic catalog and UI slices and Phase 4's scoped subset are merged on `main` (`7d6bd06`, then Phase 4 `194029a`, `07e4738`, `73fb10f`, `d6b1d38`, `9e1446d`; reviewed Arabic corrections `a9a532f`). Phase 4 adds `lib/i18n/actions.ts` (`setLocaleAction`), `components/shared/locale-switcher.tsx`, `features/account/components/language-section.tsx` and the release gate (`lib/i18n/parity-config.ts`, `lib/i18n/release-check.ts`, `scripts/i18n/release-check.mts`), while release/deploy and M5 production enablement remain undone, with owner per-slice Arabic-diff review still pending. See [ADR-0025](adr/0025-internationalisation-and-arabic-support.md) and [i18n plan](plans/i18n-next-intl.md).

## 2. High-Level System Diagram

This is the C4 level 1 context, adapted from [SPEC §2](SPEC.md#2-system-context). Solid boundaries mark separate trust domains; arrows show requests or data crossing them.

```mermaid
flowchart LR
  U[User and browser]
  subgraph V[Vercel Hobby trust boundary — ADR-0033]
    A[ Tcktr Next.js application ]
  end
  subgraph S[Supabase trust boundary]
    AU[Auth]
    DB[(PostgreSQL and RLS)]
    ST[(Private Storage)]
    RT[Realtime]
  end
  U -->|HTTPS and session cookies| A
  A -->|verified identity and request-scoped DB connection| DB
  A -->|Google sign-in via PKCE and session verification| AU
  U -->|authenticated upload or signed download URL| ST
  U <-->|private notification channel| RT
  A -->|authorize uploads and sign download URLs| ST
  RT -->|notification access via database policies| DB
```

The browser can reach Supabase services directly, so the application server is not the only access path. The boundary implications and unresolved hosted role/Data API verification are tracked in [SPEC §6.2](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02) and [§20](SPEC.md#20-technical-spikes-and-release-gates). This system diagram is logical and does not imply that the hosted integration paths have already passed their spikes.

**Request path** for an authenticated database read: Proxy refreshes session cookies and provides routing hints only ([SPEC §4.2](SPEC.md#42-nextjs-execution-rules)); the server verifies the session ([SPEC §5](SPEC.md#5-identity-sessions-and-authentication)); and `lib/db` runs the query inside a request-scoped transaction under the restricted login role, switching locally to `tcktr_app` and injecting verified claims before PostgreSQL evaluates RLS ([SPEC §6.1](SPEC.md#61-required-behavior), [§6.2](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02)). The ordered transaction sequence is owned by [SPEC §6.3](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a).

## 3. Core Components

The component boundaries below describe the target runtime, not separately deployed microservices. Normative responsibilities remain in the linked SPEC sections.

### 3.1. Frontend

**Name:** Tcktr web application. **Technology/deployment:** Next.js App Router, React and TypeScript on Vercel Hobby ([ADR-0033](adr/0033-vercel-hobby-hosting.md), superseding ADR-0031/ADR-0032; [SPEC §3](SPEC.md#3-technology-baseline)); production is deployed at `https://tcktr.vercel.app` (existing deployment from `main` `1f24ed7`), with baseline smoke and pre-hardening hosted demo verification recorded in [PROGRESS](PROGRESS.md). The ADR-0035 hardening branch is not deployed; production cutover is blocked pending the approval-gated read-only audit and prerequisites in [DEPLOYMENT](DEPLOYMENT.md#demo-isolation-cutover-and-rollback).

- Server-rendered pages and feature-owned components live under `app/` and `features/*/components/`; pages compose authorized feature queries ([SPEC §4.1–4.2](SPEC.md#41-three-layer-directory-structure--baseline)).
- Server Actions adapt validated form input to mutations; they are not the authorization boundary ([SPEC §4.2](SPEC.md#42-nextjs-execution-rules)).
- Route Handlers serve non-form HTTP contracts, such as signed-download redirects. Attachment bytes bypass the app route and go to Storage ([SPEC §4.2](SPEC.md#42-nextjs-execution-rules), [§12](SPEC.md#12-storage-design--baseline--od-12-d2)).
- The browser uses Realtime for notification signals; it reloads protected data through the normal authorization path ([SPEC §13](SPEC.md#13-realtime-notifications-and-email)).

### 3.2. Backend Services

There is no separate backend service in the target design. Server-side building blocks run within the Next.js application and database:

| Building block       | Responsibility and technology                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Normative source                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Request transaction  | `lib/db` binds role and both verified claims in one transaction-local `set_config` statement, bounds connection/statement/idle waits to 10 s, and never lets pooled state outlive the transaction.                                                                                                                                                                                                                                                                                                           | [SPEC §6.3–6.4](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a)              |
| Private SQL helpers  | PostgreSQL `private` schema functions provide caller identity, visibility and explicitly privileged operations. Caller identity is resolved in the database because the app role cannot rely on `auth` schema access.                                                                                                                                                                                                                                                                                        | [SPEC §6.2–6.5](SPEC.md#65-privileged-operations-register)                                                    |
| Attachment pipeline  | App server reserves quota and returns the server-generated storage path; the browser uploads directly to Storage with its session JWT; Storage re-checks the pending reservation policy; server verifies the stored object and finalizes it, with a daily cleanup job for orphans.                                                                                                                                                                                                                           | [SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2)                                                     |
| Notification fan-out | A database transaction persists notifications alongside the triggering mutation; Realtime signals changes to the user's notification surface.                                                                                                                                                                                                                                                                                                                                                                | [SPEC §6.5](SPEC.md#65-privileged-operations-register) and [§13](SPEC.md#13-realtime-notifications-and-email) |
| Internationalisation | `i18n/` resolves request locale from cookie/`Accept-Language` (no URL prefix, no next-intl middleware), provides direction/Intl mapping and message loading; `messages/` holds feature-namespaced `en`/`ar` catalogs; `lib/i18n/` holds shared helpers (action seam, formatting, bidi). Phase 3's Arabic catalog/UI and Phase 4's switcher/release-check gate are merged on `main`; release/deploy remains pending and Arabic stays off in production until M5, with owner Arabic-diff review still pending. | [ADR-0025](adr/0025-internationalisation-and-arabic-support.md), [SPEC §3](SPEC.md#3-technology-baseline)     |

## 4. Data Stores

This section orients; [SPEC §8](SPEC.md#8-proposed-data-model) owns the domain schema, columns and constraints.

### 4.1. PostgreSQL

The PostgreSQL object set and each store's purpose are owned by [SPEC §8](SPEC.md#8-proposed-data-model); the `private` helper schema is owned by [SPEC §6.5](SPEC.md#65-privileged-operations-register). The profile is deliberately not foreign-keyed to Supabase Auth; [SPEC §8.1](SPEC.md#81-profiles) owns the rationale and exact schema choice.

### 4.2. Supabase Storage

The private `attachments` bucket holds uploaded file bytes. Metadata and lifecycle state live in PostgreSQL; the bucket is not a second source of attachment authorization or quota state ([SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2)).

### 4.3. Supabase Auth

Supabase Auth stores credentials and session identity. `profiles` is the application-owned identity record with a different retention lifecycle; the absence of a foreign key is explained in [SPEC §8.1](SPEC.md#81-profiles).

## 5. External Integrations / APIs

| Service      | Purpose and integration method                                                                                                                                                                                                                                                                                     | Trust boundary: what Tcktr does not delegate to it                                                                                                        | Authority                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase     | PostgreSQL via pooled application connection (Vercel runtime through the Supavisor transaction pooler port 6543 with `DATABASE_SSL_CA`; hosted Vercel path to be proven); Auth via SSR integration; Storage via authenticated direct uploads and signed download URLs; Realtime via private notification channels. | A valid session alone does not establish current organisation membership or capability. Storage and Realtime paths still require their own authorization. | [SPEC §5](SPEC.md#5-identity-sessions-and-authentication), [§6](SPEC.md#6-database-access-and-rls-integration), [§12](SPEC.md#12-storage-design--baseline--od-12-d2) and [§13](SPEC.md#13-realtime-notifications-and-email) |
| Vercel Hobby | Hosts the Next.js application and request handlers at `https://tcktr.vercel.app` on the Hobby plan, region `fra1`, with Git integration (production from `main`, previews from branches; [ADR-0033](adr/0033-vercel-hobby-hosting.md), superseding ADR-0031/ADR-0032).                                             | It is not a database authorization layer; attachment bytes still bypass the application route and go directly to Storage (ADR-0021).                      | [SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2), [§17](SPEC.md#17-environment-and-deployment) and [§20](SPEC.md#20-technical-spikes-and-release-gates)                                                            |

The PRD's engineering decisions register is the concise cross-document index for D-01 to D-07 ([PRD §14](PRD.md#engineering-decisions-register-d-01d-07)).

## 6. Deployment & Infrastructure

The application deploys on Vercel Hobby at `https://tcktr.vercel.app` (region `fra1`, Git integration: production from `main`, previews from branches; [ADR-0033](adr/0033-vercel-hobby-hosting.md), superseding ADR-0031/ADR-0032) and uses Supabase for database, identity, storage and Realtime services. The Showcase demo runs on the same existing production Vercel project and shared Supabase database ([ADR-0034](adr/0034-demo-on-existing-project.md), amending ADR-0030 decision 10 and ADR-0033 demo-separation constraints), with deployed Cloudflare Worker `tcktr-demo-cron` calling `/api/cron/demo` every 10 minutes; hosted demo and kill-switch verification passed before the hardening and are recorded in [PROGRESS](PROGRESS.md) (schedule verified; scheduled invocation verified (observability live tail: 2026-12-28T21:30:02Z, scheduledTime 1798493401, event cron-demo status 200, outcome ok, wallTimeMs 653, cpuTimeMs 0, stateless)). The demo uses dedicated `/demo` routes, separate named real/demo cookies and clients, marker-checked database identity, preflight-gated exact-scope purge, permanent demo upload denial and a production-audit cutover prerequisite per [ADR-0035](adr/0035-showcase-isolation-and-security-hardening.md) and [SPEC §5.1](SPEC.md#51-showcase-demo-identity-sessions-and-routes--baseline--adr-0035); residual shared-project Auth risks and cutover are owned by ADR-0035 and [DEPLOYMENT](DEPLOYMENT.md#demo-isolation-cutover-and-rollback). The hardening branch has not touched production. Local, preview/test and production environments are separated; exact environment configuration belongs to [SPEC §17](SPEC.md#17-environment-and-deployment) and the operator procedure is in [DEPLOYMENT.md](DEPLOYMENT.md). The historical Cloudflare Worker/Hyperdrive proof and failed Free-plan CPU gate are preserved in [PROGRESS](PROGRESS.md), [spikes/A2.md](spikes/A2.md) and the [historical plan](plans/s13-cloudflare-vinext.md); the Cloudflare/vinext config, worker and deploy workflow are discarded on the Vercel branch, and legacy Worker/Hyperdrive/CA remain retained pending owner approval for deletion. Hosted baseline verification is recorded in [PROGRESS](PROGRESS.md) (preview basic checks; production 45/45 smoke, tenant isolation/fixture cleanup, manual owner Google sign-in); hosted write/action, Storage/Realtime/avatar and programmatic OAuth exchange proofs remain unclaimed/pending; the [S-13 Vercel plan](plans/s13-vercel-hobby.md) owns their order and exit criteria.

Local development and CI use the Supabase CLI stack with Docker. Local PgBouncer is configured with pooling off; it cannot establish hosted Supavisor transaction-pooler behaviour. A hosted project is used on demand for the hosted-only checks ([SPEC §3](SPEC.md#3-technology-baseline) and [§20](SPEC.md#20-technical-spikes-and-release-gates)).

Database changes travel through committed, reviewed Drizzle migrations, with SQL-only objects kept alongside schema changes. `drizzle-kit push` is not the policy workflow. CI checks generated RLS coverage, explicit grants/role/helper assertions and a normalized catalogue snapshot; the full gate is specified in [SPEC §18](SPEC.md#18-migration-and-schema-workflow). This drift gate is architectural because declarative and hand-authored database objects must remain one security boundary.

The schema and application versions therefore advance together through reviewed migrations. Managed Supabase schemas such as Auth, Storage and Realtime are not generated as application-owned Drizzle schemas ([SPEC §18](SPEC.md#18-migration-and-schema-workflow)).

Hosting configuration separates client-safe publishable values from server-only database and secret credentials. Production and preview use separate environment scopes; the Showcase intentionally shares the existing Supabase project per ADR-0034/ADR-0035, with its residual Auth/rate-limit/storage risks, production-audit cutover prerequisite and quiesce-old-cron/unsafe-paths cutover ordering owned by ADR-0035 and [DEPLOYMENT](DEPLOYMENT.md#demo-isolation-cutover-and-rollback) ([SPEC §17](SPEC.md#17-environment-and-deployment)). Request-path database connections to any non-loopback host require certificate- and hostname-verified TLS pinned to `DATABASE_SSL_CA`; loopback local and CI stacks stay unencrypted ([SPEC §17](SPEC.md#17-environment-and-deployment)).

## 7. Security Considerations

This section is a map to the security contract, not a restatement of policies.

- **Authentication:** Supabase Auth sessions are verified server-side; verified email is required for invitation acceptance. Real and Showcase demo sessions use distinct named cookies/clients and dedicated route namespaces; legacy real sessions migrate to the named real cookie with refreshed tokens and legacy cookies cleared, real sign-out clears both namespaces, `/demo*` never reads/writes/migrates real cookies, and demo identity requires an admin `app_metadata` marker cross-checked against the private registry and fails closed for legacy/mismatched/orphan identities (production audit blocks cutover for unclassifiable legacy users). Switch/reset/exit use best-effort `admin.signOut` on the old demo token; unexpired stateless access JWTs remain a documented residual bounded by expiry, while DB/Storage helpers deny purged/purging/expired mappings. See [SPEC §5 and §5.1](SPEC.md#51-showcase-demo-identity-sessions-and-routes--baseline--adr-0035), [ADR-0014](adr/0014-google-only-sign-in.md) and [ADR-0035](adr/0035-showcase-isolation-and-security-hardening.md).
- **Authorization layers:** presentation, application checks, PostgreSQL controls, and Storage/Realtime checks each have a distinct role. RLS is the database floor, while application checks provide clear operation-level outcomes. See [SPEC §7.3–7.4](SPEC.md#73-authorization-layers).
- **Identity in RLS:** policies use the private caller helper rather than `auth.uid()`; the hosted `auth`-schema limitation is owned by [SPEC §6.2](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02), and the D1 decision is recorded in [PRD §14](PRD.md#engineering-decisions-register-d-01d-07). Hot `tcktr_app` policies use the uncorrelated `STABLE` `SECURITY DEFINER` set-returning membership/ticket helpers (`my_active_staff_org_ids()`, `my_active_admin_or_owner_org_ids()`, `my_active_customer_org_ids()`, `my_customer_ticket_ids()`), evaluated once per statement via `IN (SELECT * FROM ...)`; boolean helpers remain for triggers, RPCs, storage/authenticated paths and tests. The 19 rewritten policies keep their names, roles and commands; `notifications_select_authenticated`, storage and realtime policies are unchanged, while `audit_events_insert` is hardened in [SPEC §8.8](SPEC.md#88-audit_events--baseline--od-06-od-07).
- **Single predicate ownership:** a visibility rule should have one implementation and policy/tests should call or exercise that implementation. Copying a rule into parallel policy predicates creates drift: one path can continue to allow access after another is corrected. The SPEC's shared-helper examples and policy ownership are in [SPEC §6.5](SPEC.md#65-privileged-operations-register).
- **Privileged functions:** the no-user-id-argument invariant for `SECURITY DEFINER` helpers callable by ordinary roles, its security rationale and grants are normative in [SPEC §6.5](SPEC.md#65-privileged-operations-register).
- **Tenant and file data:** RLS and tenant-aware relational integrity protect database access; private Storage, authenticated upload policies and short-lived signed download URLs protect file access. Demo identities are permanently denied uploads at application, database and Storage boundaries; purge is preflight-gated to the exact registered organisation with strict delete scope and bounded storage reconciliation. Details are in [SPEC §7](SPEC.md#7-multi-tenancy-and-authorization-model), [§8](SPEC.md#8-proposed-data-model), [§12](SPEC.md#12-storage-design--baseline--od-12-d2) and [§6.5](SPEC.md#65-privileged-operations-register).
- **Fail-closed and drift controls:** default database connections must not expose domain tables, and CI detects missing RLS/grant protections. See [SPEC §6.1](SPEC.md#61-required-behavior), [§6.2](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02) and [§18](SPEC.md#18-migration-and-schema-workflow).

These layers are intentionally overlapping. UI hiding is usability, application authorization is operation context, RLS constrains database rows, and Storage/Realtime run through their own service paths. Removing one layer either exposes an alternate path or makes failures harder to contain; the specific acceptance gates are linked above.

Trust in an identifier is never sufficient on its own: a slug, ticket number, attachment identifier or recipient ID may select a resource, but current membership and the resource's visibility still determine access. This is why direct service paths must be tested alongside the app's own actions and queries ([SPEC §2](SPEC.md#2-system-context), [§7](SPEC.md#7-multi-tenancy-and-authorization-model), [§12](SPEC.md#12-storage-design--baseline--od-12-d2) and [§13](SPEC.md#13-realtime-notifications-and-email)).

## 8. Development & Testing Environment

The application shell exists and is runnable: `pnpm run dev`, `pnpm run build`, `pnpm run start`, `pnpm run format` and `pnpm run format:check` are the current commands ([package.json](../package.json)). The hosted Supabase project is linked with Google as the only auth provider, and the local Supabase stack used for local development and CI has run. Tests and lint run with `pnpm run test:unit`, `pnpm run test:integration`, `pnpm run test:e2e` and `pnpm run lint`; `pnpm run verify` runs the static checks and both Vitest projects, and `pnpm run verify:full` adds the browser suite. CI's static job runs format, typecheck, lint, `pnpm run build` and `test:unit`; the unit project includes feature/app `.test.ts[x]` files and `tests/unit/**`. [PROGRESS](PROGRESS.md) records current state.

- Start the local Supabase stack with `pnpm db:start`, and stop it with `pnpm db:stop`. It supports local RLS and database integration tests; it does not prove hosted pooler behaviour ([SPEC §3](SPEC.md#3-technology-baseline) and [§20](SPEC.md#20-technical-spikes-and-release-gates)).
- Use Vitest for feature unit and PostgreSQL/Supabase-role integration suites, including `pgTAP` where specified ([SPEC §15](SPEC.md#15-testing-strategy)).
- Use Playwright for cross-feature user journeys and multi-tenant security coverage ([SPEC §15](SPEC.md#15-testing-strategy)).
- Mark hosted-only checks `@hosted`; they use the on-demand hosted project for Supavisor, Auth session and Storage/Realtime behaviour. Local results are not substitutes ([SPEC §3](SPEC.md#3-technology-baseline) and [§20](SPEC.md#20-technical-spikes-and-release-gates)).
- CI runs the schema and grant drift gate described in [SPEC §18](SPEC.md#18-migration-and-schema-workflow). It runs as `pnpm run db:gate`, with `pnpm run db:gate:selftest` proving the gate rejects a deliberate mutation. The database job runs `db:gate`/`selftest` and `test:integration`; the e2e job runs Playwright.
- The integration suite should exercise real PostgreSQL roles and claims, not mocks, for tenant isolation and helper grants ([SPEC §15](SPEC.md#15-testing-strategy)).
- E2E journeys cover organisation switching, invitation onboarding and conversations today; attachment access, notification delivery, membership revocation and account deletion are covered as their slices land ([SPEC §15](SPEC.md#15-testing-strategy)).
- Hosted tests are deliberately on-demand: they depend on hosted service behaviour and should not be reported as proved by local PgBouncer or local mail capture ([SPEC §3](SPEC.md#3-technology-baseline) and [§20](SPEC.md#20-technical-spikes-and-release-gates)).

## 9. Future Considerations / Roadmap

This section records architectural change points and open verification, not a release plan. [ROADMAP.md](ROADMAP.md) owns product release sequencing.

| Change point                 | Why the design may change                                                                                                                                                                                                                       | Current evidence or decision gate                                                                                                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drizzle v1 release candidate | Declarative RLS support is the reason for the exact v1 pin. The revert decision is taken at the end of the Foundation milestone, once the first schema, roles and policies exist; later than that and the blast radius is every table.          | [PRD D7](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §3](SPEC.md#3-technology-baseline), [§6.6](SPEC.md#66-fallback-strategy--baseline) and [§19](SPEC.md#19-architecture-decision-records-required) |
| Signed upload authorization  | Historical Spike C resolved signed-upload `INSERT` policy behavior (Branch B); production now uses authenticated direct uploads with the `P-18` reservation policy and daily cleanup (ADR-0021), with hosted Storage proofs still unclaimed.    | [SPEC §12 and TQ-19](SPEC.md#12-storage-design--baseline--od-12-d2), [Spike C](SPEC.md#spike-c--storage-quota--realtime-notifications), [ADR-0021](adr/0021-authenticated-direct-attachment-upload.md)          |
| Hosted verification          | Local PgBouncer cannot settle custom-role behaviour through hosted Supavisor; hosted checks remain necessary and are recorded in [PROGRESS](PROGRESS.md).                                                                                       | [PRD D5](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates)                                                                                             |
| Audit write paths            | If a second write path to tickets is introduced, application-written audit events alone no longer cover every mutation; the SPEC makes a deferred constraint trigger mandatory at that boundary.                                                | [SPEC §19, ADR 7](SPEC.md#19-architecture-decision-records-required), [SPEC TQ-06](SPEC.md#21-open-technical-questions)                                                                                         |
| Request-scoped role switch   | If hosted transaction pooling cannot reliably preserve transaction-local role and claims, the app changes to user-JWT Supabase access and database triggers/RPCs for workflow invariants. RLS is not weakened to preserve the current ORM path. | [SPEC §6.6 and Spike A0/A2](SPEC.md#66-fallback-strategy--baseline)                                                                                                                                             |

These are not approvals to change the design. Each transition is contingent on the named evidence; the SPEC retains the technical contract and the corresponding ADR records decision context and consequences.

## 10. Project Identification

| Field          | Value                                   |
| -------------- | --------------------------------------- |
| Project        | Tcktr — multi-tenant helpdesk SaaS      |
| Repository URL | `git@github.com:darkside1337/tcktr.git` |
| Last updated   | 2026-12-30                              |

## 11. Glossary / Acronyms

Short orientation vocabulary only; [PRD §6](PRD.md#6-product-concepts-and-terminology) owns the full product glossary. Technical terms such as RLS, the Data API, the service role, Supavisor and the drift gate are defined where the SPEC uses them, notably [SPEC §6](SPEC.md#6-database-access-and-rls-integration) and [§18](SPEC.md#18-migration-and-schema-workflow).

## 12. Architecture Decisions

Canonical records for choices whose rationale is not reconstructable from outcome-only specifications live under `docs/adr/NNNN-title.md`; identifiers follow [SPEC §19](SPEC.md#19-architecture-decision-records-required). The decision index is maintained in [docs/adr/README.md](adr/README.md).

Rejected alternatives and reversal consequences belong in each ADR; this index deliberately does not duplicate them.
