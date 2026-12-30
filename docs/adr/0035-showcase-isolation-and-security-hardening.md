---
id: ADR-0035
title: Showcase isolation and security hardening
status: Accepted
date: 2026-12-30
deciders: project owner
supersedes: ADR-0030 (decisions 2, 5, 8 and 9, and its rejection of demo checks in database authorization), ADR-0034 (the shared-cookie, persona-membership purge, global upload block, bounded purge race and unidentifiable legacy-user accepted risks)
affects:
  [
    SPEC §3,
    SPEC §5,
    SPEC §6.5,
    SPEC §8.10,
    SPEC §17,
    SPEC §17.1,
    SPEC §18,
    SPEC §19,
    FLOWS,
    UI-REFERENCE,
    DEPLOYMENT,
    ARCHITECTURE,
    PROGRESS,
    portfolio showcase plan,
    tour refinement plan,
    S-13 plan,
  ]
---

## Context

[ADR-0030](0030-showcase-sandbox-lifecycle.md) built the Showcase from fresh
synthetic Supabase Auth users, a private assignment registry and nine
privileged operations, with the demo layered on the real product routes.
[ADR-0034](0034-demo-on-existing-project.md) then placed the demo on the
existing production Vercel project and shared Supabase database and accepted
the resulting shared-cookie, shared Auth/database/Storage/purge and global
upload-off risks.

Security review found that the accepted model had a cross-tenant deletion
vulnerability and several isolation gaps:

- Demo personas were ordinary real users with no administrator-controlled
  identity marker. They could create or join real organisations, while purge
  discovered organisations through persona memberships and then deleted
  `OR user_id = ANY(persona_ids)` across organisation-owned tables. A demo
  persona added to a real organisation put that organisation in purge scope.
- Real and demo sessions shared the Supabase default cookie. Starting,
  switching or exiting the demo overwrote the owner's real session, and exit
  broadly cleared `sb-*` cookies.
- Demo provisioning wrote Auth users before recording their IDs and relied on
  deterministic emails for discovery, compensation and purge. A duplicate
  email could target an existing user, and a partial failure could leave an
  identity that looked real.
- Purge deleted Auth users before the domain purge and before any ownership
  preflight. There was no strict deletion boundary, no structured preflight
  failure/retry state and no cleanup for Storage objects that landed after a
  purge pass.
- Uploads were controlled by a global demo uploads toggle that also blocked
  real organisations, while direct demo upload paths were not permanently
  denied.
- The demo workspace lived under real `/o/[orgSlug]` routes, so route,
  session and UI behaviour could not distinguish real and demo access.
- Legacy users mapped to an assignment without the new marker, and unmarked,
  unregistered identities of uncertain origin, need explicit fail-closed
  handling rather than assumptions about email patterns.

The approved architecture below is a coordinated database, Auth-creation,
provisioning, purge, session and routing change. It must ship as one release
boundary; database/purge semantics that need markers cannot ship without the
matching Auth creation, registration and compensation changes. Production was
not queried, modified or deployed while implementing this record.

## Decision

1. **Administrator marker plus registry cross-check.** Each demo Auth user is
   created with administrator-controlled `app_metadata`
   `{tcktr_demo: true, demo_assignment_id: <assignment UUID>, demo_persona:
<customer|agent|owner>}`. `user_metadata` is display-only and never
   authorizes anything. The private assignment registry remains authoritative
   for assignment lifecycle and organisation ownership. The `demo-` slug
   prefix is not required and is never an authorization boundary.

2. **Database classification fails closed.** Database security resolves the
   authenticated subject from the trusted transaction context, reads
   `auth.users.raw_app_meta_data` only inside narrowly scoped `SECURITY
DEFINER` helpers, cross-checks it against `private.demo_assignments` and
   classifies every subject as `real`, `active_demo`, `provisioning_demo`,
   `revoked_demo`, `legacy_demo`, `orphan_demo` or `mismatch_demo`. Raw Auth
   metadata is never exposed to application roles. The classification works
   for ordinary app transactions, manually constructed `VerifiedClaims`
   paths, direct database sessions with local Supabase JWTs and direct
   Storage requests. Only `active_demo` grants demo data access; every
   non-`real` status denies real access; disagreement between marker and
   registry fails closed.

3. **Legacy identities and classification limits.** A registry-mapped user
   without a valid marker is `legacy_demo`: it is denied real routes and real
   organisations, is never promoted to an active demo identity at runtime and
   is denied active demo access until an approval-gated controlled backfill or
   purge handles it. A marker-only identity is `orphan_demo` and is denied
   everywhere. An unmarked, unregistered Auth user cannot be reliably
   distinguished from an ordinary real user at runtime. Email-pattern matching
   is not runtime authorization or deletion logic; it may only be used by the
   separately approved production read-only audit to identify candidates for
   manual classification. **Production cutover remains blocked until that
   audit classifies ambiguous legacy demo users and sessions.**

4. **Provisioning order and compensation.** Provisioning claims a
   `provisioning` assignment, creates each persona Auth user with the admin
   marker, immediately registers that exact ID against its assignment/persona
   through `private.demo_register_persona_identity`, and repeats for all
   personas. Activation then registers the exact demo organisation in the
   registry before memberships are written, seeds the workspace and marks the
   assignment `active` only after everything succeeds, preferably atomically.
   Membership guards allow correctly registered persona/org pairs while
   `provisioning`; read authorization requires `active`. A duplicate-email
   failure leaves the existing user untouched. Compensation deletes only an
   exact ID created by the current attempt or a registered mapping whose
   administrator marker matches. If ownership cannot be proven, the user is
   left untouched, the assignment stays denied/non-active and the failure is
   surfaced. No compensation, purge or audit path discovers Auth users by
   deterministic email pattern.

5. **Database-enforced isolation and read-time legacy denial.** Database
   helpers require user/organisation demo-scope agreement in every
   organisation scoped read authorization helper, policy and Storage helper.
   Triggers and policies reject demo users creating real organisations,
   accepting real invitations, real users accepting demo invitations or
   memberships, any demo/real membership mixing, demo account deletion,
   demo-organisation invitation creation/regeneration, and demo uploads.
   Invitation acceptance revalidates the current invitation, user and
   organisation scope at acceptance time. Existing legacy mixed-membership
   rows are never auto-repaired or deleted; read-time checks deny
   cross-scope access and purge preflight surfaces them.

6. **Purge preflight precedes every destructive action.** The lifecycle locks
   the assignment, transitions it to `purging` (immediately denying access),
   snapshots only the exact registered organisation, its attachment paths and
   the registered personas' avatar paths, then runs a complete ownership and
   mixed-membership preflight. Only after successful preflight may Auth, domain
   or Storage deletion begin. Preflight failures return a structured
   non-success result, persist `purge_preflight_result` with timestamps, emit a
   structured server log naming the assignment, failed checks and unexpected
   owner references without secrets/raw user data, leave Auth users, domain
   rows and Storage objects untouched, and leave the assignment in denied
   `purging` state so the authenticated cron retries the complete preflight.
   There is no operator override, force flag or toggle that skips or broadens
   preflight/deletion scope.

7. **Strict deletion scope and retry semantics.** Every destructive statement
   targets either the assignment's exact registered organisation or
   identity-owned data of its registered personas. Cross-organisation
   persona-based deletion predicates are removed from organisation-owned
   tables. Domain purge requires a passed preflight and re-validates ownership
   atomically before deleting. Retries tolerate missing resources from a
   partial purge but still verify remaining resources against registered
   ownership; deletion scope never broadens. Auth deletion occurs only after
   preflight, only for verified persona markers (missing tolerated; any
   unverified identity blocks deletion before anything is removed). The
   assignment registry row and identity mappings survive purge in a
   `purged`/revoked state. Previously issued software tokens for purging or
   purged assignments are denied by database and Storage helpers.

8. **Storage cleanup and bounded grace reconciliation.** Purge deletes only
   persisted snapshot paths and tolerates already-missing objects; it never
   lists or deletes shared buckets and never selects objects by persona
   identity alone. Completion marks `purged` and starts a bounded 15-minute
   grace window. The authenticated cron re-runs preflight and re-deletes the
   recorded snapshot paths on subsequent due runs, removing late in-flight
   uploads that landed after the first pass, then marks reconciliation
   complete at/after the grace window. This handles UUID attachment paths with
   no organisation prefix without bucket-wide listing.

9. **Separate real and demo sessions and routes.** Real and demo sessions use
   distinct named Supabase cookies (`tcktr-real-auth-token`,
   `tcktr-demo-auth-token`, including chunk and PKCE suffixes), separate
   cached server client factories and stable independent browser clients with
   `isSingleton: false`. Proxy refresh operates per namespace and never
   cross-writes; `/api/cron/*` uses its existing service authentication and
   no browser session. Real routes (`/o/*`, `/api/*`, `/login`,
   `/auth/callback`, `/organisations`, `/account*`, `/invite/*`) read only
   the real session and reject demo identities; demo routes (`/demo`,
   `/demo/o/*`, `/demo/api/*`) read only the demo session and require an
   active assignment whose registered organisation matches. Legacy default
   `sb-<project-ref>-auth-token` cookies are handled by positive database
   classification only: a real legacy session may migrate to the named real
   cookie without overwriting a named real session; a positively identified
   legacy demo cookie is cleared alone (base, chunks and verifier) and never
   grants real access; broad `sb-*` clearing is removed. Demo exit clears only
   the demo auth cookies, assignment cookie and tour cookie. Root `/` sends an
   authenticated real user to `/organisations`, shows the lobby to visitors
   when `DEMO_ENABLED=1`, and sends visitors to `/login` when disabled;
   disabled demo routes return a safe not-found response. API operations
   required by both experiences use separate route wrappers around shared
   domain logic with fixed server-authored context; no request parameter
   selects authentication mode.

10. **Uploads permanently denied for demo.** Demo uploads are permanently
    denied at the server-action boundaries, avatar upload paths, database
    `private.can_upload_attachment` and triggers/policies, Storage INSERT
    policy and trusted service-role helpers. The upload toggle and its helper
    are removed. Real uploads and downloads continue to work
    with `DEMO_ENABLED=1`; demo reads and downloads are not blocked.

11. **Shared project residual Auth risks.** Keeping the existing Supabase
    project ([ADR-0034](0034-demo-on-existing-project.md)) retains shared
    GoTrue/IP rate limits, provisioning and password-reset traffic, session
    refresh behaviour and token-lifetime risks. Password reset is not session
    revocation. Old persona tokens remain confined to their own active demo
    organisation while the assignment is active; purging/purged assignments
    cannot access domain data even with a previously issued JWT. Reliable
    switch/exit revocation is used where supported and verifiable; residual
    token lifetime is documented in [DEPLOYMENT](../DEPLOYMENT.md) and
    [SPEC §5](../SPEC.md#5-identity-sessions-and-authentication).

12. **Owner persona rename.** The seeded owner display name is **Paul Novak**
    (persona key `owner`, initials `PN`), applied through a forward seed
    migration and source/copy update. Existing rows created before the rename
    are not rewritten; no destructive data migration and no production rewrite
    is added.

## Options considered

- **Email-pattern runtime authorization or deletion.** Rejected: an email
  string is not proof of ownership and can match a pre-existing real user.
  Email convention remains only a candidate-discovery aid for the separate
  approval-gated production audit.
- **`user_metadata` or `request.jwt.claims.app_metadata` as the sole marker
  source.** Rejected: user metadata is user-writable, and application paths
  construct `VerifiedClaims` manually without metadata. The database reads the
  authoritative `auth.users.raw_app_meta_data` inside definer helpers.
- **Application-only isolation checks, or retaining the `/o` shared layout and
  default cookie with filtering.** Rejected: direct database and Storage paths
  bypass app checks, and a shared cookie or shared route namespace cannot
  guarantee real/demo session selection.
- **Keeping a demo upload toggle or a global upload-off switch.** Rejected:
  the toggle was a bypass when enabled and blocked real organisations when
  disabled. Demo identities are denied permanently and real uploads stay
  available.
- **Purge that snapshots any persona membership or uses broad persona
  predicates.** Rejected: that is the cross-tenant deletion vulnerability.
- **Auth-before-domain purge order and purge without preflight.** Rejected: a
  failed preflight must leave Auth, domain and Storage untouched, and Auth
  deletion cannot be undone by rolling back a database transaction.
- **Auto-repairing or deleting legacy mixed memberships.** Rejected: repair
  would hide ownership violations; read-time denial plus preflight
  visibility lets remediation happen deliberately.
- **Broad `sb-*` cookie clearing or bucket-wide Storage listing.** Rejected:
  it can destroy real sessions or unrelated objects and widens blast radius.
- **Operator force flag or skip-preflight override.** Rejected: remediation
  must remove the unsafe ownership relationship first.

## Consequences

- The change is one coordinated release boundary across database migrations,
  Auth creation/compensation, provisioning, purge, session/routing and upload
  enforcement. Deploying only one side is unsafe and prohibited.
- ADR-0030's sandbox base and the shared-project decision of ADR-0034 remain;
  the conflicting session, upload, purge, identity-discovery and
  demo-branch decisions listed in the metadata are superseded by this record.
- New database objects are registered in [SPEC §6.5](../SPEC.md#65-privileged-operations-register),
  the private schema inventory in [SPEC §8.10](../SPEC.md#810-private-schema-inventory)
  and pinned by the drift gate; internal-only helpers that take a user-id
  argument remain ungranted to API/app roles.
- The production read-only audit and cutover are separate owner-approval-gated
  operations. Unmarked/unregistered legacy identities remain an explicit
  blocker until classified; this work did not query, alter or deploy
  production.
- Rollback must never restore broad `sb-*` clearing, a global upload block,
  email-pattern-only Auth deletion, persona-membership purge discovery,
  cross-organisation persona deletion predicates, demo/real membership mixing
  or authorization based only on user metadata or slugs. Rollback never
  deletes real data. Prefer disabling demo starts (`DEMO_ENABLED=0`) and
  retaining the new database guards; if application rollback is required,
  ensure the old app cannot execute unsafe purge or provisioning paths and
  keep demo starts paused until compatibility is restored.
- Local verification results and the final implementation report are recorded
  separately in [PROGRESS](../PROGRESS.md) and the Showcase security report when
  complete; production cutover is not implied by this record.

## References

[SPEC §3](../SPEC.md#3-technology-baseline),
[SPEC §5](../SPEC.md#5-identity-sessions-and-authentication),
[SPEC §6.5](../SPEC.md#65-privileged-operations-register),
[SPEC §8.10](../SPEC.md#810-private-schema-inventory),
[SPEC §17](../SPEC.md#17-environment-and-deployment),
[SPEC §17.1](../SPEC.md#171-showcase-tour-guide-and-cookie-contract),
[SPEC §18](../SPEC.md#18-migration-and-schema-workflow),
[SPEC §19](../SPEC.md#19-architecture-decision-records-required),
[DEPLOYMENT](../DEPLOYMENT.md), [FLOWS](../FLOWS.md),
[UI-REFERENCE](../UI-REFERENCE.md), [ARCHITECTURE](../ARCHITECTURE.md),
[PROGRESS](../PROGRESS.md),
[ADR-0030](0030-showcase-sandbox-lifecycle.md),
[ADR-0034](0034-demo-on-existing-project.md),
[ADR-0007](0007-privileged-operations-and-audit.md)
