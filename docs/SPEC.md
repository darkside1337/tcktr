# Tcktr — Technical Specification (SPEC)

## Tcktr: Multi-Tenant Helpdesk SaaS

| Field            | Value                                                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product          | **Tcktr**                                                                                                                                            |
| Status           | Revised baseline — **product decisions (`OD-01`–`OD-13`) and code organization convention adopted; architecture validation required via Spikes A–C** |
| Version          | 1.3 (supersedes 1.2)                                                                                                                                 |
| Related document | `PRD.md` (Tcktr PRD v1.2)                                                                                                                            |
| Framework        | Next.js 16 App Router                                                                                                                                |
| Database         | Supabase PostgreSQL                                                                                                                                  |
| ORM              | Drizzle ORM                                                                                                                                          |

### Status vocabulary

Every non-trivial statement in this document carries or sits under one of these statuses. Treat untagged prose as **[BASELINE]**.

| Tag               | Meaning                                                                                                                                                                                                                          |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[BASELINE]**    | Chosen project direction (including resolved `OD-01`–`OD-13` and adopted code organization). Chosen, not yet proven in code.                                                                                                     |
| **[DOCUMENTED]**  | Vendor documentation reviewed during the independent review (2026-12-07; sources in [`vendor-sources.md`](vendor-sources.md#appendix-a--what-i-checked-and-where)) states this behavior. It has **not** been exercised in Tcktr. |
| **[PROPOSED]**    | A proposed technical approach that needs spike validation or final confirmation.                                                                                                                                                 |
| **[ASSUMPTION]**  | Something treated as true that nobody has checked yet.                                                                                                                                                                           |
| **[OPEN: TQ-xx]** | Unresolved technical question (§21).                                                                                                                                                                                             |

---

## 1. Purpose and engineering principles

This document defines the technical constraints and architecture for Tcktr, the helpdesk SaaS described in `PRD.md`.

The design must support:

- Multiple organizations per user.
- Strict tenant isolation at the PostgreSQL boundary.
- Organization-scoped roles (`owner`, `admin`, `agent`, `customer`).
- Customer-owned tickets and agent workflows.
- Reliable conversation, attachment, notification, and audit history.
- Testable business rules and deployable migrations.

Engineering principles:

1. **Deny by default:** access is granted only by explicit policy.
2. **Database-enforced isolation:** application checks are necessary but insufficient.
3. **Explicit trust boundaries:** user-controlled input and identifiers are untrusted.
4. **Least privilege:** use the narrowest database role and credential for each operation.
5. **One source of truth:** business invariants are centralized in feature modules and protected by database constraints where possible.
6. **Observable correctness:** critical security and workflow behavior is tested.
7. **Incremental complexity:** do not introduce abstractions, folders, or layers before a requirement needs them.
8. **Fail closed:** forgetting a security wrapper must produce an error, never silently broader access.
9. **Every access path counts:** the browser can reach Supabase-provided endpoints (Data API, Storage, and Realtime) directly. Rules that hold only in Tcktr's own server code do not hold.

## 2. System context

```text
Browser
  |
  | HTTPS, Supabase Auth session cookies
  v
Next.js 16 Application (Vercel)
  |
  +-- Proxy (proxy.ts): session refresh and routing hints only — never an authorization boundary
  |
  +-- App Router (app/**/page.tsx, route.ts):
  |     Thin Server Component shells & HTTP Route Handlers; resolve params, coordinate queries, render views
  |
  +-- Feature Layer (features/<feature>/*):
  |     components/ (UI), schemas.ts (Zod), actions.ts (Server Action adapters),
  |     queries.ts (authorized reads), mutations.ts (authorized writes & domain rules), tests/
  |
  +-- Shared Infrastructure (lib/*):
        auth/ (session verification), tenant/ (org slug resolution), permissions/ (capability helpers),
        db/ (request-scoped RLS transaction wrapper), storage/ (signed URLs & quotas), rate-limit/
              |
              v
       Supabase PostgreSQL
         RLS + constraints + indexes + triggers + grants

Supabase Auth ----- identity/session management (Google only, ADR-0014; verified email required for invites, AUTH-07)
Supabase Storage -- private object storage (reached via storage.objects policies + P-6 helper)
Supabase Realtime - private user-scoped notification channel only (OD-11, §13)
Google OAuth ------- the only identity provider (ADR-0014); no Auth email in v1; application email deferred to P2 (NOT-05)

Direct browser paths that must be explicitly closed or made equivalent:
  Browser --(publishable key + user JWT)--> Supabase Data API (PostgREST) --> tables   [PROPOSED: closed, §6.2]
  Browser --(publishable key + user JWT)--> Supabase Realtime --> notifications only   [OD-11, §13]
```

This is a logical architecture, not a claim that all Supabase integrations automatically share one authorization context. The database connection and JWT propagation design must be proven in Spike A before feature development.

## 3. Technology baseline

| Concern                | Selected technology                                            | Status                                                          | Constraint                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web framework          | Next.js 16 App Router                                          | **[BASELINE]**; `middleware`→`proxy` rename is **[DOCUMENTED]** | Use supported stable APIs for the selected release. Pin the exact version at setup.                                                                                                                                                                                                                                                                                                                                                                             |
| Language               | TypeScript                                                     | **[BASELINE — D7]**                                             | Strict mode. Pin **6.0.3**; TypeScript 7 is not usable with `eslint-config-next` / `typescript-eslint` until they ship compiler-API support.                                                                                                                                                                                                                                                                                                                    |
| Database               | Supabase PostgreSQL                                            | **[BASELINE]**                                                  | PostgreSQL is the source of truth.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Identity               | Supabase Auth                                                  | **[BASELINE — ADR-0014]**                                       | Google is the only identity provider in v1. Do not implement password storage. Verified email is read from `auth.users.email_confirmed_at` before invite acceptance (AUTH-07); v1 sends no authentication email.                                                                                                                                                                                                                                                |
| ORM                    | Drizzle ORM **v1**                                             | **[BASELINE — D7]**, conditional on Spike A1 (§6.6)             | Pin **exactly `1.0.0-rc.6`** — no caret. ESM-only. Declarative RLS via `pgTable.withRLS(...)`; `.enableRLS()` is deprecated and must never be emitted, and the v1 migration layout applies (no `meta/_journal.json`). Revert checkpoint: decided at the **end of the Foundation milestone** — once the first schema, roles and policies exist — falling back to `0.45.x` if v1 is still blocking progress. Later than that and the blast radius is every table. |
| DB driver              | `drizzle-orm/node-postgres` + `pg`                             | **[BASELINE — D4]**                                             | Not `postgres-js`: it pipelines by default, which is unsafe through the shared transaction pooler. Pool `max` 1–3; set `statement_timeout`, `idle_in_transaction_session_timeout` and `application_name`.                                                                                                                                                                                                                                                       |
| Migration tooling      | Drizzle Kit **v1**                                             | **[BASELINE — D7]**                                             | Pin **exactly `1.0.0-rc.6`**. Reviewed SQL migrations committed to source control. Use `generate` + `migrate`, and `generate --custom` for all non-declarative objects (roles, grants, `SECURITY DEFINER` functions, triggers, publications) so an RC bump only touches the declarative half. Never `push` for policies (§18).                                                                                                                                  |
| Validation             | Zod                                                            | **[BASELINE]**                                                  | Validate untrusted input at server boundaries (`schemas.ts`).                                                                                                                                                                                                                                                                                                                                                                                                   |
| Styling                | Tailwind CSS                                                   | **[BASELINE]**                                                  | Consistent and accessible UI system.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Storage                | Supabase Storage                                               | **[BASELINE]**                                                  | Private buckets, file-signature validation, atomic 500 MB org quota, and authorized downloads (§12).                                                                                                                                                                                                                                                                                                                                                            |
| Realtime               | Supabase Realtime                                              | **[BASELINE — OD-11]**                                          | Enabled **for in-app notifications only** (`NOT-01`); private user-scoped channels (`§13`). Not used for ticket/message syncing.                                                                                                                                                                                                                                                                                                                                |
| Email                  | None in v1                                                     | **[Changed — ADR-0014]**                                        | No authentication email: Google asserts the address, so verification and recovery mail do not exist. Application/invitation email (`NOT-05`) stays P2; invitations use copyable links (`OD-08`).                                                                                                                                                                                                                                                                |
| Unit/integration tests | Vitest                                                         | **[BASELINE]**                                                  | Feature unit tests (`schemas.test.ts`, domain rules) and RLS integration tests colocated in `features/*/tests/`.                                                                                                                                                                                                                                                                                                                                                |
| Browser tests          | Playwright                                                     | **[BASELINE]**                                                  | Cross-feature end-to-end journeys and multi-tenant security regression tests (`tests/e2e/`).                                                                                                                                                                                                                                                                                                                                                                    |
| Test database          | Supabase local stack (CLI + Docker) + hosted project on demand | **[BASELINE — D5]**                                             | Local stack for CI, RLS and pgTAP — it runs PgBouncer (not Supavisor) with `db.pooler.enabled=false`, so it cannot prove hosted pooler behaviour. A hosted project, used on demand with a health-check and retry, is required for Spike A2/B/C and `@hosted`-tagged tests. Free-tier project pause is accepted; note the ~2-project cap.                                                                                                                        |
| Hosting                | Vercel + Supabase                                              | **[BASELINE]**                                                  | Environment separation and documented deployment.                                                                                                                                                                                                                                                                                                                                                                                                               |

Pin compatible versions in the package-manager lockfile. Verified current (2026-12-07): **Next.js 16.5.1** (watch the 2026-12-15 security release), React 19.3.1, Node 26 on Vercel, `@supabase/ssr` 0.12.7, `drizzle-orm`/`drizzle-kit` `1.0.0-rc.6`, Zod 4.6.7, Tailwind 4.3.5, Vitest 5.1.2, Playwright 1.65.2, TypeScript 6.0.3. Do not rely on unpinned "latest" assumptions.

## 4. Application architecture and code organization

### 4.1 Three-layer directory structure — **[BASELINE]**

Tcktr uses a strict three-tier organization separating **App Router composition (`app`)**, **vertical feature ownership (`features/*`)**, and **shared technical infrastructure (`lib/*`)**:

```text
app/                           # Thin Next.js App Router shells and HTTP endpoints only
  (auth)/
    login/page.tsx              # One Google action; no register or recovery screens (ADR-0014)
    auth/callback/route.ts       # PKCE code exchange
  o/[orgSlug]/                 # All organization-scoped routes live under the org slug (§4.3)
    layout.tsx                 # Shell UI only; never the sole authorization boundary
    page.tsx                   # Dashboard overview (coordinates dashboard/ticket queries)
    tickets/
      page.tsx                 # Thin Server Component: resolves params/filters, calls queries, renders views
      new/page.tsx
      [ticketNumber]/page.tsx
    members/page.tsx
    invitations/page.tsx
    audit/page.tsx
    settings/page.tsx
  account/page.tsx             # Profile & account deletion (OD-10)
  invite/[token]/page.tsx      # Invitation acceptance flow (OD-01, OD-08)
  api/                         # Route Handlers for non-form HTTP contracts (e.g., signed download redirects)
features/                      # Vertical feature slices owning business operations and presentation
  tickets/
    components/                # Feature-owned Server and Client Components
    actions.ts                 # Server Action adapters (validate input, establish context, call mutations)
    mutations.ts               # Server-only business writes, permission checks, state transitions, transactions
    queries.ts                 # Server-only authorized reads returning explicitly shaped data
    schemas.ts                 # Zod schemas and inferred types (browser-safe; zero server imports)
    tests/                     # Feature-owned unit and integration tests
      schemas.test.ts
      mutations.integration.test.ts
      queries.integration.test.ts
  organizations/
  memberships/
  invitations/
  conversations/               # Messages, internal notes (OD-02), and reply workflows
  attachments/
  notifications/
  audit/
  account/                     # Profile management and account deletion/anonymization (OD-10)
lib/                           # Reusable technical infrastructure (no feature-specific business logic)
  auth/                        # Supabase SSR client builders, getClaims()/getUser() session helpers
  tenant/                      # orgSlug resolution and active-membership lookup helpers
  permissions/                 # Typed capability matrix & role-check primitives (§7.2.1)
  db/                          # Request-scoped RLS transaction wrapper (ONLY place opening request connections)
  storage/                     # Supabase Storage signed-URL helpers and magic-byte inspection utilities
  rate-limit/                  # Server-side per-user rate-limiting primitives (OD-12)
  observability/               # Structured logging and typed domain/auth/conflict error classes
components/
  ui/                          # Generic design-system primitives (buttons, inputs, badges, dialogs)
  shared/                      # Cross-feature layout chrome (org switcher, nav, notification bell)
drizzle/
  migrations/                    # Committed SQL migrations (tables, grants, RLS policies, triggers, functions)
tests/
  e2e/                           # Cross-feature Playwright user journeys and multi-tenant security tests
```

#### Layer responsibilities and file conventions

1. **App Router (`app/**/page.tsx`):**
   - Thin Server Component composition shells.
   - Responsibilities: resolve `params` and `searchParams`, coordinate authorized feature reads (`queries.ts`), handle route-level outcomes (`notFound()`, `redirect()`), and compose/render feature-owned views.
   - Prohibitions: must **not** contain business rules, direct Drizzle/database access, feature-specific authorization logic, or substantial feature presentation logic.
2. **Feature layer (`features/<feature>/*`):**
   - Owns all business operations, domain rules, data queries/mutations, validation schemas, and feature UI.
   - Create files and folders **only when useful**; not every feature needs every file. Avoid empty files, placeholder folders, and unnecessary abstractions.
   - `components/`: Feature-owned Server Components (default) and Client Components (interactive forms, filters, realtime notification listener).
   - `schemas.ts`: Zod input schemas and inferred TypeScript types. Must remain **browser-safe** (no `server-only`, `lib/db`, or Node/server imports) so Client Components and `actions.ts` can share them directly.
   - `actions.ts`: Next.js Server Action adapters (`"use server"`). Establish trusted caller context (`lib/auth`), parse input via `schemas.ts`, invoke the corresponding operation in `mutations.ts` (or `queries.ts`), trigger cache revalidation (`revalidatePath`/`revalidateTag`), and adapt errors/results for the UI.
   - `mutations.ts`: Server-only (`import "server-only"`) business writes. Independently verify caller authentication, active membership, and permissions; validate current state (e.g., ticket status transitions, optimistic concurrency `version`); orchestrate atomic database transactions via `lib/db`; record `audit_events` and `notifications` in the same transaction. (If a feature has substantial pure domain rules, such as ticket transition matrices, extract a focused helper module inside the feature rather than creating a generic service layer.)
   - `queries.ts`: Server-only (`import "server-only"`) authorized reads returning explicitly shaped DTOs. Enforce tenant and visibility filters in both query predicates and the underlying RLS transaction context.
   - `tests/`: Colocated unit tests (e.g., `schemas.test.ts`, pure transition tests) and database integration tests (e.g., `queries.integration.test.ts`, `mutations.integration.test.ts`) owned by the feature.
3. **Shared infrastructure (`lib/*`):**
   - Provides reusable technical capabilities: authentication/session verification (`lib/auth`), tenant slug/membership resolution (`lib/tenant`), role/capability primitives (`lib/permissions`), Drizzle client and request-scoped RLS transaction wrapper (`lib/db`), Storage and file-signature utilities (`lib/storage`), rate limiting (`lib/rate-limit`), and structured logging/errors (`lib/observability`).
   - Must **not** absorb feature-specific business workflows (such as ticket transitions or invitation acceptance rules).

### 4.2 Next.js execution rules

- **Server Components are the default** for read-oriented UI in both `app/` and `features/*/components/`.
- **Client Components (`"use client"`)** are used only when browser interactivity, client state, or the Realtime notification subscription (`OD-11`) requires them.
- **Server Actions (`actions.ts`)** are transport adapters, not authorization boundaries by themselves; `mutations.ts` must enforce authorization even if called directly.
- **Route Handlers (`app/api/**/route.ts`)** are used for non-form HTTP semantics such as signed download redirects and streaming responses, and must delegate business logic to `features/*/mutations.ts` or `queries.ts` after authenticating and validating input. Attachment **bytes** are never proxied through a Route Handler (`§12`).
- **Proxy (`proxy.ts`) is for session refresh and redirect hints only.** **[DOCUMENTED]** Next.js 16 renamed `middleware` to `proxy` (default Node.js runtime), and Server Functions execute as POST requests to their host route, meaning a Proxy matcher can skip them. Never rely on `proxy.ts` for authorization.
- Do not pass secrets, privileged clients, or `server-only` modules into client bundles.

### 4.3 Active organization context — **[BASELINE]**

All organization-scoped routes live under `/o/[orgSlug]/...`. On every request, `lib/tenant` resolves `orgSlug` to `organization_id` from the database and verifies the caller's **active** membership and role for that organization inside the request-scoped transaction. Do not store "current organization" in a cookie or client state as a source of truth (a "last used organization" cookie is permitted solely as a redirect hint on `/`).

### 4.4 Architectural boundary rules — **[BASELINE]**

1. **Ownership split:** Features own their business logic and presentation; routes (`app/`) compose features; shared infrastructure (`lib/`) provides technical capabilities.
2. **No cross-feature internal coupling:** Features must not reach into another feature's internal implementation or private tables/helpers. Cross-feature coordination occurs either at the page composition level (`app/**/page.tsx`) or through explicitly exported public query/mutation entry points without circular dependencies.
3. **Multi-feature pages:** Pages may coordinate reads and views from multiple features (e.g., `/o/[orgSlug]/tickets/[ticketNumber]/page.tsx` composing `tickets`, `conversations`, `attachments`, and `audit`) without taking ownership of their business logic.
4. **Independent authorization:** Every function in `queries.ts` and `mutations.ts` must independently verify authenticated identity, active tenant membership, and capability—never relying on `layout.tsx`, `page.tsx`, or UI visibility.
5. **RLS integrity:** All tenant-scoped database operations in `queries.ts` and `mutations.ts` must run through `lib/db`'s request-scoped authenticated transaction wrapper (`§6.3`). Never introduce service-role/secret-key bypasses for ordinary user operations; only the enumerated operations in `§6.5` may use controlled privileged paths.
6. **No artificial layers:** Do not introduce `controllers/`, `services/`, `repositories/`, or abstract base classes merely to make files thinner. Keep logic directly in `queries.ts`, `mutations.ts`, and focused feature helpers.

## 5. Identity, sessions and authentication

Supabase Auth is the identity provider, wrapped by `lib/auth`. Google is the only configured provider in v1 (**ADR-0014**); the wrapper is the seam that makes a second provider a configuration change rather than a redesign.

Requirements:

- Sign-in uses `signInWithOAuth` with PKCE and an `/auth/callback` route handler that exchanges the code for a session.

- Use the supported Supabase SSR integration for Next.js, with separate browser and server client builders in `lib/auth`.
- Refresh and propagate session cookies in `proxy.ts` using the current supported SSR guidance. **[DOCUMENTED]**
- Never accept a client-supplied user ID. Never trust `getSession()` data on the server for authorization decisions: **[DOCUMENTED]** it reads the cookie without revalidation.
- **Verification method per operation:**
  - **[DOCUMENTED]** `getClaims()` verifies the token signature (locally against cached public keys on asymmetric-key projects; via the Auth server on legacy symmetric-secret projects).
  - **[ASSUMPTION]** Local verification means a token for a user who has since signed out or been banned remains valid until expiry; hence roles never live in JWT claims.
  - **[DOCUMENTED]** `getUser()` queries the Auth server for a fresh user record at the cost of a network round trip.
  - Baseline rule: use `getClaims()` in `queries.ts` for ordinary reads; use `getUser()` in `mutations.ts` for identity-sensitive operations (invitation acceptance, membership changes, role/email comparisons, and account deletion).
- **The claims injected into PostgreSQL (`§6.3`) must be the verified claims returned by `lib/auth`**, never a bare JWT decode.
- **Never store organization roles or memberships in JWT claims or user metadata.** Membership and role are read from `memberships` inside every request transaction so `ORG-08` (immediate access revocation) takes effect immediately.
- **Email verification (`AUTH-07` — **P0**):** an invitation can be accepted only by a signed-in user whose verified email matches the invited address (`OD-01`, `OD-08`). Read verification from `auth.users.email_confirmed_at` (`getUser()`, or inside `P-3`). Never read `user_metadata.email_verified`: there is no top-level `email_verified` claim, and user metadata is writable by the user (observed on the hosted project, 2026-12-08). Google sets `email_confirmed_at` when it creates the identity, so no confirmation mail exists to send.
- **Profile provisioning (`AUTH-04`):** create the `profiles` row via a database trigger on `auth.users` or idempotently on first authenticated request (`P-1` in `§6.5`).

## 6. Database access and RLS integration

### 6.1 Required behavior

All Drizzle queries in `features/*/queries.ts` and `features/*/mutations.ts` executed for an authenticated user must run through `lib/db`'s request-scoped transaction wrapper under a database role and request context for which PostgreSQL evaluates that user's RLS policies. Ordinary user operations must never connect with a role that bypasses RLS, and the _default_ state of a database connection must fail closed (`permission denied` on domain tables).

### 6.2 Database roles and Data API exposure — **[PROPOSED] [OPEN: TQ-02]**

1. **Close Data API on domain tables:** Domain tables in `public` (or a dedicated schema) have **no** `SELECT`/`INSERT`/`UPDATE`/`DELETE` grants to `anon`, `authenticated`, or `service_role` via PostgREST, preventing clients from bypassing `mutations.ts` workflow rules via direct REST calls.
2. **Dedicated application role:** Request-path transactions in `lib/db` execute under a dedicated role (`tcktr_app`, `NOLOGIN`, non-owner, no `BYPASSRLS`), entered via `SET LOCAL ROLE tcktr_app` from a restricted login role. All domain RLS policies target `TO tcktr_app`, and all domain tables use `ENABLE ROW LEVEL SECURITY` **and** `FORCE ROW LEVEL SECURITY`. Create the roles explicitly:

   ```sql
   create role tcktr_app   nologin noinherit;
   create role tcktr_login login   noinherit password '...';
   grant tcktr_app to tcktr_login with inherit false, set true;
   ```

   `INHERIT` defaults to true, which would silently grant the login role every `tcktr_app` privilege and make the fail-closed property false. Note that `FORCE RLS` does **not** constrain `postgres` or any `BYPASSRLS` role; fail-closed comes from the login role holding no table privileges plus `SET ROLE`.

3. **Fail-closed default connection:** The login role holds zero direct privileges on domain tables; any Drizzle query executed outside `lib/db`'s transaction wrapper fails immediately with `permission denied`. Asserted as `has_table_privilege('tcktr_login', 'public.tickets', 'select') = false`.
4. **Supabase service integrations (`Storage` and `Realtime`):** Storage (`storage.objects`) and Realtime (`realtime.messages` / Postgres Changes on `notifications`) run as `authenticated`. This makes `notifications` the one domain table reachable by a raw user JWT, so its `SELECT` policy must carry the **full** access predicate — active membership **and** ticket visibility — not a bare `recipient_user_id` check. Both the `authenticated` and `tcktr_app` policies delegate to the single `P-8` helper `private.can_view_ticket(...)`, and `tcktr_app` keeps no `auth`-schema dependency. Storage `SELECT` delegates to `P-6`. Branch A baseline has **no `INSERT` policy** on `storage.objects` for `authenticated`; Spike C's local TQ-19 result is **Branch B** (`§12`, `§21`, [docs/spikes/C.md](spikes/C.md)), because `createSignedUploadUrl` is itself RLS-checked on `INSERT`, so the slice migration adds the single narrow `INSERT` policy for `authenticated` with `WITH CHECK (bucket_id = 'attachments' AND private.can_upload_attachment(name))` (`P-18`), scoped to the caller's pending server-generated attachment path. There is no `anon` policy and no `UPDATE` or `DELETE` policy on `storage.objects` (`§12`).

**Answered by technology verification:** `tcktr_app` **cannot** be granted `USAGE` on schema `auth` on hosted Supabase — the grant is a documented no-op and every policy calling `auth.uid()` fails with `42501`. Policies therefore use `private.current_user_id()` (`§6.3`), never `auth.uid()` directly. Turning the Data API off is a supported dashboard toggle, so that half is configuration, not research.

**Open verification items:** support for custom roles and `SET LOCAL ROLE` through Supavisor transaction mode (Spike A2); `FORCE ROW LEVEL SECURITY` behaviour; and grant drift in CI.

**Fallback:** If a closed Data API is impractical on hosted Supabase, keep the Data API open as a documented access path and enforce all transition/audit invariants via database triggers/RPCs (`§6.6`).

### 6.3 Request-scoped transaction model (`lib/db`) — **[PROPOSED]; validate in Spike A**

`lib/db` exposes a single entry point for user-scoped data access (e.g., `withUserTransaction(verifiedClaims, fn)`):

1. Receive verified claims from `lib/auth` (`§5`).
2. Acquire a connection from the pool using the non-owner, non-`BYPASSRLS` login role.
3. Begin a PostgreSQL transaction (`BEGIN`).
4. Execute `SET LOCAL ROLE tcktr_app` (hardcoded identifier, never user-supplied) and set both claim settings with **bound parameters**: `set_config('request.jwt.claims', $1, true)` and `set_config('request.jwt.claim.sub', $2, true)`. Both are required: some local-stack `auth.uid()` implementations read only the singular key, so setting the JSON claims alone breaks parity between local and hosted. **[D1]**
5. Pass the transaction-scoped Drizzle `tx` handle into `fn(tx)` (`queries.ts` or `mutations.ts`).
6. Commit on success or roll back on any thrown error (transaction-local role and claims reset automatically at transaction end).
7. Release the connection on every path.

### 6.4 Pooling and connection safety

- Never store request claims or roles in session-level connection state; use transaction-local (`SET LOCAL` / `set_config(..., true)`) settings only.
- **Pooler mode [DOCUMENTED — TQ-01 closed, D4]:** Supabase's shared pooler in _transaction_ mode does not support prepared statements. Use `drizzle-orm/node-postgres` + `pg`: `postgres-js` pipelines by default and Supabase warns that this can hang queries or return mismatched rows through the transaction pooler, and the `max_pipeline: 0` workaround breaks `sql.begin()`. Validate pooled behaviour in **Spike A2**, not locally.
- **Connection timeouts:** set `statement_timeout` and `idle_in_transaction_session_timeout` on the pool. One leaked open transaction starves a pooler slot.
- Migrations run over a direct (non-pooled) connection separate from runtime request execution.
- Integration tests must verify: (a) sequential requests for two different users on a single-connection pool (`max: 1`) have zero identity leakage, and (b) an unwrapped Drizzle query fails closed.

### 6.5 Privileged operations register

Operations that cannot execute under ordinary user RLS must use an enumerated, reviewed mechanism (`SECURITY DEFINER` PostgreSQL function with pinned `SET search_path = ''`, restricted `EXECUTE` grants, and internal authorization checks). Any privileged bypass outside this table is a release blocker.

**No-user-id invariant:** any `SECURITY DEFINER` function granting `EXECUTE` to `authenticated` or `anon` must take **no user-identifier argument** and must resolve the caller internally via `private.current_user_id()`. A user-id parameter on such a function is an authorization and existence oracle: any caller could probe arbitrary `(user, resource)` pairs. Also `REVOKE ALL ... FROM PUBLIC` — `EXECUTE` is granted to `PUBLIC` by default — and `REVOKE USAGE ON SCHEMA private FROM PUBLIC` with `GRANT USAGE ON SCHEMA private TO tcktr_app`. `USAGE` on schema `private` granted to `authenticated` is **schema-wide** (PostgreSQL has no per-function `USAGE`), not per-function; it is required so `authenticated` can execute the storage helpers P-6 and P-18 and is guarded by the §18 gate's exact allowlist and R1 rather than described as per-function. Grant `EXECUTE` to `authenticated` only for P-6 and P-18; no other private helper or table becomes reachable to `authenticated`.

| #    | Operation                                                                                                                                        | Feature module                                   | Why ordinary RLS cannot do it                                                                                                                                                                                                                                                      | Guardrails (minimum)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P-1  | Profile provisioning on first sign-in                                                                                                            | `lib/auth` / `account`                           | Row is created before any membership exists                                                                                                                                                                                                                                        | Idempotent; writes only `id = auth.uid()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P-2  | Organization creation + initial owner membership                                                                                                 | `organizations/mutations.ts`                     | Creator is not yet a member of the new org                                                                                                                                                                                                                                         | Atomic transaction; creator becomes sole `owner` (`OD-04`); writes `audit_events`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P-3  | Invitation acceptance → membership creation                                                                                                      | `invitations/mutations.ts`                       | Accepting user is not yet a member (`OD-01`, `OD-08`)                                                                                                                                                                                                                              | Verifies SHA-256 `token_hash`, `expires_at > now()`, `revoked_at IS NULL`, `accepted_at IS NULL`, and **verified email == invited email** read directly from `auth.users.email_confirmed_at`; selects the invitation `FOR UPDATE` before the identity and state checks; rejects a removed membership with non-`closed` assigned tickets (`membership_has_assigned_tickets`) until those tickets are unassigned; single-use; atomic; writes `audit_events`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P-4  | Notification fan-out                                                                                                                             | `notifications/mutations.ts`                     | Actor inserts rows for other `recipient_user_id`s (`OD-09`)                                                                                                                                                                                                                        | Verifies recipient is an `active` member authorized to view the target ticket and event visibility; payload contains IDs/type only, never internal-note text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-5  | System-actor audit events                                                                                                                        | `audit/mutations.ts`                             | Automated transitions/unassignments have no human actor                                                                                                                                                                                                                            | `actor_type = 'system'`; append-only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P-6  | Storage authorization helper (`private.can_access_attachment(p_object_name text)`)                                                               | `lib/storage` (`storage.objects`)                | Storage policies run as `authenticated`, which lacks domain table grants (`§6.2`)                                                                                                                                                                                                  | `STABLE`, `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument. Takes only the object name; a non-UUID object name returns false; resolves the caller internally and returns true only for an `available` attachment whose message visibility the caller may read (public via `private.can_view_ticket`, internal via `private.is_active_staff`). Grant `EXECUTE` to `authenticated` and `tcktr_app` (revoke `PUBLIC`/`anon`/`service_role`); schema `private` `USAGE` for `authenticated` is schema-wide and guarded by the gate allowlist and R1 as the preamble states. The §18 gate asserts the exact `storage.buckets` row and exact `storage.objects` policy inventory (names, commands, roles, normalized quals/with-checks) and includes both in the snapshot/hash; no `anon` or `UPDATE`/`DELETE` policy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P-7  | Account deletion & anonymization (`OD-10`)                                                                                                       | `account/mutations.ts`                           | Cross-org membership transition (`deleted_user`), ticket unassignment, and PII scrubbing across orgs                                                                                                                                                                               | Blocks if user is an active `owner` of any org (`OD-04`); sets `profiles.is_deleted = true`, `display_name = 'Deleted User'`, clears `avatar_path`; sets memberships to `deleted_user` and unassigns open tickets; revokes pending invites; writes `audit_events`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P-8  | Notification visibility predicate (`can_view_ticket`)                                                                                            | `notifications` RLS (`storage`/`realtime` paths) | Realtime runs as `authenticated`, which cannot evaluate ticket visibility itself                                                                                                                                                                                                   | `STABLE`, `SECURITY DEFINER`; **takes only `p_ticket_id`**, resolving the caller internally; active membership **and** ticket visibility; one implementation shared by policy and tests — never a second copy of the rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P-9  | Lazy attachment reaper (`private.expire_pending_attachments()` and `private.reclaim_expired_attachment(p_attachment_path text) returns boolean`) | `lib/storage`                                    | Must expire other users' abandoned `pending` rows, which uploader-scoped RLS hides, and release quota only after storage deletion is confirmed                                                                                                                                     | Both functions are `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument, `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, `EXECUTE` only to `tcktr_app`. `private.expire_pending_attachments()` marks `pending` rows past the 24 h TTL as `expired`, returns up to 50 oldest expired `storage_path`/`size_bytes`, and releases **no quota**. `private.reclaim_expired_attachment(p_attachment_path text) returns boolean` confirms the deletion callback by transitioning `expired → reclaimed`, releasing quota only on that transition, and returns false when no expired row matches; a non-null caller must be the uploader, while a null caller is the trusted reaper (`§12`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P-10 | Organisation slug-history maintenance (structural trigger)                                                                                       | `organizations` / schema                         | The history row must be appended for every `UPDATE` of `organizations.slug`, including future update paths; the trigger runs after the authorized `organizations` update and writes `organization_slugs`, which `tcktr_app` cannot insert. Creation remains `create_organization`. | `AFTER UPDATE OF slug` only; owner `postgres`; pinned `search_path = ''`; no user-id argument; `EXECUTE` only to `tcktr_app`; ownership/conflict check; not user-callable outside the trigger; reviewed with the migration and gate snapshot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P-11 | Invitation preview by token                                                                                                                      | `invitations/queries.ts`                         | A public P-06 visitor needs the invitation facts before any membership exists, and `invitations_select` is `owner`/`admin` only                                                                                                                                                    | `STABLE`, `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument, token hash only, `tcktr_app`-only `EXECUTE`, never returns the raw token, an unknown token returns zero rows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-12 | Ticket number allocation (structural trigger)                                                                                                    | `tickets` / schema                               | A customer cannot move `organizations.next_ticket_number` (`organizations_update` is admin/owner only), so future write paths cannot omit allocation; trigger checks the active caller before touching the organisation row (`42501`; skipped only for the no-user fixture path).  | `BEFORE INSERT` on `tickets`; `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument; assigns only when `NEW.number IS NULL`, locks the organisation row, reconciles an explicit number; `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, `EXECUTE` only to `tcktr_app`; not user-callable outside the trigger.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P-13 | Rate-limit consumption                                                                                                                           | `lib/rate-limit`                                 | The counter must be private, persistent across serverless instances and atomic, and no API role may write it; the limiter resolves the caller internally.                                                                                                                          | `private.consume_rate_limit(p_bucket, p_limit, p_window_seconds)`; `VOLATILE`, `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument; keys current user + bucket, prunes only earlier windows, returns retry seconds; `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, `EXECUTE` only to `tcktr_app`; the counter table has no API grant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P-14 | Ticket status/priority validation trigger                                                                                                        | `tickets` / schema                               | Future write paths must not bypass the approved transition table, the closed-priority block or the version/identity invariants, and a customer cannot change status or priority.                                                                                                   | `private.enforce_ticket_status_transitions()` as `BEFORE INSERT OR UPDATE OF status, priority` trigger `tickets_enforce_status_transitions`; `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument, `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, `EXECUTE` only to `tcktr_app`; the null-claims return is the first executable statement and is the trusted `postgres` DIRECT/fixture/migration path only (empty-claims app execution still fails grants/RLS and rolls back). On INSERT with non-null claims requires `status = 'open'`, `priority = 'normal'`, `version = 1`. On UPDATE: neither status nor priority distinct leaves `version`, organisation and customer unchanged and returns NEW with no audit (DB no-op; `updated_at` may move); either distinct requires `NEW.version = OLD.version + 1` and unchanged organisation/customer (`23514`); status distinct requires the pair in the 11 `TICKET_TRANSITIONS` pairs (`23514`); priority distinct rejects when OLD or NEW status is `closed` (`23514`); actor checks use OLD organisation/customer (`42501`): non-reply status and priority require active staff, reply pairs allow active staff or the ticket's active customer; a combined status and priority change runs both branches. Not user-callable outside the trigger. |
| P-15 | Ticket change audit enforcement (deferred constraint trigger)                                                                                    | `tickets` / schema                               | A status or priority change must write exactly one matching audit event in the same transaction; ordinary user RLS cannot prove the companion row exists at commit.                                                                                                                | `private.enforce_ticket_change_audit()` as deferred constraint trigger `tickets_require_change_audit`; `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument, `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, `EXECUTE` only to `tcktr_app`; the null-claims return is the first executable statement and is the trusted `postgres` DIRECT/fixture/migration path only (empty-claims app execution still fails grants/RLS and rolls back). At commit requires exactly one matching audit event per status or priority change in the same transaction, matched by exact payload equality (`payload = jsonb_build_object(...)`, never `@>` containment) and scoped by system transaction identity (`xmin` versus current transaction id, never caller-supplied `created_at`), binding organisation, ticket, entity, event and actor; requires a same-transaction public message when `OLD.customer_user_id = current_user_id` on a reply pair (no deferred membership lookup); allows at most one status and one priority change per ticket per transaction. Not user-callable outside the trigger.                                                                                                                                                                                                     |

| P-16 | Attachment lifecycle and quota trigger (`private.enforce_attachment_lifecycle()` + `message_attachments_enforce_lifecycle`) | `lib/storage` / attachments (`message_attachments`, `organizations`) | Every write path must preserve the attachment lifecycle and atomically reserve, shrink and release `organizations.storage_used_bytes`; the application role cannot be trusted to enforce quota or lifecycle invariants on its own. | `BEFORE INSERT OR UPDATE` trigger `message_attachments_enforce_lifecycle`; `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument; `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, `EXECUTE` only to `tcktr_app`. Structural and quota checks always run; actor checks run when claims are non-null — **no P-14-style null-claims early return**; null claims occur only via trusted fixtures or the trusted reaper. Atomically reserves, shrinks (pending size shrink only, never grow) and releases quota on `organizations.storage_used_bytes` (over-cap raises `53000`); enforces `storage_path = id::text` immutability, trimmed 1–255 `original_filename`, `verified_at` idempotency, lifecycle transitions (`pending → available` requires `verified_at`, `uploaded_by = messages.author_user_id`, unexpired 24 h pending row, ≤5 attachments and ≤25 MB combined for the message; `pending → expired → reclaimed` releases quota only on reclaim), and message/author invariants. Not user-callable outside the trigger. |
| P-17 | Organisation quota guard (`private.protect_organization_storage_used_bytes()` + `organizations_protect_storage_used_bytes`) | `lib/storage` / attachments (`organizations`) | Direct changes to `organizations.storage_used_bytes` must not bypass the attachment trigger's quota accounting. | `BEFORE UPDATE OF storage_used_bytes` trigger `organizations_protect_storage_used_bytes`; `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument; `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, `EXECUTE` only to `tcktr_app`. Rejects direct changes with `42501` when claims are non-null and `pg_trigger_depth() <= 1`; nested P-16 writes at `pg_trigger_depth() >= 2` and the trusted null-claims fixture/migration path are allowed. Not user-callable outside the trigger. |
| P-18 | Storage upload-path helper (`private.can_upload_attachment(p_object_name text)`) | `lib/storage` (`storage.objects`) | Branch B from Spike C (`docs/spikes/C.md`): `createSignedUploadUrl` is RLS-checked on `INSERT` as `authenticated`, which lacks domain table grants, for the narrow `storage.objects` `INSERT` policy. | `STABLE`, `SECURITY DEFINER`, owner `postgres`, pinned `search_path = ''`, no user-id argument. Takes only the object name; a non-UUID object name returns false; resolves the caller internally and returns true only for the caller's own `pending` `message_attachments` row whose `storage_path` matches `p_object_name`. Grant `EXECUTE` to `authenticated` and `tcktr_app` (revoke `PUBLIC`/`anon`/`service_role`); schema `private` `USAGE` for `authenticated` is schema-wide and guarded by the gate allowlist and R1. The §18 gate asserts the exact `storage.objects` policy inventory and includes it in the snapshot/hash; no `anon`, `UPDATE` or `DELETE` policy. |

### 6.6 Fallback strategy — **[BASELINE]**

If Spike A shows that custom role switching (`SET LOCAL ROLE`) is unsupported or unreliable on the chosen hosted Supabase pooler, fall back to the Supabase JS client with user JWTs for user-scoped reads/writes and enforce all ticket workflow/audit invariants in PostgreSQL triggers/RPCs. Do not weaken RLS to keep Drizzle on the request path.

## 7. Multi-tenancy and authorization model

### 7.1 Tenant ownership

Every organization-owned row carries `organization_id`. Use tenant-aware unique keys `(organization_id, id)` and composite foreign keys (`tickets → memberships`, `messages → tickets`, `message_attachments → messages`, `audit_events → tickets`) to prevent cross-tenant linking at the schema boundary.

### 7.2 Role model — **[BASELINE — OD-01, OD-04, OD-05]**

Roles: `owner`, `admin`, `agent`, `customer`, stored on `memberships` and scoped to one organization. **A user holds at most one membership (one role) per organization.**

- **Customer representation (`OD-01`):** Customers are invited via the same invitation flow (`role = 'customer'`) and stored in `memberships` with `role = 'customer'`.
- **Policy helper discipline:** Because customers are rows in `memberships`, RLS policies and `lib/permissions` helpers must **never** check bare membership existence (`EXISTS (SELECT 1 FROM memberships ...)`). Every policy must check explicit role helpers (`is_active_staff(org_id)`, `is_active_admin_or_owner(org_id)`, `is_active_customer(org_id)`). Feature integration tests must verify every table against a `customer` identity.

### 7.2.1 Capability matrix — **[BASELINE — All `OD-01`–`OD-10` Resolved]**

| Capability                                                | Owner                      | Admin             | Agent                                   | Customer                                                             |
| --------------------------------------------------------- | -------------------------- | ----------------- | --------------------------------------- | -------------------------------------------------------------------- |
| Read basic organization info (`name`, `slug`)             | Yes                        | Yes               | Yes                                     | Yes                                                                  |
| View member list                                          | Yes                        | Yes               | Yes (staff list for assignment/display) | No (sees display names of staff on own ticket history only, `OD-07`) |
| Manage organization settings                              | Yes                        | Yes               | No                                      | No                                                                   |
| Invite & manage members (`staff` and `customer`, `OD-01`) | Yes                        | Yes\*             | No                                      | No                                                                   |
| Transfer ownership / leave org (`OD-04`)                  | No (v1 single owner)       | No                | No                                      | No                                                                   |
| View tickets (`OD-06`)                                    | All in org                 | All in org        | All in org                              | Own tickets only                                                     |
| Create ticket (`OD-01`)                                   | No                         | No                | No                                      | Yes (active `customer` in org)                                       |
| Assign / unassign tickets (`OD-06`)                       | Any active staff           | Any active staff  | **Self-assign / unassign self only**    | No                                                                   |
| Change ticket status (`OD-03`)                            | Per §10 matrix             | Per §10 matrix    | Per §10 matrix                          | Reply reopens `waiting_for_customer` / `resolved` only               |
| Change ticket priority (`OD-03`)                          | Yes                        | Yes               | Yes                                     | No                                                                   |
| Post public reply                                         | Yes                        | Yes               | Yes                                     | Own tickets (not when `closed`)                                      |
| Read / write internal notes (`OD-02`)                     | Yes                        | Yes               | Yes                                     | **No**                                                               |
| View ticket history (`OD-07`)                             | Full (all events)          | Full (all events) | Full (all events)                       | **Public messages & status changes only (with staff display names)** |
| View organization audit log (`OD-06`)                     | Yes                        | Yes               | **No**                                  | **No**                                                               |
| Read / mark own notifications (`OD-09`)                   | Yes                        | Yes               | Yes                                     | Yes (filtered by current access & visibility)                        |
| Mark all own notifications read (`NOT-02`)                | Yes                        | Yes               | Yes                                     | Yes                                                                  |
| Update own profile (`AUTH-05`)                            | Yes                        | Yes               | Yes                                     | Yes                                                                  |
| Resend / cancel a pending invitation (`OD-08`)            | Yes                        | Yes*              | No                                      | No                                                                   |
| Delete own account (`OD-10`)                              | Blocked while active owner | Yes (anonymized)  | Yes (anonymized)                        | Yes (anonymized)                                                     |

\* Admins cannot suspend, remove, or demote the `owner`, and cannot invite or promote a user to `owner` (`OD-04`).

**Single source of truth (`lib/permissions`):** `lib/permissions/roles.ts` currently owns the role predicates; the capability matrix will be defined once as a typed data structure when the slice that consumes it lands, and it must drive both `mutations.ts`/`queries.ts` unit tests and PostgreSQL RLS integration tests from the same table.

### 7.3 Authorization layers

1. **Presentation (`features/*/components/`):** Hide unavailable controls for UX clarity only.
2. **Application (`features/*/queries.ts` and `mutations.ts`):** Verify authenticated identity (`lib/auth`), active org membership (`lib/tenant`), capability (`lib/permissions`), resource ownership, and workflow state before executing queries.
3. **Database (PostgreSQL RLS, grants, constraints, triggers):** Enforce row visibility, write validity, and state invariants even if server code is bypassed.
4. **Storage & Realtime (`storage.objects`, `notifications` RLS):** Authorize object access via `P-6` (`can_access_attachment`) and notification visibility via `P-8` (`can_view_ticket` plus active membership). Neither helper accepts a user-id argument (`§6.5`).

### 7.4 RLS policy principles

- Enable and force RLS on every domain table; default to deny-all.
- Use `USING` for row visibility/update eligibility and `WITH CHECK` for inserted/updated row validity.
- Avoid recursive policies on `memberships` by using `STABLE` `SECURITY DEFINER` role-lookup helpers with pinned `search_path`.
- Apply visibility restrictions to every table that can expose internal-note existence or content: `messages`, `message_attachments`, `audit_events`, and `notifications`.
- Test every policy with real Supabase-role JWT contexts through `lib/db`.

## 8. Proposed data model

Logical schema finalized during schema design. All items below reflect resolved `OD-01`–`OD-13`.

### 8.1 `profiles`

`id` (UUID, PK — **no foreign key to `auth.users`; `D-2`**), `display_name` (text, not null), `avatar_path` (text, nullable), `is_deleted` (boolean, default `false`, not null — `OD-10`), `created_at`, `updated_at`.

- **No `profiles.id` FK to `auth.users`:** the profile row must survive account deletion (messages, tickets and audit events reference it), so the referencing row always exists when the identity is removed. `ON DELETE RESTRICT` and `ON DELETE NO ACTION` are then indistinguishable — both block — and anonymisation is an `UPDATE`, which does not help. `profiles.id` is a plain UUID PK populated at provisioning; identity removal is independent of profile retention. Recorded in ADR 7.

- **Visibility (`OD-07`):** Users can read/update their own profile. Active staff can read profiles of members in organizations they staff. Active customers can read only `id` and `display_name` (displayed as `"Deleted User"` when `is_deleted = true`) for staff members who have authored a public message or status change on that customer's tickets. Customers cannot enumerate organization members or other customers.

### 8.2 `organizations`

`id` (UUID, PK), `name` (text, not null), `slug` (text, unique, not null — used in `/o/[orgSlug]`), `next_ticket_number` (integer, default `1`, not null — atomic per-org sequence for `OD-13`), `storage_used_bytes` (bigint, default `0`, not null — atomic 500 MB quota tracking for `OD-12`), `created_at`, `updated_at`.

- **Column-level grants:** RLS is row-level only, so customers holding `SELECT` on the table can read `next_ticket_number` and `storage_used_bytes`. Grant customers `SELECT (id, name, slug)` only; keep operational columns for staff and `tcktr_app`.
- **Slug history (`ORG-11`):** `organizations.slug` holds the current slug. `organization_slugs` (`slug` text primary key, `organization_id` FK → `organizations`, `created_at`) is append-only and records every slug an organisation has held, including the current one. Tenant resolution matches `organizations.slug` first, then `organization_slugs`, and redirects to the current slug. Rows are never deleted or reassigned, so a previous slug cannot be claimed by another organisation.

### 8.3 `memberships`

`id` (UUID, PK), `organization_id` (FK → `organizations`), `user_id` (FK → `profiles`), `role` (`owner|admin|agent|customer`), `status` (`active|suspended|removed|deleted_user`), `created_at`, `updated_at`.

Constraints & lifecycle (`OD-04`, `OD-05`, `OD-10`):

- Unique `(organization_id, user_id)` and unique `(organization_id, id)`.
- **No hard deletion:** Removing a member transitions `status` to `removed` (`OD-05`). Re-inviting a previously `removed` user reactivates their existing membership row (`status = 'active'`, updating `role` if changed) upon invitation acceptance.
- **Single-owner invariant (`OD-04`):** A partial unique index `UNIQUE (organization_id) WHERE role = 'owner' AND status = 'active'` guarantees at most one active owner, paired with a trigger forbidding role/status modification of an active `owner` row in v1.
- **Status-change side effects (`OD-05`, `OD-10`):** When a staff member's status transitions from `active` to `suspended`, `removed`, or `deleted_user`, all non-`closed` tickets assigned to that user in that organization are automatically unassigned (`assignee_user_id = NULL`) and a system `audit_events` row is recorded in the same transaction.

### 8.4 `invitations` — **[BASELINE — OD-01, OD-08]**

`id` (UUID, PK), `organization_id` (FK → `organizations`), `email` (normalized lowercase text, not null), `role` (`admin|agent|customer` — `owner` disallowed per `OD-04`), `token_hash` (text, unique, not null), `expires_at` (timestamptz, default `created_at + interval '7 days'`), `accepted_at` (timestamptz, nullable), `revoked_at` (timestamptz, nullable), `invited_by` (FK → `profiles`), `created_at`.

- Raw tokens ($\ge 128$ bits CSPRNG entropy) are returned once to the inviter as a copyable link (`/invite/[token]`, `OD-08`) and never stored in plaintext.
- **One pending invite per `(organization_id, email)`:** Partial unique index on `(organization_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL`. Resending revokes (`revoked_at = now()`) the existing pending row and inserts a fresh 7-day token atomically.
- Acceptance runs via `P-3` (`§6.5`) and requires a **verified** email matching `email` (`AUTH-07`).

### 8.5 `tickets` — **[BASELINE — OD-03, OD-05, OD-13]**

`id` (UUID, PK), `organization_id` (FK → `organizations`), `number` (integer, not null — human-readable per-org sequential `#number`, `OD-13`), `customer_user_id` (not null), `assignee_user_id` (nullable), `subject` (text, not null), `status` (`open|in_progress|waiting_for_customer|resolved|closed`), `priority` (`low|normal|high|urgent`, default `normal`), `version` (integer, default `1`, not null — optimistic concurrency CAS), `idempotency_key` (text, nullable), `created_at`, `updated_at`, `resolved_at` (nullable), `closed_at` (nullable).

- Unique `(organization_id, number)` and unique `(organization_id, id)`.
- Unique `(organization_id, customer_user_id, idempotency_key) WHERE idempotency_key IS NOT NULL` (`TQ-14`).
- **No `description` column (`TQ-08`):** The customer's initial description is inserted atomically as the ticket's first `public` row in `messages`.
- **Role/status integrity (`TQ-05`):** Composite FKs `(organization_id, customer_user_id)` and `(organization_id, assignee_user_id)` reference `memberships(organization_id, user_id)`, paired with a `BEFORE INSERT OR UPDATE` trigger verifying that `customer_user_id` has `role = 'customer'` (and `status = 'active'` on creation) and `assignee_user_id` (when non-null) is an `active` staff member (`owner|admin|agent`).
- **Atomic allocation (`§6.5` P-12):** `private.assign_ticket_number()` is a `BEFORE INSERT` trigger on `tickets` that assigns `number` from `organizations.next_ticket_number` inside the insert transaction, so the counter rolls back with the ticket. The feature operation looks up a replay by idempotency key **before** the limiter and before allocation, so a replay consumes no number and no rate-limit slot.

### 8.6 `messages` — **[BASELINE — OD-02]**

`id` (UUID, PK), `organization_id` (not null), `ticket_id` (not null), `author_user_id` (FK → `profiles`, not null), `visibility` (`public|internal`), `body` (text, not null), `idempotency_key` (text, nullable), `created_at`.

- Composite FK `(organization_id, ticket_id)` → `tickets(organization_id, id)`; unique `(organization_id, id)`.
- Internal notes (`visibility = 'internal'`) ship in v1 (`OD-02`) and are readable/writable exclusively by active staff (`owner|admin|agent`).
- Messages are immutable in v1 (no edit or delete).
- **Idempotent replies (`TQ-14`):** partial unique index on `(organization_id, ticket_id, author_user_id, idempotency_key) WHERE idempotency_key IS NOT NULL`, so a retried submission cannot create a duplicate message.
- **Initial public message (`S-03`):** Ticket creation inserts the customer's initial description as the ticket's first `public` message with the same `idempotency_key` as the ticket, in the creation transaction; the ticket idempotency lookup is the replay authority.

### 8.7 `message_attachments` — **[BASELINE — OD-12]**

`id` (UUID, PK), `organization_id` (not null, FK → `organizations(id)`), `message_id` (**nullable**), `uploaded_by` (FK → `profiles`, not null), `storage_path` (text, unique, not null — server-generated `id::text`, never client-supplied, immutable, with no filename or tenant in the path), `original_filename` (text, not null — trimmed 1–255 characters with a DB check), `content_type` (text, not null), `size_bytes` (bigint, not null — the **reserved** size), `status` (`pending|available|expired|reclaimed`), `verified_at` (timestamptz, nullable), `created_at`.

- Composite FK `(organization_id, message_id)` → `messages(organization_id, id)`, and the missing direct FK `organization_id` → `organizations(id)`. `message_id` is nullable because bytes arrive **before** the message exists: a ticket created with attachments uploads first, and messages are immutable, so there is no draft to attach to. `message_id` is bound inside the send transaction.
- **State coupling:** `status = 'pending'` ⇒ `message_id IS NULL`; `status = 'available'` ⇒ `message_id IS NOT NULL AND verified_at IS NOT NULL`; `status = 'expired'` ⇒ `message_id IS NULL` (`reclaimed` follows `expired`). Bind `message_id` at finalisation only.
- **Lifecycle:** `pending → available` requires `verified_at`, a matching `uploaded_by = messages.author_user_id`, an unexpired pending row (24 h TTL), ≤5 attachments and ≤25 MB combined for that message; verification sets `verified_at` idempotently and may shrink `size_bytes` (never grow). `pending → expired → reclaimed`; quota is released only on `expired → reclaimed` after Storage confirms deletion. `storage_path` is immutable and equal to `id::text`.
- **Visibility:** `pending` rows are uploader-scoped and invisible to colleagues; `available` rows inherit the message's visibility. The uploader can see their own `expired` and `reclaimed` rows; another user cannot. Expiry runs through `P-9` because uploader-scoped RLS would otherwise hide other users' abandoned rows.
- Attachments belong to a message and inherit that message's `visibility` (`public` vs. `internal`).
- Enforces `OD-12` limits: max 10 MB per file, max 5 files / 25 MB combined per message, allowed types (`image/png`, `image/jpeg`, `image/webp`, `image/gif`, `application/pdf`, `text/plain`, `text/csv`, `text/markdown`), and atomic 500 MB per-org quota (`organizations.storage_used_bytes`).
- **Quota accounting (`P-16`, `P-17`):** the `message_attachments_enforce_lifecycle` trigger atomically reserves quota when a `pending` row is inserted, shrinks it when verification lowers `size_bytes`, and releases it only on `expired → reclaimed`; over-cap raises `53000`. `organizations_protect_storage_used_bytes` rejects direct `storage_used_bytes` changes with `42501` for claimed callers at `pg_trigger_depth() <= 1`, allowing nested P-16 updates and the trusted null-claims fixture/migration path. `tcktr_app` has no `DELETE` grant on `message_attachments`; the quota invariant's app-path scope excludes fixture deletes.

### 8.8 `audit_events` — **[BASELINE — OD-06, OD-07]**

`id` (UUID, PK), `organization_id` (FK → `organizations`, not null), `ticket_id` (nullable), `actor_user_id` (FK → `profiles`, nullable), `actor_type` (`user|system`), `entity_type` (`organization|ticket|membership|invitation`), `entity_id` (UUID, not null), `event_type` (text, not null — constrained to an enumerated closed set), `payload` (jsonb, not null), `created_at`.

- **Closed vocabulary:** `event_type` carries a `CHECK` constraint over the known set (`organization.created`, `ticket.created`, `ticket.status_changed`, `ticket.assigned`, `ticket.unassigned`, `ticket.priority_changed`, `membership.*`, `invitation.*`). Organisation creation records `organization.created` with payload `{name, slug}`. The customer-facing policy is written as an **allowlist** over this set; a free-text column makes an allowlist silently incomplete and a denylist leak on the next event type added.
- **Invitation events (S-02):** `invitation.created` with payload `{email, role}`, `invitation.regenerated` with `{email, role, previousInvitationId}`, and `invitation.accepted` with `{email, role, membershipId}`. `entity_type = 'invitation'`, `entity_id` is the invitation id, `actor_type = 'user'` and the actor is the current user. The database keeps the `invitation.%` `CHECK`; no migration adds the individual names. S-02 writes no membership event; S-10 reads these.
- **Ticket creation (`S-03`):** Exactly one `ticket.created` event: `entity_type = 'ticket'`, `entity_id` and `ticket_id` are the ticket id, `actor_type = 'user'` with the current user as actor, payload `{number, status: "open"}`. Creation writes no notification row; the §13 matrix has no creation event.
- **Ticket status and priority changes (`S-07`):** A status change writes exactly one `ticket.status_changed` event with payload `{from_status, to_status}`; a priority change writes exactly one `ticket.priority_changed` event with payload `{from_priority, to_priority}`. Both use `actor_type = 'user'`, the caller as actor, `entity_type = 'ticket'`, `entity_id` and `ticket_id` the ticket id, and the default `created_at` timestamp. A deferred constraint trigger (`§6.5` P-15) enforces at commit that each status/priority change has exactly one matching same-transaction audit event, scoped by system transaction identity (`xmin` versus the current transaction id, never caller-supplied `created_at`) and matched by exact payload equality (`payload = jsonb_build_object(...)`, never `@>` containment), binding organisation, ticket, entity, event and actor; customer reply provenance is by ticket-customer identity plus a same-transaction public message (no deferred membership lookup); at most one status and one priority change per ticket per transaction is allowed.

- Composite FK `(organization_id, ticket_id)` → `tickets(organization_id, id)` when `ticket_id` is non-null.
- Append-only: `UPDATE` and `DELETE` revoked from `tcktr_app` and blocked by trigger.
- **Visibility (`OD-06`, `OD-07`):**
  - Organization-level events (`ticket_id IS NULL`, e.g., membership/invitation changes): readable by `owner` and `admin` only (`agent` and `customer` denied).
  - Ticket-level events (`ticket_id IS NOT NULL`): readable by all active staff (`owner`, `admin`, `agent`); customers can read **only** `ticket.status_changed` (and `ticket.created`) events on their own tickets, excluding internal-note or assignment events.
- Payloads store structured metadata (e.g., `{ from_status, to_status }`) and never copy message or internal-note text.

### 8.9 `notifications` — **[BASELINE — OD-09, OD-11]**

`id` (UUID, PK), `recipient_user_id` (FK → `profiles`, not null), `organization_id` (FK → `organizations`, not null), `ticket_id` (nullable), `type` (text, not null), `payload` (jsonb, not null), `read_at` (timestamptz, nullable), `created_at`.

- Users can read and update (`read_at`) only their own rows, **and** only while the access predicate holds. `recipient_user_id` alone is insufficient (`NOT-03`): it lets a removed member read their historical rows through the Data API, which is the one remaining domain table reachable by a raw user JWT (`§6.2`).
- **Read-time access check (`NOT-03`):** Both `notifications/queries.ts` and the RLS `SELECT` policy verify that the recipient still holds an `active` membership in `organization_id` **and** is permitted to view `ticket_id`. The policy, for both `authenticated` and `tcktr_app`, is `recipient_user_id = private.current_user_id() AND <active membership> AND (ticket_id IS NULL OR (select private.can_view_ticket(ticket_id)))`. `ticket_id` is nullable, so the org-level branch is explicit and must not fall through to a bare recipient check.
- Payloads carry identifiers and event type only (never message bodies or internal-note previews).

## 9. Database integrity and transaction requirements

- Enforce all foreign keys, composite tenant FKs (`§7.1`), check constraints, and triggers (`§8.3`, `§8.5`) in versioned SQL migrations.
- **Delete behavior (`OD-10`):** Default `ON DELETE RESTRICT` across all domain relationships; history rows (`tickets`, `messages`, `audit_events`) are never deleted or cascaded in v1. The single exception is `profiles.id`, which carries **no** FK to `auth.users` (`§8.1`) so account deletion can proceed independently of retained history.
- **Atomic workflows (`features/*/mutations.ts`):**
  - Ticket creation + `organizations.next_ticket_number` increment + initial `public` message + `audit_events` commit in one transaction.
  - Ticket status/priority/assignment update + `tickets.version` increment + `audit_events` + `notifications` commit in one transaction.
  - Membership status change (`suspended`/`removed`/`deleted_user`) + ticket unassignment + `audit_events` commit in one transaction.
  - Attachment finalisation binds `message_id` and commits in the message transaction; the `P-16` trigger reserves `organizations.storage_used_bytes` atomically when the `pending` row is inserted at upload intent, not at finalisation, and shrinks it on verification (never grows).
  - Quota reaping (`pending → expired`) commits without releasing quota; `expired → reclaimed` releases quota only after the Storage object is confirmed deleted (`P-9`).
- **Optimistic concurrency (`TQ-13`):** Status, priority, and assignment mutations use `UPDATE tickets SET ..., version = version + 1 WHERE id = $1 AND organization_id = $2 AND version = $3`, returning a typed conflict error if zero rows match. The reply-driven reopen is the exception: it holds the ticket row `FOR UPDATE` inside the reply transaction and increments `version` without a CAS predicate, because the lock serializes it. The reply still compares the submitted `tickets.version` under the `FOR UPDATE` lock before writing and returns a stale-version conflict with nothing written on mismatch.
- **Ticket change audit invariant:** A successful status or priority change writes exactly one audit event in the same transaction, enforced at commit by the deferred constraint trigger `tickets_require_change_audit` (`§6.5` P-15); at most one status and one priority change per ticket per transaction is allowed.

## 10. Ticket domain rules — **[BASELINE — OD-03]**

Centralize the transition policy as a pure function in `features/tickets/domain/transitions.ts` (invoked by `tickets/mutations.ts` and `conversations/mutations.ts`, and mirrored by a PostgreSQL validation trigger):

| From                                          | To                     | Who                                                | Trigger / Notes                                                           |
| --------------------------------------------- | ---------------------- | -------------------------------------------------- | ------------------------------------------------------------------------- |
| _(creation)_                                  | `open`                 | Customer                                           | Initial priority defaults to `normal` (`OD-03`)                           |
| `open`                                        | `in_progress`          | Staff (`owner`, `admin`, `agent`)                  | Assignment does **not** auto-transition status                            |
| `in_progress`                                 | `open`                 | Staff                                              | Returns ticket to queue                                                   |
| `open`, `in_progress`                         | `waiting_for_customer` | Staff                                              |                                                                           |
| `waiting_for_customer`                        | `open`                 | Customer (via public reply) or Staff               | Customer public reply transitions automatically                           |
| `open`, `in_progress`, `waiting_for_customer` | `resolved`             | Staff                                              | Sets `resolved_at`                                                        |
| `resolved`                                    | `open` (reopen)        | Customer (via public reply on own ticket) or Staff | Clears `resolved_at`                                                      |
| `resolved`                                    | `closed`               | Staff                                              | Sets `closed_at`; manual only                                             |
| `closed`                                      | `open` (reopen)        | **Staff only** (`owner`, `admin`, `agent`)         | Approved in `OD-03`; customers cannot reply to or reopen `closed` tickets |

- **Priority changes:** Active staff (`owner`, `admin`, `agent`) only; blocked when `status = 'closed'`.
- **Assignment rules (`OD-06`):** `owner` and `admin` may assign/unassign any active staff member; `agent` may assign/unassign **only themselves** (`assignee_user_id = currentUserId` or unassigning when currently assigned to `currentUserId`).

## 11. API and mutation boundaries

Every state-changing operation follows the `actions.ts` → `mutations.ts` → `lib/db` pipeline:

1. **Validate input (`schemas.ts`):** `actions.ts` (or a Route Handler in `app/api/`) parses untrusted input with Zod.
2. **Authenticate (`lib/auth`):** Establish verified claims (`getClaims()` for reads; `getUser()` for identity-sensitive mutations).
3. **Resolve tenant (`lib/tenant`):** Resolve `orgSlug` to `organization_id` and load the caller's active membership and role.
4. **Authorize (`lib/permissions` & `mutations.ts`):** Verify capability, resource ownership (e.g., customer owns ticket; agent self-assign rule), and rate limits (`lib/rate-limit`, `OD-12`).
5. **Apply domain rules:** Execute transition/invariant checks (e.g., `tickets/domain/transitions.ts`) and optimistic concurrency checks (`version`).
6. **Execute transaction (`lib/db`):** Run writes inside `withUserTransaction` (or an enumerated `§6.5` privileged function).
7. **Record audit & notifications:** Insert `audit_events` and `notifications` rows in the same transaction (`§8.8`, `§8.9`).
8. **Revalidate & return:** `actions.ts` revalidates affected paths/tags and returns a typed discriminated union (`{ ok: true, data } | { ok: false, error }`) without leaking private tenant data.

## 12. Storage design — **[BASELINE — OD-12, D2]**

- Private Supabase Storage bucket (`attachments`), zero public URLs, `file_size_limit = 10485760` (10 MB) enforced by Storage itself, created by the slice migration with the exact allowed MIME list (`image/png`, `image/jpeg`, `image/webp`, `image/gif`, `application/pdf`, `text/plain`, `text/csv`, `text/markdown`). The §18 gate asserts the exact `storage.buckets` row and exact `storage.objects` policy inventory (names, commands, roles, normalized quals/with-checks) and includes both in the snapshot/hash.
- **Direct-to-Storage upload — never through a Route Handler.** Vercel caps request bodies at 4.5 MB, so proxying bytes cannot satisfy a 10 MB limit without a beta and a paid memory tier. `TQ-09` is closed by this design. Server Actions create the intent, verify and remove state; the browser sends bytes directly to the signed upload URL with XHR progress.
- **User-scoped minting and secret-key confinement.** Upload-target minting uses `createSignedUploadUrl` through the caller's server Supabase session client (publishable key plus the real user JWT), never the secret key. The browser upload shape is pinned to the installed storage-js multipart `FormData` convention: empty-name file field with `cacheControl=3600`, `apikey` publishable key, user `Authorization: Bearer`, and `x-upsert: false`. Spike C's local result records the signed-upload token TTL as **7200 s** (2 hours) and `upsert: false` single use; a second `PUT` does not overwrite the verified bytes ([docs/spikes/C.md](spikes/C.md)). The secret key is confined to `lib/storage` object verification, deletion and download signing and never queries domain tables.
- **Reserve at intent, maintained by trigger.** The server generates the object path as `storage_path = id::text` (the attachment UUID, never client-supplied, no filename or tenant in the path) and inserts the `message_attachments` row as `status = 'pending'`, `message_id = NULL`, with the reserved `size_bytes`. The `P-16` `message_attachments_enforce_lifecycle` trigger atomically reserves quota on `organizations.storage_used_bytes` in that transaction (serialising on the organisation row and raising `53000` when the 524288000-byte cap would be exceeded), so no upload target is minted when the reservation fails. There is no application-side direct `UPDATE organizations` reservation; `P-17` rejects direct changes to `storage_used_bytes` with `42501` for claimed callers unless nested from P-16 (`pg_trigger_depth() >= 2`) or via the trusted null-claims fixture/migration path.
- **Branch A/B and `storage.objects` policy.** Branch A baseline is **no `INSERT` policy** on `storage.objects` for `authenticated`. Spike C's local TQ-19 result is **Branch B** ([docs/spikes/C.md](spikes/C.md)): `createSignedUploadUrl` itself is RLS-checked on `INSERT` as `authenticated`. The slice migration therefore adds only the narrow `INSERT` policy for `authenticated` on `storage.objects` with `WITH CHECK (bucket_id = 'attachments' AND private.can_upload_attachment(name))` (`P-18`), scoped to the caller's own `pending` `message_attachments` row whose server-generated `storage_path` matches; no `anon`, `UPDATE` or `DELETE` policy exists. Direct unsigned `PUT` is rejected for unreserved, other-user and consumed/expired paths. In Branch B a direct `PUT` to the caller's own reserved pending path is accepted by that narrow policy; this own-pending residual is recorded rather than claimed as rejection, and remains quota-reserved, private and verify-gated. Hosted Storage proof is unclaimed. Spike C's Realtime half remains S-09.
- **Verification (`verifyUpload`, `lib/storage`):** once the object exists, `HEAD` for the real length and a ranged `GET` of the leading kilobytes for content inspection (Spike C confirmed `HEAD` plus ranged `GET`/`206` support). Binary types require exact magic-byte signatures; text types are validated as an allowed type plus valid UTF-8 with no NUL in the leading probe. Reconcile reserved against actual: **shrink silently, grow never** — reject when `actual > reserved`. A rejected upload deletes its object immediately; nothing lingers. Verification sets `verified_at` idempotently and may shrink `size_bytes` (never grow).
- **Lifecycle and TTL:** `pending → available` on send, binding `message_id` inside the send transaction only when `verified_at` is set, `uploaded_by = messages.author_user_id`, the pending row is unexpired within the 24 h TTL, and the message has ≤5 attachments and ≤25 MB combined. Abandoned rows run `pending → expired → reclaimed`; quota is released only on `expired → reclaimed` after Storage confirms deletion. The lazy reaper is called best-effort at upload intent (`private.expire_pending_attachments()` marks rows past 24 h as expired and returns up to 50 oldest expired paths/sizes; `private.reclaim_expired_attachment(p_attachment_path)` confirms deletion and releases quota only on reclaim). The bucket's 10 MB cap is the second line of defence against a client that under-declares size.
- **Limits (`OD-12`):** max **10 MB** per file, max **5 attachments** and **25 MB** combined per message, allowed MIME types (`image/png`, `image/jpeg`, `image/webp`, `image/gif`, `application/pdf`, `text/plain`, `text/csv`, `text/markdown`). Per-message limits are enforced server-side at finalisation (and intent batch checks use the caller's explicit `existingAttachmentIds`; no org-wide pending cap), not only in the UI. **No new upload-intent rate-limit bucket:** OD-12's enumerated limits remain ticket creation, message submission and invitation creation; the 500 MB quota, 5-file batch check and lazy reaper bound abuse, recorded as an accepted risk.
- **Downloads:** the Route Handler at `/api/attachments/[attachmentId]/download` (with `attachments/queries.ts`) checks ticket and message visibility (`public` vs. `internal`) and active membership, then redirects to an absolute **60 s** signed URL that forces attachment download; route responses are `no-store`. Unauthorised hits return a blank **404** (anti-oracle). `storage.objects` `SELECT` delegates to `P-6`, which resolves the caller internally and denies internal-note attachments to customers.
- **Quota invariant:** `SUM(size_bytes) WHERE status IN ('pending','available','expired')` equals `organizations.storage_used_bytes` in every state, maintained atomically by the P-16 trigger. Quota is released only after the Storage object is confirmed deleted, so the failure direction is always over-counting, never under-counting: an unresolved deletion leaves the row `expired` and quota held until a retry reclaims it. `tcktr_app` has no `DELETE` grant on `message_attachments`; the invariant's app-path scope excludes trusted fixture deletes.

## 13. Realtime, notifications and email

### Realtime — **[BASELINE — OD-11]**

- Supabase Realtime is enabled **exclusively for in-app notifications (`notifications` table)** so the navigation bell updates live without page refresh.
- Ticket lists, ticket details, and message threads use standard Server Component rendering and Next.js cache revalidation (`revalidatePath`), keeping Realtime out of ticket/message tables.
- `notifications` must be added to the `supabase_realtime` publication (`ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;`) and private channels enabled; otherwise Realtime emits nothing even when RLS permits `SELECT`.
- `SELECT` access is governed by `P-8` (active membership + ticket visibility), not by a bare recipient check — a removed member must not stream their own historical rows.
- **Revocation caveat (`D6`):** Realtime computes channel permissions at connect/join and caches them for the connection, so a removed member may keep receiving events until their JWT expires. Database reads, Server Actions, Route Handlers and Storage authorization revoke immediately; only notification delivery lags. This is bounded by ID-only payloads plus a client re-query under RLS, and by a short JWT lifetime (~15 min). The SPEC must not claim per-event immediacy — Spike C verifies actual behaviour.
- The UI client component (`features/notifications/components/`) treats Realtime events as a refresh/append signal and reconciles cleanly on reconnect.

### Notification event matrix — **[BASELINE — OD-09]**

Notifications are inserted atomically in the same transaction as the triggering mutation via `P-4` (`§6.5`):

| Triggering event                                      | Recipients                                                                                     | Never notified                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------- |
| Ticket assigned / reassigned (`assignee_user_id` set) | New `assignee_user_id` (if active staff and ≠ actor)                                           | Customer; previous assignee; actor    |
| Customer posts public reply                           | Current `assignee_user_id` (if active); **or all active staff** in org if ticket is unassigned | Customer; suspended/removed staff     |
| Staff posts public reply                              | Ticket's `customer_user_id` (if active)                                                        | Other customers; staff                |
| Ticket status changed                                 | Ticket's `customer_user_id` (if active) and `assignee_user_id` (if active and ≠ actor)         | Other customers                       |
| Staff posts internal note (`OD-02`)                   | None (or mentioned/assigned staff only if explicitly configured; **never customers**)          | **Customer (strict release blocker)** |

### Email — **[BASELINE — OD-08]**

- **No authentication email in v1 (`ADR-0014`):** Google asserts the address and `email_confirmed_at` is set at first sign-in, so there is no verification or recovery mail. No SMTP provider, SPF/DKIM/DMARC records or `auth.` sending subdomain are required, and `rate_limit_email_sent` does not apply.
- **Transactional application email (`NOT-05`, P2):** deferred. Invitations in v1 generate a copyable `/invite/[token]` link in the UI (`OD-08`); an admin can regenerate it, which revokes the previous token immediately and shows the new one once.
- The local stack still runs its mail service for future slices, but v1 exercises no mail path.

## 14. Caching and data freshness

- **[DOCUMENTED]** Authenticated routes carry session-refresh cookies and must never be statically cached or CDN-cached. `@supabase/ssr`'s `setAll` callback supplies `cache-control`, `expires` and `pragma` headers; these must be copied onto any replacement response (notably in `proxy.ts`), or a CDN can cache a response containing `Set-Cookie`.
- Organization-scoped routes (`/o/[orgSlug]/...`) rely on dynamic server rendering and explicit `revalidatePath` calls inside `features/*/actions.ts` after mutations.
- Test organization switching (`/o/org-a/...` → `/o/org-b/...`) to confirm zero cross-tenant cache bleed.

## 15. Testing strategy

### Feature unit tests (`features/*/tests/*.test.ts`)

- Zod input validation (`schemas.test.ts` — verifying browser-safe imports and boundary rejections).
- Pure ticket transition rules (`tickets/tests/transitions.test.ts` — all `OD-03` transitions, customer reopen behavior, staff reopen of `closed` tickets).
- Capability matrix enforcement (`lib/permissions` unit tests covering every cell of `§7.2.1`).

### Feature integration tests (`features/*/tests/*.integration.test.ts`, real PostgreSQL + Supabase roles)

- **Fail-closed wrapper:** any query outside `lib/db`'s `withUserTransaction` fails with `permission denied`.
- **Data API closure:** requests to PostgREST with a valid user JWT and publishable key cannot read or mutate domain tables (`§6.2`).
- **Capability matrix parity:** parameterized tests running the same `§7.2.1` matrix against both `queries.ts`/`mutations.ts` and direct SQL under `tcktr_app` RLS.
- **Derived-record isolation (`MSG-06`):** verify a `customer` cannot read internal notes, internal-note attachments, internal/assignment audit events (`OD-07`), or notifications triggered by internal notes (`OD-09`).
- **Identity helper:** every policy runs as `tcktr_app` with `private.current_user_id()`; a policy referencing `auth.uid()` fails with `42501` and must fail the suite.
- **Notification access (`NOT-03`):** a removed or suspended member receives zero rows for their historical notifications over both `tcktr_app` and a raw user JWT (`authenticated`).
- **Helper oracle:** no `SECURITY DEFINER` function executable by `authenticated`/`anon` accepts a user-id argument (`§6.5`).
- **Storage policy surface:** an authenticated direct `PUT` without a server-minted signed target is rejected for unreserved, other-user and expired/consumed paths; Branch B's own-pending-path acceptance is the recorded residual (`§12`, `docs/spikes/C.md`); internal-note attachments are denied by `P-6`.
- **Quota invariant (`§12`):** `SUM(size_bytes) WHERE status IN ('pending','available','expired')` equals `organizations.storage_used_bytes` in every state, including after a simulated Storage-delete failure (row stays `expired`, quota stays held) and after a successful reclaim; P-16/P-17 trigger and direct-update checks cover the lifecycle.
- **Lifecycle & invariants:** single-owner enforcement (`OD-04`), automatic ticket unassignment on member suspension/removal (`OD-05`), account deletion anonymization (`OD-10`), 7-day invite expiry & one-pending-invite constraint (`OD-08`), atomic quota enforcement (`OD-12`), and `tickets.version` CAS conflicts.
- **Invitation acceptance (`OD-01`, `OD-08`, `AUTH-07`):** through `P-3`, a confirmed matching address accepts; a verified mismatch and an unconfirmed identity are rejected; expired, revoked and already-accepted invitations are rejected; a token is single use; the membership matrix (none, active same role, active different role, removed with and without assigned tickets, suspended, `deleted_user`) is covered; acceptance writes one `invitation.accepted` event.
- **S-03 coverage:** atomic per-organisation numbering (including a two-connection race and a held-organisation lock), idempotent replay, the initial-message transaction rollback and the persistent per-user limiter with its invitation wiring run against real PostgreSQL and Supabase roles.

### End-to-end tests (`tests/e2e/`)

Playwright tests covering multi-org switching, invite-only customer onboarding (`OD-01`), ticket creation with `#number` (`OD-13`), public vs. internal conversations, attachment upload/download permissions, live notification delivery (`OD-11`), member suspension/removal, and account deletion (`OD-10`).

## 16. Observability and error handling

- Structured logs (`lib/observability`) with request correlation IDs.
- Never log access tokens, raw invitation tokens, passwords, JWT claim payloads, or message/internal-note bodies.
- Return generic `Not Found` / `Forbidden` errors where revealing resource existence would leak cross-tenant data.
- Typed error taxonomy in `lib/observability`: `ValidationError`, `UnauthenticatedError`, `ForbiddenError`, `NotFoundError`, `ConflictError` (optimistic concurrency / duplicate invite), `QuotaExceededError` (SQLSTATE `53000`), `RateLimitError`, and `AttachmentRejectedError` (extends `ValidationError` with `reason: "type" | "size" | "too-many" | "total-size" | "signature"`).

## 17. Environment and deployment

Separate local, preview/test, and production environments:

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (client-safe).
- `DATABASE_URL` (restricted login role for `lib/db` request transactions) and `DIRECT_DATABASE_URL` (migrations only).
- `SUPABASE_SECRET_KEY` (server-only, never imported in client bundles or ordinary feature queries).
- `NEXT_PUBLIC_APP_URL` (used when formatting copyable `/invite/[token]` links in `OD-08`).

## 18. Migration and schema workflow

- Commit Drizzle schema files and generated SQL migrations (`drizzle-kit generate` + `drizzle-kit migrate`). Do not use `drizzle-kit push` for policies. **[DOCUMENTED]**
- Keep SQL-only objects (`tcktr_app` role, `FORCE ROW LEVEL SECURITY`, grants, `SECURITY DEFINER` functions in `§6.5`, and validation triggers) in reviewed SQL migrations alongside table creation.
- **CI drift gate (`TQ-15`)** runs against a freshly migrated database and has three parts:
  1. **Generated coverage** — query `pg_class` for _every_ table in `public` and assert `relrowsecurity` **and** `relforcerowsecurity`, plus no `anon` privilege outside an explicit allowlist. Generated, not enumerated: a hand-written list silently passes over a table someone added and forgot to assert.
  2. **Explicit assertions** — roles (`tcktr_app` NOLOGIN and no `BYPASSRLS`; login role `NOINHERIT`), exact `EXECUTE`/table/column grants for `PUBLIC`, `anon`, `authenticated` and `tcktr_app` (the only `authenticated` `private` schema privileges are `USAGE` on schema `private` — schema-wide — and `EXECUTE` on P-6 and P-18), `SECURITY DEFINER` helpers (`prosecdef`, `proconfig` pinned `search_path`, no user-id parameter), the exact `storage.buckets` row and exact `storage.objects` policy inventory (names, commands, roles, normalized quals/with-checks; no `anon`, `UPDATE` or `DELETE` policy), and expected indexes via `pg_indexes`.
  3. **Normalized snapshot** — sorted, formatting-stripped hash of `pg_policies`, `pg_proc`, grants and the exact `storage.buckets` row and `storage.objects` policy inventory, as a low-noise alarm for what neither assertion thought of. Never a raw catalog diff: planner-formatted `qual`/`with_check` text makes that flaky.
- Index **existence** belongs in the gate (milliseconds, no data). Row-volume `EXPLAIN (ANALYZE, BUFFERS)` runs (10k–50k rows) are a separate one-off benchmark, never a routine CI step.
- Never manage Supabase-owned schemas (`auth`, `storage`, `realtime`) via Drizzle schema generation.

## 19. Architecture decision records required

1. **Code organization & three-layer boundaries (`app/` vs. `features/*` vs. `lib/*`)** — enforcing thin pages, feature-owned operations, and no service/repository bloat. _(New)_ [ADR:](adr/0001-code-boundaries.md)
2. Supabase Auth session handling (`getClaims` vs. `getUser`, `TQ-11`). [ADR:](adr/0002-auth-session-and-mail.md)
3. Drizzle v1 pin (`1.0.0-rc.6`), `node-postgres` driver, pooler mode, and transaction-scoped RLS context (`TQ-01`, `D4`, `D7`) — including the revert checkpoint to `0.45.x`, taken at the end of the Foundation milestone. [ADR:](adr/0003-driver-transaction-rls-drift.md)
4. Database roles and Data API closure (`TQ-02`). [ADR:](adr/0004-database-roles-data-api.md)
5. Membership-based tenant authorization, single-owner partial index (`OD-04`), and capability matrix single source of truth. [ADR:](adr/0005-membership-tenant-authorization.md)
6. Internal-note and derived-record visibility (`OD-02`, `OD-07`, `MSG-06`). [ADR:](adr/0006-derived-record-visibility.md)
7. Enumerated privileged operations register, `SECURITY DEFINER` guardrails, and the no-user-id-argument invariant (`§6.5`, `TQ-12`). Record the condition under which a deferred constraint trigger becomes mandatory for audit: the moment a **second** write path to `tickets` exists (admin RPC, backfill, trigger-to-trigger). [ADR:](adr/0007-privileged-operations-and-audit.md)
8. Storage upload/magic-byte validation, atomic 500 MB org quota, the three-state attachment lifecycle, and signed-URL lifecycle (`OD-12`, `TQ-09`). [ADR:](adr/0008-attachment-lifecycle-and-upload.md)
9. Scoped Realtime notifications channel (`OD-11`) and transactional fan-out (`OD-09`). [ADR:](adr/0009-notification-delivery.md)
10. RLS identity helper (`private.current_user_id`) and the hosted `auth`-schema limitation (`D1`). [ADR:](adr/0010-rls-identity-helper.md)
11. Attachment lifecycle and quota failure direction — over-count, never under-count (`D2`). [ADR:](adr/0011-quota-failure-direction.md)
12. Design-system adoption — Atlas, slate dark as the default, light via the `light` class, and foreground-only colour. [ADR:](adr/0012-adopt-atlas.md)
13. Root-level source tree — `app/`, `features/`, `lib/` and `components/` at the repository root, with `@/*` mapped to `./*`. [ADR:](adr/0013-root-level-source-tree.md)
14. Google-only sign-in and no Auth email in v1 — provider assertion of a verified address, `getClaims` on an asymmetric key, the local credential bypass for tests, and the removal of `AUTH-03`. [ADR:](adr/0014-google-only-sign-in.md)
15. Organisation-scoped chrome — the `/o/[orgSlug]` layout resolves active membership for presentation only, chooses the staff or customer shell, and never acts as the authorization boundary; queries and mutations re-verify independently (`§4.1`, `§4.4`). [ADR:](adr/0015-organisation-chrome-is-presentation.md)
16. Reading preference — dark as the default, light chosen by the person in P-19's Appearance section, remembered in the browser and applied as the existing `light` class; no account storage, no media query, no operating-system preference, no second design language. [ADR:](adr/0016-reading-preference.md)
17. Slug history — `organization_slugs` is appended by a structural `AFTER UPDATE OF slug` trigger backed by the pinned `SECURITY DEFINER` function registered as §6.5 P-10; the table stays `SELECT`-only for `tcktr_app`, and creation remains `create_organization` (`ORG-11`, `§8.2`). [ADR:](adr/0017-structural-slug-history-trigger.md)
18. Invitation preview and acceptance — `P-11` previews invitation facts by token hash (`STABLE`) and `P-3` accepts under a row lock with verified `auth.users.email_confirmed_at`, expiry/revocation/single use, the membership matrix, the removed-with-assigned-tickets guard and audit in the same transaction; SHA-256 token hash, no user-id argument, `tcktr_app`-only `EXECUTE`, no service-role path. [ADR:](adr/0018-invitation-preview-and-acceptance.md)
19. Ticket creation, numbering and rate limits — `P-12` assigns the per-organisation `number` from a `BEFORE INSERT` structural trigger that locks the organisation row and rolls the counter back with the transaction; creation looks up a replay before allocation, inserts the initial public message with the same idempotency key and exactly one `ticket.created` audit event, and `P-13` consumes a private per-user fixed-window counter (10 tickets/hour, 20 invitations/hour with resend counted, 30 messages/hour across public replies and internal notes) through a `SECURITY DEFINER` function. [ADR:](adr/0019-ticket-creation-numbering-and-rate-limits.md)
20. Shared application role and table-wide grants — `tcktr_app` serves staff and customers, so column-level `SELECT` grants cannot vary by claim; RLS remains the row boundary and the operational columns on `organizations` and `profiles` are accepted as readable until a customer-facing role or view exists. [ADR:](adr/0020-table-wide-grants-for-shared-app-role.md)

## 20. Technical spikes and release gates

Spike A is split, because it tests independent layers. Conflating them makes any failure ambiguous — you cannot tell whether the role, the helper, the driver or the pooler broke.

**Order of work:** A0 before any schema work. Nothing external gates the sequence: sign-in is Google-only, so there is no mail path to set up (ADR-0014).

### Spike A0 — Hosted pooler feasibility (binary, ~30 minutes, hosted)

One question only: does `SET LOCAL ROLE` plus `set_config` survive Supavisor _transaction_ mode at all? Connect as `tcktr_login` through the pooler, `BEGIN` → `SET LOCAL ROLE tcktr_app` → `set_config` a claim → `SELECT` → `COMMIT`, then repeat with a different claim on the same pooled connection and assert the second query sees only the second identity. Local cannot answer this (PgBouncer, pooling off). If it fails, §6.6 applies and the authorization layer changes — which is why this runs before the schema exists. Timeouts, concurrency, rollback and pool sizing are **A2**, not here.

### Spike A1 — Authenticated Drizzle + RLS over a direct connection (blocking, local)

- `SET LOCAL ROLE tcktr_app` plus `set_config` for **both** `request.jwt.claims` and `request.jwt.claim.sub` bind safely inside `lib/db`.
- `private.current_user_id()` is callable from policies as `tcktr_app` (`STABLE`, `SECURITY DEFINER`, owned by `postgres`, `search_path = ''`, no domain-table reads).
- RLS isolates organizations and enforces `customer` vs. `staff` visibility, including internal-note derived records.
- Unwrapped queries fail closed with `permission denied`; `has_table_privilege('tcktr_login', 'public.tickets', 'select') = false`.
- `pgTable.withRLS(...)` emits the intended policies, `FORCE ROW LEVEL SECURITY` is present, and custom migrations carry roles, grants, functions, triggers and publications.
- **Acceptance criteria include the `§18` drift gate**, scoped to the A1 schema slice. The gate is written _with_ the first migration, not retrofitted, so there is no window in which the schema exists unguarded. Expand the same suite as each later migration lands; A1 does not wait for feature tables it does not own.

### Spike A2 — Hosted pooler behaviour (blocking, hosted)

Local runs PgBouncer with pooling disabled, so it cannot prove Supavisor. Against a hosted project, prove:

- Transaction-mode pooling preserves the request-scoped role and claims and leaks nothing across reused connections (`max: 1`, sequential and concurrent).
- Custom-role login (`tcktr_login.<project-ref>`) works through the pooler.
- `statement_timeout` and `idle_in_transaction_session_timeout` behave as configured.
- Data API closure: with the Data API disabled, `/rest/v1/tickets` rejects a valid user JWT while Storage and Realtime continue to work.

### Spike B1 — Supabase SSR session lifecycle, Google sign-in and the migration-role probe

- `proxy.ts` cookie refresh; `getClaims()` / `getUser()` verification in `lib/auth`.
- Google sign-in end to end: the `/auth/callback` PKCE exchange, and the observed claims — `email` top-level, `provider` in `app_metadata`, no top-level `email_verified`, `alg` an asymmetric `ES256` with a `kid`.
- Non-cached authenticated responses, including copying `@supabase/ssr`'s `cache-control`, `expires` and `pragma` headers onto any replacement response.
- A read-only hosted probe that the migration role can read `auth.users.email_confirmed_at`; no write and no schema change.

### Spike B2 — AUTH-07 on `/invite/[token]`

- `AUTH-07` enforcement for `/invite/[token]` via `email_confirmed_at`: a confirmed address matching the invitation accepts; a verified address that does not match is rejected; an unconfirmed local identity is rejected; an accepted invitation is recorded. Google identities are always confirmed, so the unconfirmed-user case is constructible only against the local stack with email confirmations on (ADR-0014).

### Spike C — Storage, quota & Realtime notifications

- Magic-byte validation and the "grow never" reconciliation.
- The signed-upload-URL / `storage.objects` policy fork, including an authenticated direct `PUT` rejection test.
- `P-6` denial for internal-note attachments; short-lived signed URLs.

**Storage half result (local only, 2026-12-15):** PASS; TQ-19 **Branch B**; signed-upload token TTL 7200 s; request wire shape, `upsert: false` non-overwrite and `HEAD` + ranged `GET` inspection recorded in [docs/spikes/C.md](spikes/C.md). Hosted Storage proof is unclaimed; a direct `PUT` to the caller's own reserved pending path is the recorded Branch B residual (`§12`). The Realtime half — `notifications` added to the `supabase_realtime` publication with private channels enabled, plus a two-user delivery test — remains S-09's work and is not claimed here.

### Release blockers

- Any cross-tenant read or write, or customer access to another customer's ticket.
- Any customer access to internal notes or derived records (internal attachments, internal/assignment audit events, internal-note notifications).
- Any ordinary query in `queries.ts`/`mutations.ts` executing outside `lib/db`'s RLS wrapper or using a service-role bypass.
- Any domain table reachable via Supabase Data API with broader rights than `tcktr_app`.
- Any privileged operation not enumerated in `§6.5`, or any `SECURITY DEFINER` function callable by `authenticated`/`anon` that accepts a user-id argument.
- Any breach of `OD-12` attachment limits, file-signature checks, or the atomic org storage quota invariant.
- Any domain RLS policy referencing `auth.uid()` directly instead of `private.current_user_id()`.
- Any Core release without working Google sign-in.

## 21. Open technical questions

| ID    | Question                                                                                                                | Current status                                                                                                           | Notes / Spike                                                                                                                                                                                                                                                                                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TQ-01 | Drizzle driver and pooler mode                                                                                          | **[BASELINE — D4]** `drizzle-orm/node-postgres` + `pg`                                                                   | Closed by `D4`; pooled behaviour validated in Spike A2                                                                                                                                                                                                                                                                                           |
| TQ-02 | Hosted Supabase support for `tcktr_app` role, `SET LOCAL ROLE`, and Data API closure                                    | **[PROPOSED]** `§6.2`                                                                                                    | Spike A                                                                                                                                                                                                                                                                                                                                          |
| TQ-03 | Customer representation in `memberships` (`role = 'customer'`) with `is_staff`/`is_customer` helpers                    | **[BASELINE — OD-01]**                                                                                                   | Closed by `OD-01`; verify via matrix tests                                                                                                                                                                                                                                                                                                       |
| TQ-04 | Single-owner invariant via partial unique index + trigger                                                               | **[BASELINE — OD-04]**                                                                                                   | Closed by `OD-04`                                                                                                                                                                                                                                                                                                                                |
| TQ-05 | Role/status-sensitive FKs (`customer_user_id`, `assignee_user_id`) via `BEFORE INSERT/UPDATE` trigger                   | **[PROPOSED]** `§8.5`                                                                                                    | Validate in schema migration                                                                                                                                                                                                                                                                                                                     |
| TQ-06 | Audit events: written in `mutations.ts` transaction vs. DB triggers                                                     | **[BASELINE]** Written in `mutations.ts` in the same transaction; append-only enforced by grants plus a blocking trigger | A deferred constraint trigger is added only if a second write path appears (ADR 7)                                                                                                                                                                                                                                                               |
| TQ-07 | Active organization context via `/o/[orgSlug]` URL segment                                                              | **[BASELINE]** `§4.3`                                                                                                    | Closed                                                                                                                                                                                                                                                                                                                                           |
| TQ-08 | Ticket initial description stored as first `public` message (no `tickets.description` column)                           | **[BASELINE]** `§8.5`                                                                                                    | Closed                                                                                                                                                                                                                                                                                                                                           |
| TQ-09 | Attachment upload transport                                                                                             | **[BASELINE — D2]** Direct-to-Storage signed upload + server verification                                                | Closed by `D2`; the Vercel 4.5 MB body cap makes the Route Handler path impossible                                                                                                                                                                                                                                                               |
| TQ-10 | Test topology                                                                                                           | **[BASELINE — D5]** Local stack for CI/RLS; hosted project on demand for A2/B/C                                          | Split by `D5`; local PgBouncer cannot prove Supavisor                                                                                                                                                                                                                                                                                            |
| TQ-11 | `getClaims()` for reads vs. `getUser()` for identity-sensitive mutations                                                | **[BASELINE]** `§5`                                                                                                      | Closed. Roles are never in claims and membership is re-read per transaction, so a stale local claim cannot grant access; the banned-token window is bounded by the 15-minute JWT lifetime (`D6`)                                                                                                                                                 |
| TQ-12 | Privileged operations mechanism (`SECURITY DEFINER` functions with pinned `search_path`) & profile provisioning trigger | **[BASELINE]** `§6.5`                                                                                                    | Closed by the register and the no-user-id invariant; mechanics proven in A1                                                                                                                                                                                                                                                                      |
| TQ-13 | Optimistic concurrency via `tickets.version` CAS                                                                        | **[BASELINE]** `§9`                                                                                                      | Closed                                                                                                                                                                                                                                                                                                                                           |
| TQ-14 | Ticket/message creation idempotency via client `idempotency_key`                                                        | **[BASELINE]** `§8.5`                                                                                                    | Closed                                                                                                                                                                                                                                                                                                                                           |
| TQ-15 | SQL-only objects and CI schema/grant drift check alongside `drizzle-kit`                                                | **[BASELINE]** Generated catalog coverage + explicit assertions + normalized hash snapshot (`§18`)                       | Built with the first migration; run in CI and in A1's acceptance criteria                                                                                                                                                                                                                                                                        |
| TQ-16 | Realtime scoped to `notifications` only (`OD-11`); email deferred to P2 (`OD-08`)                                       | **[BASELINE — OD-08, OD-11]**                                                                                            | Closed; validate Realtime in Spike C                                                                                                                                                                                                                                                                                                             |
| TQ-17 | RLS helper-function performance                                                                                         | **[BASELINE]** Not a spike                                                                                               | Index existence asserted in the `§18` gate; row-volume `EXPLAIN (ANALYZE, BUFFERS)` is a one-off benchmark, never a routine CI step                                                                                                                                                                                                              |
| TQ-18 | FK delete behavior (`ON DELETE RESTRICT` + account anonymization `OD-10`)                                               | **[BASELINE — OD-10]**                                                                                                   | Closed by `OD-10`; `profiles.id` is the documented exception (`§8.1`)                                                                                                                                                                                                                                                                            |
| TQ-19 | Whether Supabase signed upload URLs authorize without a `storage.objects` `INSERT` policy                               | **[CLOSED — Spike C local result: Branch B]**                                                                            | Closed by the local Spike C two-run result in [docs/spikes/C.md](spikes/C.md): run (a) with no policy failed with RLS `403` on mint, run (b) with the temporary permissive policy passed; hosted Storage proof remains unclaimed. Branch B is implemented as the narrow P-18 `INSERT` policy (`§6.2(4)`, `§12`); the Realtime half remains S-09. |

## 22. Definition of technical completion

The architecture is ready for feature implementation when:

- Spikes A1, A2, B and C pass and their ADRs (`§19`) are recorded.
- The three-layer boundary conventions (`app/`, `features/*`, `lib/*`) are scaffolded with ESLint/import rules preventing cross-feature internal imports and `server-only` leaks into `schemas.ts` or Client Components.
- The capability matrix (`§7.2.1`) and privileged operations register (`§6.5`) are locked in code and tested against real PostgreSQL roles in CI.
- All reviewed SQL migrations (tables, composite FKs, triggers, grants, `FORCE ROW LEVEL SECURITY`, `storage.objects` policies) apply cleanly from scratch.
