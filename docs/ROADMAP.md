# Tcktr — Roadmap

## 1. Purpose and ownership

This document owns delivery: milestones, capability slices, their order, dependencies and exit criteria. It answers what is built next and how we know a slice is finished.

It defers everything else. [PRD.md](PRD.md) owns requirements, priorities and success criteria; [SPEC.md](SPEC.md) owns the technical contract; [PROGRESS.md](PROGRESS.md) owns current state; [AGENTS.md](../AGENTS.md) owns engineering conventions; [SEAMS.md](SEAMS.md) owns the canonical seam definitions used here; [docs/adr/](adr/README.md) owns decision rationale.

Release sequencing, milestone scope and exit criteria moved here from PRD §15. The PRD now points here and does not duplicate them.

## 2. Delivery model

Work is delivered in **vertical capability slices**. Each slice cuts through the route, the feature operation, `lib` infrastructure, schema and RLS, and tests, and leaves something demoable at its end. A slice that touches only one layer is either an enabler, declared as such, or a symptom that the slice boundary is wrong.

A slice is not a batch of tests. It decomposes into many TDD cycles: one failing test at the slice's declared seam, one minimal implementation, repeat. Writing all tests for a slice before implementing any of it is the horizontal anti-pattern this model exists to prevent; it produces a red suite nobody can interpret and defers every integration failure to the end, where it is most expensive.

**Slice size.** One to three days of work, demoable in a single sitting. If it cannot be demoed, it is too large to be a slice. Sizing is recorded as S, M or L only. The roadmap carries no dates and no estimates beyond that bound.

**Definition of done.** A slice is done when its declared seams are exercised by tests, its exit tests went red and then green in that order, the [SPEC §18](SPEC.md#18-migration-and-schema-workflow) drift gate passes, and the slice is demoable from a clean checkout. Refactoring belongs to review, not to the build cycle; a slice that needs restructuring to pass review is reviewed, not silently re-scoped.

## 3. Milestones

A release is not complete because the UI works. The release blockers in [SPEC §20](SPEC.md#20-technical-spikes-and-release-gates) apply at every boundary below.

### Foundation

Authentication, profiles, organisation creation, the membership model, the database schema and tested tenant isolation, including the tested closure of every unintended access path to the data ([SPEC §6](SPEC.md#6-database-access-and-rls-integration)).

Two facts shape the schedule. **Spike A0 precedes all schema work**: if hosted transaction pooling cannot preserve transaction-local role and claims, [SPEC §6.6](SPEC.md#66-fallback-strategy--baseline) changes the authorisation layer, and building the schema first would mean building it twice. Sign-in is Google-only with no Auth email ([ADR-0014](adr/0014-google-only-sign-in.md)), so nothing external gates the sequence.

**Exit criteria**

- PRD §12 criteria 2 and 6 hold under test.
- SPEC §20 Spikes A0 and A1 pass. A2 passes before criterion 10 is claimed; until then that criterion is reported as unverified, not passed.
- The §18 drift gate runs in CI and fails against a deliberately mutated schema.

### Core helpdesk

Ticket creation with per-organisation sequential `#number`, minimal invite-only customer and staff onboarding (`ORG-05`/`ORG-06`/`ORG-10`/`AUTH-07`), assignment, status and priority changes including staff reopen of closed tickets, and customer/agent conversation. The ticket-event write path (`AUD-06`) is built with the first state-changing mutation.

**Sign-in is Google-only ([ADR-0014](adr/0014-google-only-sign-in.md)), so this milestone has no email gate.** `AUTH-07` binds acceptance to the verified Google address; there is no verification or password-reset mail to exercise, and invitations stay copyable links.

**Exit criteria**

- PRD §12 criteria 1, 3, 4, 5, 7 and 11 hold under test.
- Spike B1 and B2 pass, including Google sign-in end to end and an invitation accepted by a verified address.
- No SPEC §20 release blocker is open on a shipped flow.

### Complete v1

Invitation revocation and cancel (resend ships in S-02), attachments with file-signature validation and atomic 500 MB organisation quota, in-app notifications with Realtime delivery, audit history views, account deletion with anonymisation, the dashboard, the accessibility gate, and end-to-end coverage.

**Exit criteria**

- PRD §12 criteria 8, 9 and 11 hold; criterion 5 holds through attachments, history and notifications, not only the message table.
- Spike C passes, including the decision between the TQ-19 branches.
- The accessibility requirement in PRD §11 holds for the five core flows.
- No SPEC §20 release blocker is open.

### Portfolio release

Deployment from documented instructions on Vercel Hobby + Supabase ([ADR-0033](adr/0033-vercel-hobby-hosting.md), superseding ADR-0031/ADR-0032), the Showcase demo on the existing Vercel project and shared Supabase database ([ADR-0034](adr/0034-demo-on-existing-project.md)) with seeded demo data, the architecture diagram, the ERD, the complete ADR set, screenshots and a README that lets a reviewer run the product.

**Exit criteria**

- PRD §12 criterion 12 holds.
- The [SPEC §22](SPEC.md#22-definition-of-technical-completion) definition of technical completion holds.
- Hosting (Vercel Hobby), hosted Vercel database-path/Data API closure, hosted Storage/Realtime/avatar and demo isolation/purge/kill-switch gates are recorded as passed, not asserted.
- Every SPEC §19 ADR exists, and every gate above has a recorded result rather than an assertion.

## 4. Slice catalogue

`Depends on` means the slice's exit tests cannot pass earlier. Seam names are defined in [SEAMS.md](SEAMS.md); the catalogue names which apply. Screen coverage per slice is mapped in [FLOWS.md](FLOWS.md); this catalogue does not restate screens.

| ID   | Slice                            | Outcome                                                                                                                                                                                                               | Depends on                                  | Seams                                                                | Size |
| ---- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------- | ---- |
| S-00 | Walking skeleton                 | A user signs in, creates an organisation, becomes its sole owner, and sees an empty ticket list from a real RLS-bound query.                                                                                          | —                                           | feature operation, RLS policy, journey                               | L    |
| S-01 | Tenancy hardening                | Two organisations, switching, no cross-tenant cache bleed, a fail-closed assertion, and the drift gate running in CI.                                                                                                 | S-00                                        | RLS policy, HTTP surface, journey                                    | M    |
| S-02 | Invite and accept                | An admin invites by email; the invitee accepts with the verified address and becomes a customer, landing on the P-09 customer list; staff invitations land on P-08, and customer P-23 ships with the customer chrome. | S-01, Spike B1 before code; B2 before final | domain, feature operation, HTTP surface, journey                     | L    |
| S-03 | Create ticket                    | A customer creates a ticket; the per-organisation number is assigned atomically; the initial public message is written in the same transaction.                                                                       | S-02                                        | domain, schema, feature operation, RLS policy                        | M    |
| S-04 | Staff inbox                      | Staff see all organisation tickets with status, priority and assignee filters, search by number or subject, and deterministic pagination.                                                                             | S-03                                        | feature operation, RLS policy, HTTP surface                          | M    |
| S-05 | Conversation                     | Public replies work in both directions; internal notes are invisible to customers through every derived record.                                                                                                       | S-03                                        | feature operation, RLS policy, journey                               | M    |
| S-06 | Assignment                       | Admins assign any active staff member; agents self-assign only.                                                                                                                                                       | S-04                                        | domain, feature operation, journey                                   | S    |
| S-07 | Status transitions               | The approved transition matrix including reopen, with optimistic concurrency and an audit event per change.                                                                                                           | S-05                                        | domain, schema, feature operation                                    | M    |
| S-08 | Attachments                      | Up to five files and 25 MB per message; download authorised by ticket and message visibility; quota reserved at intent and reconciled.                                                                                | S-05                                        | domain, schema, feature operation, RLS policy, HTTP surface, journey | L    |
| S-09 | Notifications and Realtime       | The approved event-to-recipient matrix, persisted transactionally, delivered as an identifier-only live signal with the documented revocation lag.                                                                    | S-07                                        | domain, feature operation, RLS policy, journey                       | L    |
| S-10 | Audit views                      | Staff see full ticket history; customers see only allowlisted status events; owners and admins see the organisation log.                                                                                              | S-07                                        | feature operation, RLS policy, journey                               | M    |
| S-11 | Account deletion                 | A non-owner deletes their account; profile anonymised, memberships marked, open tickets unassigned, history retained; an active owner is blocked.                                                                     | S-01                                        | domain, schema, feature operation                                    | S    |
| S-12 | Dashboard and accessibility gate | Tenant-scoped workload counts, plus five core flows passing automated accessibility checks with zero critical or serious violations and a manual pass.                                                                | S-02, S-04, S-05                            | feature operation, RLS policy, journey                               | M    |
| S-13 | Portfolio release                | Deployed from documented instructions on Vercel Hobby + Supabase, the Showcase demo on the existing project/database with seeded data, README/ERD/screenshots, complete ADRs and recorded hosted gates, demoable.     | S-06, S-08, S-09, S-10, S-11, S-12          | journey                                                              | M    |

### S-00 — Walking skeleton

- **Feature operation:** organisation creation writes the organisation and the owner membership in one transaction; a forced failure after the organisation insert leaves neither row.
- **RLS policy:** as `tcktr_app` with the owner's claim, `tickets` returns zero rows for the new organisation and zero rows for a second organisation inserted directly by the migration role.
- **Journey:** a new user signs up, creates an organisation, becomes its sole owner and sees the empty ticket list; a user with no membership receives not-found rather than an empty page.

Enablers: initial schema, roles, grants, RLS and the drift gate built with the first migration; the `lib/db` request-scoped transaction wrapper and its fail-closed test; an application shell scaffold and design system (Next.js App Router, Tailwind v4 tokens, shadcn/ui primitives, `/design-system`); the DESIGN.md contract (tokens, primitives, state vocabulary). A design system is not demoable, so it rides here as an enabler rather than becoming a fake slice.

### S-01 — Tenancy hardening

- **RLS policy:** a query issued as organisation A for organisation B's ticket returns zero rows; a query issued outside `lib/db` fails with `permission denied`.
- **HTTP surface:** switching organisation changes the data returned by the same path, and never serves the previous organisation's cached page.
- **Journey:** a member of two organisations switches between them and sees each list once, with no stale rows from the other.
- **Feature operation:** an owner renames the organisation and changes its slug; the new slug resolves and the previous slug still resolves to the same organisation (`ORG-11`, P-15).

Enablers: a second-organisation fixture; CI wiring for the drift gate; the cache and revalidation policy for tenant-scoped pages.

### S-02 — Invite and accept

- **Domain:** an invitation older than seven days is rejected at acceptance; a token is single-use; expired, revoked and accepted states are distinct; the membership transition matrix (active same role, active different role, removed, suspended, deleted_user) is explicit.
- **Feature operation:** accepting twice with one token fails the second time; regenerating an invitation invalidates the previous link; acceptance with a verified address other than the invited address is rejected, including an unconfirmed local identity; creation, regeneration and acceptance each write exactly one audit event in the same transaction as the change.
- **HTTP surface:** create, resend and accept actions return their typed states, preserve values on failure, never expose a second copy of a one-time link, and redirect only on success.
- **Journey:** an admin creates an invitation, copies the link, and the invitee signs in with the matching verified address, accepts, appears as an active customer member and lands on P-09 with the one-time confirmation; a staff invitation lands on P-08. Wrong account, expired and revoked links each have their designed surface and cannot accept.

Enablers: Spike B1 (SSR session lifecycle, hosted Google sign-in, claims shape, cache headers) before code and B2 (`AUTH-07` against `/invite/[token]`, including the local unconfirmed case) before final; audit events for invitation creation, regeneration and acceptance, written at the point of change rather than backfilled by S-10; the customer P-09 landing and customer P-23 chrome. S-03 still owns P-09's create and open actions and P-11/P-12; S-04 still owns P-09's live search, filters and pager.

### S-03 — Create ticket

- **Domain:** two concurrent creations in one organisation receive distinct consecutive numbers, with no duplicate and no gap.
- **Schema:** the per-organisation number uniqueness constraint rejects a duplicate insert.
- **Feature operation:** the initial public message commits in the same transaction as the ticket; a forced failure after the ticket insert leaves neither row.
- **Feature operation:** replaying one idempotency key returns the original ticket and creates no second row.

Enablers: atomic number allocation and its locking behaviour; the idempotency-key column and lookup; a shared `lib/rate-limit` covering ticket and invitation creation (PRD §11/OD-12), with invitation creation deferred from S-02.

### S-04 — Staff inbox

- **RLS policy:** staff see every ticket in their organisation; a customer sees only tickets they created.
- **Feature operation:** status, priority and assignee filters each return exactly the matching set; search matches number and subject.
- **HTTP surface:** pagination over a fixture larger than one page returns every row once, in a stable order across repeated requests.

Enablers: query composition with count and ordering inside `lib/db`; indexes for the filtered list.

### S-05 — Conversation

- **RLS policy:** a customer query for an internal note returns zero rows; a staff query returns it.
- **Feature operation:** public replies appear in stable chronological order in both directions; a customer reply to a closed ticket is rejected.
- **Journey:** customer and agent exchange public replies, and the agent's internal note is absent from the customer's thread.

Enablers: the message visibility model shared with later derived records (ADR-0006); the closed-ticket guard on the reply operation.

### S-06 — Assignment

- **Domain:** a suspended or removed member is not an eligible assignee.
- **Feature operation:** an admin assigns any active staff member; an agent assigning another user is rejected.
- **Feature operation:** an agent self-assigns and unassigns; both succeed.
- **Journey:** an admin assigns from the inbox, and the assignee finds the ticket in their filtered list.

Enablers: one assignee-eligibility predicate shared by the operation and the capability matrix tests.

### S-07 — Status transitions

- **Domain:** every approved transition succeeds and every unapproved pair is rejected, including customer reopen of `resolved` and staff reopen of `closed`.
- **Feature operation:** an update carrying a stale `version` returns a conflict and writes nothing.
- **Schema:** each successful change writes exactly one audit event with actor, previous status, new status and timestamp.

Enablers: the transition table as the single source of truth; CAS on `tickets.version`; audit written in the mutation transaction (ADR-0007). The same ticket mutation surface carries the staff-only priority change (`TKT-06`); it is tested with these transitions rather than left to no slice.

### S-08 — Attachments

- **Domain:** a sixth file, a file over 10 MB, a message over 25 MB combined, or a disallowed type is rejected before any pending reservation or upload target is created.
- **HTTP surface:** an authenticated direct `PUT` without a live pending reservation is rejected by `P-18` (including after expiry/reclaim).
- **RLS policy:** an internal-note attachment downloads for staff and is denied to the ticket's customer; a public-message attachment follows ticket visibility.
- **Schema:** the quota invariant holds across pending, available and expired states, including a simulated storage-delete failure.
- **Journey:** a customer uploads two files to the initial message and downloads both; a staff internal note carries a file the customer cannot reach.

Enablers: Spike C storage results, including the TQ-19 branch; `lib/storage` signed download URLs and magic-byte inspection helpers; the attachment lifecycle and quota-direction ADRs.

### S-09 — Notifications and Realtime

- **Domain:** each row of the approved event-to-recipient matrix produces exactly its recipients; internal notes notify no customer.
- **Feature operation:** notifications persist in the same transaction as the triggering change, so a forced failure rolls both back.
- **RLS policy:** a live signal carries identifiers only, and the client re-query under RLS returns nothing for a revoked member.
- **Journey:** two users observe assignment and reply notifications; a removed member reloads and sees no data.

Enablers: Spike C Realtime publication and private channels; fan-out inside the mutation transaction; the revocation lag documented rather than hidden (ADR-0009).

### S-10 — Audit views

- **RLS policy:** a customer reads only public messages and allowlisted status events on their own tickets.
- **Feature operation:** an agent sees full ticket history but not the organisation membership and invitation log; owners and admins see both.
- **Journey:** an owner opens the organisation log, and a customer opens the ticket history without seeing internal notes or assignment events.

Enablers: read models over events already written by S-02 and S-07; the customer-visible event allowlist as one constant.

### S-11 — Account deletion

- **Domain:** an active owner is blocked from deletion, with the reason surfaced.
- **Feature operation:** a non-owner deletes their account; the profile is anonymised, memberships become `deleted_user`, open assigned tickets are unassigned, and history is retained.
- **RLS policy:** the deleted user's next request reads no organisation data.

Enablers: account deletion registered in the SPEC §6.5 privileged operations register; FK delete behaviour per TQ-18. The unassignment assertion seeds an assigned ticket directly, so S-11 does not wait for the assignment slice.

### S-12 — Dashboard and accessibility gate

- **Feature operation:** workload counts match seeded fixtures per organisation and never include another organisation's rows.
- **Journey:** the five core flows pass automated accessibility checks with zero critical or serious violations, and one keyboard-only pass is recorded.

Enablers: the DESIGN.md expansion; an accessibility check in the end-to-end suite; the five PRD §11 flows (sign-in, ticket list and filters, create ticket, ticket thread and reply, member and invite management) named in the test plan before the slice starts.

### S-13 — Portfolio release

The Showcase (lobby, guided tour, demo on the existing production project/database per [ADR-0034](adr/0034-demo-on-existing-project.md)) is promoted into S-13 as the seeded demo deliverable; execution order and exit tests are owned by [plans/s13-vercel-hobby.md](plans/s13-vercel-hobby.md) and the hosting decision by [ADR-0033](adr/0033-vercel-hobby-hosting.md) (superseding [ADR-0031](adr/0031-cloudflare-workers-vinext-hosting.md) and [ADR-0032](adr/0032-github-actions-deployment-orchestrator.md); historical Cloudflare plan: [s13-cloudflare-vinext.md](plans/s13-cloudflare-vinext.md)).

- **Journey:** deployment from the README on a clean environment completes with no undocumented step, on Vercel Hobby + Supabase at `https://tcktr.vercel.app` (production from `main`, previews from branches, region `fra1`).
- **Journey:** the Showcase demo on the existing production project/database and seeded data support the scripted demo from sign-in through invite, ticket, reply, assignment, resolution and notification.
- **Hosted gates:** hosted Vercel verification (preview first, then production), database-path/Data API closure via Supavisor transaction pooler port 6543 with `DATABASE_SSL_CA`, tenant isolation/fixture cleanup, owner Google OAuth at production, hosted Storage/Realtime/avatar/write-action proofs and demo isolation/purge/kill-switch proofs are recorded with results.
- The ADR set is complete and every milestone gate has a recorded result, not an assertion.

Enablers: Vercel Hobby (low-traffic personal/non-commercial portfolio showcase; no paid plan/Workers Paid/DO spike), Vercel project and Git integration, shared Supabase project access (`mxkjvdiukaibfgsustwy`), `DATABASE_URL` Supavisor transaction pooler port 6543 with `DATABASE_SSL_CA` retained, one `CRON_SECRET`, daily attachment cleanup cron, deployed Cloudflare `tcktr-demo-cron` Worker every 10 minutes for `/api/cron/demo` with lazy sweep fallback (ADR-0034; schedule verified, scheduled invocation verified (observability live tail: 2026-12-28T21:30:02Z, scheduledTime 1798493401, event cron-demo status 200, outcome ok, wallTimeMs 653, cpuTimeMs 0, stateless)), Cloudflare legacy resource retirement after Vercel verification; seed script/Showcase; README, ERD, architecture diagram, screenshots, 60-second hidden-note video and clean-clone quickstart.

## 5. Sequencing and critical path

The critical path is **A0 → S-00 → S-01 → S-02 → S-03 → S-05 → S-07 → S-09 → S-13**. Nothing on it can slip without moving the portfolio release.

```mermaid
flowchart TD
  A0["Spike A0: hosted pooler"] --> S00["S-00 Walking skeleton"]
  S00 --> S01["S-01 Tenancy hardening"]
  S01 --> S02["S-02 Invite and accept"]
  S02 --> S03["S-03 Create ticket"]
  S03 --> S04["S-04 Staff inbox"]
  S03 --> S05["S-05 Conversation"]
  S04 --> S06["S-06 Assignment"]
  S05 --> S07["S-07 Status transitions"]
  S05 --> S08["S-08 Attachments"]
  S07 --> S09["S-09 Notifications and Realtime"]
  S07 --> S10["S-10 Audit views"]
  S01 --> S11["S-11 Account deletion"]
  S04 --> S12["S-12 Dashboard and accessibility gate"]
  S05 --> S12
  S06 --> S13["S-13 Portfolio release"]
  S08 --> S13
  S09 --> S13
  S10 --> S13
  S11 --> S13
  S12 --> S13
```

**Parallel work.** S-04 can run alongside S-05 once S-03 lands. S-06 follows S-04 independently; S-12 follows S-02, S-04 and S-05. S-08 follows S-05 and does not wait for status transitions. S-10 and S-11 can run once their stated dependencies clear, and S-11 is deliberately early because account deletion constrains the membership and assignment model that later slices consume.

**External lead time.** S-02 needs Spike B's two halves: B1 (SSR session lifecycle, hosted Google sign-in, claims shape, cache headers) before code, and B2 (`AUTH-07` against `/invite/[token]`) before final review. Spike A0 and A2 need hosted project access, which is a prerequisite rather than a task. S-13 now has its deployment target (Vercel Hobby + Supabase, ADR-0033), demo-on-existing-project decision (ADR-0034) and deployed `tcktr-demo-cron` scheduler; Vercel/Supabase access remains a prerequisite for the remaining unclaimed proofs rather than discovered at the end.

## 6. Gate status

| Milestone     | Gates it depends on                                                                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation    | SPEC §20 Spike A0 before schema, A1 during S-00, A2 before criterion 10 is claimed; SPEC §18 drift gate in CI.                                                                                                  |
| Core helpdesk | SPEC §20 Spike B1/B2; no open release blocker for shipped flows.                                                                                                                                                |
| Complete v1   | SPEC §20 Spike C, including the TQ-19 branch; no open release blocker; PRD §11 accessibility requirement.                                                                                                       |
| Portfolio     | SPEC §22 definition of technical completion; PRD §12 criterion 12; hosted Vercel normal + demo (ADR-0034) and DB-path gates recorded as passed, not asserted; all gates above recorded as passed, not asserted. |

## 7. Deferred and out of scope

- **P2, deferred:** email notifications for selected events (`NOT-05`); response-time and workload trend reporting (`DASH-04`); the metrics deferred in PRD §13.
- **v2 candidates, not in v1:** a background job queue (BullMQ) to replace inline work and platform cron triggers. Revisit only after every v1 slice is complete; until then it may not enter a slice description.
- **Internationalisation (i18n), approved track (ADR-0025):** English + Arabic (RTL) UI/server-message internationalisation is approved by [ADR-0025](adr/0025-internationalisation-and-arabic-support.md) (D0). Delivery follows [docs/plans/i18n-next-intl.md](plans/i18n-next-intl.md); Arabic must not be enabled in production before M4. This approval does not add i18n to v1 slice exit criteria except as tracked by that plan.
- **Non-goals:** [PRD §4](PRD.md#4-non-goals-for-v1) remains the exhaustive list. Nothing deferred there may re-enter through a slice description.
- **Design:** DESIGN.md is the normative visual contract from S-00; S-12 expands the screen-level accessibility and journey coverage, not the token contract. It is an enabler, never a slice, because design work has no standalone demo.
- **Unresolved technical questions** do not become roadmap items. They are settled by the spike named in SPEC §21, and the affected slice absorbs the outcome.

## 8. Change policy

- **Milestones** change at milestone boundaries, not mid-slice. A boundary is the only point where scope can be added or removed without invalidating an in-flight exit test.
- **Slice order** may change at any time, provided the dependency table and the critical path are updated in the same commit and the reason is recorded in the change itself.
- **Slice scope** changes require the outcome and the exit tests to change together. If only the implementation changes, the slice has silently changed meaning and the exit tests are no longer testing what they claim.
- **Slice IDs are stable.** New work takes the next free ID after S-13; existing IDs are never renumbered or reused, so history and review comments remain traceable.
