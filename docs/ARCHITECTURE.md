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

This document is an orientation and reasoning aid. It does not supersede requirements or the technical contract: the [PRD](PRD.md) owns product intent and the [SPEC](SPEC.md) owns normative technical behaviour. References below identify the source of truth; this document explains how its parts fit together. Only the design-system shell exists today, so paths and runtime flows describe the target architecture.

## 1. Project Structure

The tree below projects the target layout from [SPEC §4.1](SPEC.md#41-three-layer-directory-structure--baseline). Only the shell exists today, so treat any path you cannot find as planned rather than missing. That section also governs when individual feature files should be omitted: create only useful files, not placeholders.

```text
app/                              # Thin App Router composition and HTTP endpoints
├── (auth)/                       # Authentication pages
├── o/[orgSlug]/                  # Organisation-scoped pages; layout is presentation only
├── account/                      # Account pages
├── invite/[token]/               # Invitation acceptance page
└── api/                          # Optional Route Handlers for non-form HTTP contracts

features/                         # Vertical feature ownership: UI, validation, reads and writes
├── tickets/                      # Ticket workflows; representative optional feature shape
│   ├── components/                # Optional feature-owned Server/Client Components
│   ├── actions.ts                 # Optional Server Action adapters
│   ├── mutations.ts               # Optional server-only writes and domain operations
│   ├── queries.ts                 # Optional server-only authorized reads
│   ├── schemas.ts                 # Optional browser-safe Zod schemas and types
│   └── tests/                     # Optional colocated unit and integration tests
├── organizations/                # Organisation workflows
├── memberships/                   # Membership workflows
├── invitations/                   # Invitation workflows
├── conversations/                 # Messages, internal notes and replies
├── attachments/                   # Attachment authorization and lifecycle
├── notifications/                 # Persistent notification workflows and UI
├── audit/                         # Audit history
└── account/                       # Profile and account deletion workflows

lib/                               # Shared technical infrastructure, not feature workflows
├── auth/                          # Supabase SSR clients and verified session helpers
├── tenant/                        # Organisation slug and membership context
├── permissions/                   # Capability matrix and role helpers
├── db/                            # Sole request-connection and RLS transaction boundary
├── storage/                       # Signed URL and file-signature helpers
├── rate-limit/                    # Per-user rate-limiting primitives
└── observability/                 # Structured logging and typed errors

components/
├── ui/                            # Generic interface primitives
└── shared/                        # Cross-feature navigation and layout chrome

drizzle/
└── migrations/                    # Reviewed schema, grants, private helpers and other SQL changes

tests/
└── e2e/                           # Cross-feature Playwright journeys and security tests
```

`app/` composes features; feature modules own business rules; `lib/` supplies reusable infrastructure. Keeping these boundaries prevents route shells and shared helpers from becoming competing owners of authorization or domain behaviour. The tree omits individual route files and most feature internals to stay navigable. The feature subfiles are optional and created only when useful; no `services/`, `repositories/` or controller layer is implied. The exact conventions and prohibitions are in [SPEC §4](SPEC.md#4-application-architecture-and-code-organization).

## 2. High-Level System Diagram

This is the C4 level 1 context, adapted from [SPEC §2](SPEC.md#2-system-context). Solid boundaries mark separate trust domains; arrows show requests or data crossing them.

```mermaid
flowchart LR
  U[User and browser]
  subgraph V[Vercel trust boundary]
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
  U -->|signed upload or download URL| ST
  U <-->|private notification channel| RT
  A -->|authorize and mint signed URLs| ST
  RT -->|notification access via database policies| DB
```

The browser can reach Supabase services directly, so the application server is not the only access path. The boundary implications and unresolved hosted role/Data API verification are tracked in [SPEC §6.2 and §20](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02). This system diagram is logical and does not imply that the hosted integration paths have already passed their spikes.

**Request path** for an authenticated database read:

1. Proxy refreshes session cookies and provides routing hints; it is not the authorization boundary ([SPEC §4.2](SPEC.md#42-nextjs-execution-rules)).
2. The server verifies the session and supplies verified claims ([SPEC §5](SPEC.md#5-identity-sessions-and-authentication)).
3. `lib/db` opens a request-scoped transaction using the restricted login role ([SPEC §6.3](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a)).
4. The transaction locally switches to `tcktr_app` ([SPEC §6.2–6.3](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02)).
5. Verified claims are injected into transaction-local settings ([SPEC §6.3](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a)).
6. PostgreSQL evaluates the query under RLS and the selected database identity ([SPEC §6.1–6.3, §7](SPEC.md#61-required-behavior)).
7. The transaction commits or rolls back, releases the connection and returns the authorized result ([SPEC §6.3](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a)).

## 3. Core Components

The component boundaries below describe the target runtime, not separately deployed microservices. Normative responsibilities remain in the linked SPEC sections.

### 3.1. Frontend

**Name:** Tcktr web application. **Technology/deployment:** Next.js App Router, React and TypeScript on Vercel ([SPEC §3](SPEC.md#3-technology-baseline)).

- Server-rendered pages and feature-owned components live under `app/` and `features/*/components/`; pages compose authorized feature queries ([SPEC §4.1–4.2](SPEC.md#41-three-layer-directory-structure--baseline)).
- Server Actions adapt validated form input to mutations; they are not the authorization boundary ([SPEC §4.2](SPEC.md#42-nextjs-execution-rules)).
- Route Handlers serve non-form HTTP contracts, such as signed-download redirects. Attachment bytes bypass the app route and go to Storage ([SPEC §4.2 and §12](SPEC.md#12-storage-design--baseline--od-12-d2)).
- The browser uses Realtime for notification signals; it reloads protected data through the normal authorization path ([SPEC §13](SPEC.md#13-realtime-notifications-and-email)).

### 3.2. Backend Services

There is no separate backend service in the target design. Server-side building blocks run within the Next.js application and database:

| Building block       | Responsibility and technology                                                                                                                                                                                         | Normative source                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Request transaction  | `lib/db` binds verified claims to transaction-local PostgreSQL role/context using Drizzle and `node-postgres`; pooled connection state must not outlive the transaction.                                              | [SPEC §6.3–6.4](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a) |
| Private SQL helpers  | PostgreSQL `private` schema functions provide caller identity, visibility and explicitly privileged operations. Caller identity is resolved in the database because the app role cannot rely on `auth` schema access. | [SPEC §6.2–6.5](SPEC.md#65-privileged-operations-register)                                       |
| Attachment pipeline  | App server reserves quota and issues a Storage upload target; Storage receives bytes; server verifies the stored object and finalizes it.                                                                             | [SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2)                                        |
| Notification fan-out | A database transaction persists notifications alongside the triggering mutation; Realtime signals changes to the user's notification surface.                                                                         | [SPEC §6.5 and §13](SPEC.md#13-realtime-notifications-and-email)                                 |

## 4. Data Stores

This is a name-and-purpose index only. [SPEC §8](SPEC.md#8-proposed-data-model) owns the domain schema, columns and constraints.

### 4.1. PostgreSQL

| Store/object          | Purpose                                               | Authority                                                    |
| --------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| `profiles`            | Application profile and retained actor identity       | [SPEC §8.1](SPEC.md#81-profiles)                             |
| `organizations`       | Tenant identity and organisation-level state          | [SPEC §8.2](SPEC.md#82-organizations)                        |
| `memberships`         | User participation and role within an organisation    | [SPEC §8.3](SPEC.md#83-memberships)                          |
| `invitations`         | Controlled onboarding into an organisation            | [SPEC §8.4](SPEC.md#84-invitations--baseline--od-01-od-08)   |
| `tickets`             | Customer support work items                           | [SPEC §8.5](SPEC.md#85-tickets--baseline--od-03-od-05-od-13) |
| `messages`            | Public replies and staff-only conversation notes      | [SPEC §8.6](SPEC.md#86-messages--baseline--od-02)            |
| `message_attachments` | Attachment metadata and lifecycle records             | [SPEC §8.7](SPEC.md#87-message_attachments--baseline--od-12) |
| `audit_events`        | Append-only organisation and ticket history           | [SPEC §8.8](SPEC.md#88-audit_events--baseline--od-06-od-07)  |
| `notifications`       | Persistent, access-checked user notification records  | [SPEC §8.9](SPEC.md#89-notifications--baseline--od-09-od-11) |
| `private` schema      | Restricted database helpers and privileged operations | [SPEC §6.3–6.5](SPEC.md#65-privileged-operations-register)   |

The profile is deliberately not foreign-keyed to Supabase Auth: retained and anonymized history must survive identity deletion. The rationale and exact schema choice are owned by [SPEC §8.1](SPEC.md#81-profiles).

### 4.2. Supabase Storage

The private `attachments` bucket holds uploaded file bytes. Metadata and lifecycle state live in PostgreSQL; the bucket is not a second source of attachment authorization or quota state ([SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2)).

### 4.3. Supabase Auth

Supabase Auth stores credentials and session identity. `profiles` is the application-owned identity record with a different retention lifecycle; the absence of a foreign key is explained in [SPEC §8.1](SPEC.md#81-profiles).

## 5. External Integrations / APIs

| Service  | Purpose and integration method                                                                                                               | Trust boundary: what Tcktr does not delegate to it                                                                                                        | Authority                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Supabase | PostgreSQL via pooled application connection; Auth via SSR integration; Storage via signed URLs; Realtime via private notification channels. | A valid session alone does not establish current organisation membership or capability. Storage and Realtime paths still require their own authorization. | [SPEC §§5–6, 12–13](SPEC.md#5-identity-sessions-and-authentication) |
| Vercel   | Hosts the Next.js application and request handlers.                                                                                          | It is not a database authorization layer; its request body limit also rules out proxying attachment bytes in the selected design.                         | [SPEC §12 and §17](SPEC.md#17-environment-and-deployment)           |

The PRD's engineering decisions register is the concise cross-document index for D-01 to D-07 ([PRD §14](PRD.md#engineering-decisions-register-d-01d-07)).

## 6. Deployment & Infrastructure

The target deploys the Next.js application on Vercel and uses Supabase for database, identity, storage and Realtime services. Local, preview/test and production environments are separated; exact environment configuration belongs to [SPEC §17](SPEC.md#17-environment-and-deployment).

Local development and CI use the Supabase CLI stack with Docker. Local PgBouncer is configured with pooling off; it cannot establish hosted Supavisor transaction-pooler behaviour. A hosted project is used on demand for the hosted-only checks ([SPEC §3, §20](SPEC.md#20-technical-spikes-and-release-gates)).

Database changes travel through committed, reviewed Drizzle migrations, with SQL-only objects kept alongside schema changes. `drizzle-kit push` is not the policy workflow. CI checks generated RLS coverage, explicit grants/role/helper assertions and a normalized catalogue snapshot; the full gate is specified in [SPEC §18](SPEC.md#18-migration-and-schema-workflow). This drift gate is architectural because declarative and hand-authored database objects must remain one security boundary.

The schema and application versions therefore advance together through reviewed migrations. Managed Supabase schemas such as Auth, Storage and Realtime are not generated as application-owned Drizzle schemas ([SPEC §18](SPEC.md#18-migration-and-schema-workflow)).

Hosting configuration separates client-safe publishable values from server-only database and secret credentials. Production and preview must not share identity, database or Storage state ([SPEC §17](SPEC.md#17-environment-and-deployment)).

## 7. Security Considerations

This section is a map to the security contract, not a restatement of policies.

- **Authentication:** Supabase Auth sessions are verified server-side; verified email is required for invitation acceptance. See [SPEC §5](SPEC.md#5-identity-sessions-and-authentication) and [ADR-0014](adr/0014-google-only-sign-in.md) (Google-only sign-in; no Auth email in v1).
- **Authorization layers:** presentation, application checks, PostgreSQL controls, and Storage/Realtime checks each have a distinct role. RLS is the database floor, while application checks provide clear operation-level outcomes. See [SPEC §7.3–7.4](SPEC.md#73-authorization-layers).
- **Identity in RLS:** hosted Supabase does not grant the application role usable `auth` schema access. Policies use the private caller helper; the D1 decision is recorded in [PRD §14](PRD.md#engineering-decisions-register-d-01d-07) and implemented normatively in [SPEC §6.2–6.3](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a).
- **Single predicate ownership:** a visibility rule should have one implementation and policy/tests should call or exercise that implementation. Copying a rule into parallel policy predicates creates drift: one path can continue to allow access after another is corrected. The SPEC's shared-helper examples and policy ownership are in [SPEC §6.5 and §7.4](SPEC.md#65-privileged-operations-register).
- **Privileged functions:** the standing no-user-id-argument invariant applies to `SECURITY DEFINER` helpers callable by ordinary roles. Its security rationale and grants are normative in [SPEC §6.5](SPEC.md#65-privileged-operations-register).
- **Tenant and file data:** RLS and tenant-aware relational integrity protect database access; private Storage and short-lived signed URLs protect file access. Details are in [SPEC §7–8 and §12](SPEC.md#7-multi-tenancy-and-authorization-model).
- **Fail-closed and drift controls:** default database connections must not expose domain tables, and CI detects missing RLS/grant protections. See [SPEC §6.1–6.2 and §18](SPEC.md#61-required-behavior).

These layers are intentionally overlapping. UI hiding is usability, application authorization is operation context, RLS constrains database rows, and Storage/Realtime run through their own service paths. Removing one layer either exposes an alternate path or makes failures harder to contain; the specific acceptance gates are linked above.

Trust in an identifier is never sufficient on its own: a slug, ticket number, attachment identifier or recipient ID may select a resource, but current membership and the resource's visibility still determine access. This is why direct service paths must be tested alongside the app's own actions and queries ([SPEC §2, §7, §12–13](SPEC.md#7-multi-tenancy-and-authorization-model)).

## 8. Development & Testing Environment

The application shell exists and is runnable: `pnpm run dev`, `pnpm run build`, `pnpm run start`, `pnpm run format` and `pnpm run format:check` are the current commands. The database, auth, test and lint toolchain is not installed yet; its commands are added with the first slice (S-00) rather than inferred here.

- Start the local Supabase stack through the CLI and Docker once scaffolded. It supports local RLS and database integration tests; it does not prove hosted pooler behaviour ([SPEC §3 and §20](SPEC.md#20-technical-spikes-and-release-gates)).
- Use Vitest for feature unit and PostgreSQL/Supabase-role integration suites, including `pgTAP` where specified ([SPEC §15](SPEC.md#15-testing-strategy)).
- Use Playwright for cross-feature user journeys and multi-tenant security coverage ([SPEC §15](SPEC.md#15-testing-strategy)).
- Mark hosted-only checks `@hosted`; they use the on-demand hosted project for Supavisor, Auth session and Storage/Realtime behaviour. Local results are not substitutes ([SPEC §3 and §20](SPEC.md#20-technical-spikes-and-release-gates)).
- CI runs the schema and grant drift gate described in [SPEC §18](SPEC.md#18-migration-and-schema-workflow). Its command is not established yet and should be documented once scaffolded.
- The integration suite should exercise real PostgreSQL roles and claims, not mocks, for tenant isolation and helper grants ([SPEC §15](SPEC.md#15-testing-strategy)).
- E2E journeys cover organisation switching, invitation onboarding, conversations, attachment access, notification delivery, membership revocation and account deletion ([SPEC §15](SPEC.md#15-testing-strategy)).
- Hosted tests are deliberately on-demand: they depend on hosted service behaviour and should not be reported as proved by local PgBouncer or local mail capture ([SPEC §3 and §20](SPEC.md#20-technical-spikes-and-release-gates)).

## 9. Future Considerations / Roadmap

This section records architectural change points and open verification, not a release plan. [ROADMAP.md](ROADMAP.md) owns product release sequencing.

| Change point                 | Why the design may change                                                                                                                                                                                                                       | Current evidence or decision gate                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Drizzle v1 release candidate | Declarative RLS support is the reason for the exact v1 pin. The revert decision is taken at the end of the Foundation milestone, while the schema is still small enough for `0.45.x` to be a mechanical afternoon's work.                       | [PRD D7](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §3, §6.6 and §19](SPEC.md#3-technology-baseline)                       |
| Signed upload authorization  | Whether a signed URL works without an `INSERT` policy on `storage.objects` is unresolved; policy choice must follow the controlled two-branch test.                                                                                             | [SPEC §12 and TQ-19](SPEC.md#12-storage-design--baseline--od-12-d2), [Spike C](SPEC.md#spike-c--storage-quota--realtime-notifications) |
| Hosted verification          | Local PgBouncer cannot settle custom-role behaviour through hosted Supavisor; hosted checks remain necessary.                                                                                                                                   | [PRD D5](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates)                    |
| Audit write paths            | If a second write path to tickets is introduced, application-written audit events alone no longer cover every mutation; the SPEC makes a deferred constraint trigger mandatory at that boundary.                                                | [SPEC §19, ADR 7](SPEC.md#19-architecture-decision-records-required), [SPEC TQ-06](SPEC.md#21-open-technical-questions)                |
| Request-scoped role switch   | If hosted transaction pooling cannot reliably preserve transaction-local role and claims, the app changes to user-JWT Supabase access and database triggers/RPCs for workflow invariants. RLS is not weakened to preserve the current ORM path. | [SPEC §6.6 and Spike A0/A2](SPEC.md#66-fallback-strategy--baseline)                                                                    |

These are not approvals to change the design. Each transition is contingent on the named evidence; the SPEC retains the technical contract and the corresponding ADR records decision context and consequences.

## 10. Project Identification

| Field          | Value                                   |
| -------------- | --------------------------------------- |
| Project        | Tcktr — multi-tenant helpdesk SaaS      |
| Repository URL | `git@github.com:darkside1337/tcktr.git` |
| Last updated   | 2026-12-11                              |

## 11. Glossary / Acronyms

Short orientation vocabulary only; [PRD §6](PRD.md#6-product-concepts-and-terminology) owns the full product glossary.

| Term                  | Meaning here                                                                                                                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant / organisation | An organisation is the isolation boundary for its helpdesk data.                                                                                                                                                 |
| Membership            | A user's relationship to one organisation, including their organisation-scoped role and status.                                                                                                                  |
| Role                  | A membership's permission category within one organisation; role capabilities are defined in [SPEC §7](SPEC.md#7-multi-tenancy-and-authorization-model).                                                         |
| Customer              | An invited organisation member who raises and follows their own tickets; see [PRD §5.4](PRD.md#54-customer).                                                                                                     |
| Internal note         | A staff-only conversation entry whose visibility restrictions extend to derived records; see [PRD §6](PRD.md#6-product-concepts-and-terminology) and [SPEC §7](SPEC.md#7-multi-tenancy-and-authorization-model). |
| RLS                   | PostgreSQL row-level security, the database row-access control layer.                                                                                                                                            |
| Data API              | Supabase's PostgREST access path; it is a separate path from the app's database connection ([SPEC §6.2](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02)).                                  |
| Service role          | A privileged Supabase role/key that must not be used for ordinary user-scoped feature operations ([SPEC §6.1 and §6.5](SPEC.md#61-required-behavior)).                                                           |
| Supavisor             | Supabase's hosted connection pooler; local PgBouncer cannot prove its transaction-mode behaviour ([SPEC §20](SPEC.md#20-technical-spikes-and-release-gates)).                                                    |
| Drift gate            | CI assertions that schema, RLS, grants and private helpers remain aligned with the intended database security model ([SPEC §18](SPEC.md#18-migration-and-schema-workflow)).                                      |

## 12. Architecture Decisions

Canonical records for choices whose rationale is not reconstructable from outcome-only specifications live under `docs/adr/NNNN-title.md`; identifiers follow [SPEC §19](SPEC.md#19-architecture-decision-records-required).

| Decision                          | ADR                                                         | Chosen                                                                                                                                                  | Authoritative source                                                                                                                                       |
| --------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code boundaries                   | [ADR-0001](adr/0001-code-boundaries.md)                     | Thin `app/`, vertical `features/`, shared `lib/`.                                                                                                       | [SPEC §4](SPEC.md#4-application-architecture-and-code-organization)                                                                                        |
| Auth session and mail             | [ADR-0002](adr/0002-auth-session-and-mail.md)               | Verified claims for reads and fresh user lookup for identity-sensitive mutations; the mail half is superseded by ADR-0014.                              | [SPEC §5](SPEC.md#5-identity-sessions-and-authentication)                                                                                                  |
| Driver, transaction RLS and drift | [ADR-0003](adr/0003-driver-transaction-rls-drift.md)        | Pin Drizzle `1.0.0-rc.6`, use `node-postgres` with transaction-scoped role/claims, and build the drift gate with the first migration.                   | [PRD D4/D7](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §3, §6, §18](SPEC.md#6-database-access-and-rls-integration)                             |
| Database roles and Data API       | [ADR-0004](adr/0004-database-roles-data-api.md)             | Dedicated fail-closed app role; prove hosted support before relying on it.                                                                              | [SPEC §6.2, TQ-02](SPEC.md#62-database-roles-and-data-api-exposure--proposed-open-tq-02)                                                                   |
| Membership authorization          | [ADR-0005](adr/0005-membership-tenant-authorization.md)     | Membership-scoped roles and one capability source.                                                                                                      | [SPEC §7](SPEC.md#7-multi-tenancy-and-authorization-model)                                                                                                 |
| Visibility of derived records     | [ADR-0006](adr/0006-derived-record-visibility.md)           | Internal-note visibility carries to derived records; notification paths share one `can_view_ticket` predicate.                                          | [PRD OD-02/OD-07](PRD.md#14-product-decisions-register-all-resolved-in-v12), [SPEC §6.5, §7](SPEC.md#7-multi-tenancy-and-authorization-model)              |
| Privileged operations and audit   | [ADR-0007](adr/0007-privileged-operations-and-audit.md)     | Enumerated helpers accept no caller-supplied user ID; app writes audit in-transaction, adding a deferred trigger if a second write path appears.        | [SPEC §6.5, §19, TQ-06/TQ-12](SPEC.md#65-privileged-operations-register)                                                                                   |
| Attachment lifecycle and quota    | [ADR-0008](adr/0008-attachment-lifecycle-and-upload.md)     | Direct upload; `pending → available` or `pending → expired → reclaimed`; release quota only after confirmed deletion.                                   | [PRD D2](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2)                                        |
| Notification delivery             | [ADR-0009](adr/0009-notification-delivery.md)               | Persist transactionally; Realtime permissions may lag revocation, so events carry IDs and clients re-query under RLS.                                   | [SPEC §13](SPEC.md#13-realtime-notifications-and-email)                                                                                                    |
| RLS identity helper               | [ADR-0010](adr/0010-rls-identity-helper.md)                 | Policies use `private.current_user_id()`, never `auth.uid()`; evaluate the identity helper once per statement.                                          | [PRD D1](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §6.2–6.3](SPEC.md#63-request-scoped-transaction-model-libdb--proposed-validate-in-spike-a) |
| Quota failure direction           | [ADR-0011](adr/0011-quota-failure-direction.md)             | Reclaim only after object deletion is confirmed; over-count rather than under-count.                                                                    | [PRD D2](PRD.md#engineering-decisions-register-d-01d-07), [SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2)                                        |
| Design system                     | [ADR-0012](adr/0012-adopt-atlas.md)                         | Atlas: slate dark by default, light via `.light`, foreground-only colour, semantic tokens in `app/globals.css`.                                         | [DESIGN](DESIGN.md), [PRD §10](PRD.md#10-ux-requirements)                                                                                                  |
| Source tree root                  | [ADR-0013](adr/0013-root-level-source-tree.md)              | `app/`, `features/`, `lib/` and `components/` at the repository root; `@/*` maps to `./*`.                                                              | [SPEC §4.1](SPEC.md#41-three-layer-directory-structure--baseline)                                                                                          |
| Google-only sign-in               | [ADR-0014](adr/0014-google-only-sign-in.md)                 | Google is the only provider; no Auth email, verification read from `email_confirmed_at`, local credentials for tests only.                              | [SPEC §5, §13](SPEC.md#5-identity-sessions-and-authentication), [PRD D3](PRD.md#14-product-decisions-register-all-resolved-in-v12)                         |
| Organisation chrome               | [ADR-0015](adr/0015-organisation-chrome-is-presentation.md) | The `/o/[orgSlug]` layout resolves membership for presentation only and chooses staff or customer chrome; authorization stays in queries and mutations. | [SPEC §4.1, §4.4](SPEC.md#4-application-architecture-and-code-organization), [FLOWS §2.6](FLOWS.md#26-anti-patterns)                                       |

Rejected alternatives and reversal consequences belong in each ADR; this index deliberately does not duplicate them.
