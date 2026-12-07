# Tcktr — Product Requirements Document (PRD)

## Tcktr: Multi-Tenant Helpdesk SaaS

| Field             | Value                                                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Product           | **Tcktr**                                                                                                                                      |
| Status            | **Product baseline approved (v1.2)** — all 13 product decisions (`OD-01`..`OD-13`) resolved; technical spikes (`SPEC.md §20`) ready to execute |
| Version           | 1.2 (supersedes 1.1 and 1.0)                                                                                                                   |
| Product type      | Multi-tenant B2B SaaS                                                                                                                          |
| Primary platform  | Responsive web application                                                                                                                     |
| Related documents | `SPEC.md` (Tcktr Technical Specification v1.3), `REVIEW_REPORT.md`                                                                             |
| Intended audience | Product, design, engineering and QA                                                                                                            |

### Document conventions

This revision resolves all open product decisions (`OD-01`..`OD-13`) from the independent review (`REVIEW_REPORT.md`).

| Tag                   | Meaning                                                          |
| --------------------- | ---------------------------------------------------------------- |
| _(no tag)_            | Carried over from v1.0/v1.1 baseline without substantive change. |
| **[Changed — F-xx]**  | Modified in v1.1 from review findings.                           |
| **[New — F-xx]**      | Added in v1.1 from review findings.                              |
| **[Decided — OD-xx]** | Resolved by product owner in v1.2 (see §14).                     |

Priority definitions:

- **P0:** Required for the first usable release.
- **P1:** Required for a complete v1 portfolio release.
- **P2:** Deferred enhancement.

---

## 1. Executive summary

Tcktr is a multi-tenant customer-support platform that allows organizations to receive, assign, discuss, track and resolve customer support requests.

Each organization operates in an isolated workspace. Organization owners and administrators manage the workspace and its team; support agents handle tickets; customers use authenticated accounts to create and track their own requests.

Tcktr is intended to be a credible, production-minded portfolio project. It should demonstrate sound product thinking, secure multi-tenancy, relational data modelling, authorization, reliable workflows, testing and operational readiness. The first release is deliberately bounded rather than an attempt to reproduce a mature helpdesk product.

## 2. Problem statement

Small teams need a shared place to manage customer questions and issues. Ad-hoc email threads and spreadsheets make it difficult to establish ownership, track status, preserve conversation history and understand workload.

Tcktr provides a structured ticket lifecycle and a shared workspace while keeping each organization's data private from other organizations.

## 3. Goals

1. Allow an organization to establish a workspace and manage its members.
2. Allow customers to submit support requests and follow their progress.
3. Allow agents to triage, own, discuss and resolve tickets.
4. Enforce organization and ticket access rules consistently, on every access path the platform exposes.
5. Preserve an auditable history of important ticket and membership actions.
6. Provide useful operational visibility without requiring external analytics services.
7. Deliver a polished, responsive and accessible experience suitable for a portfolio demonstration.

## 4. Non-goals for v1

The following are explicitly excluded from the initial release:

- Subscription billing, payment processing and plan enforcement.
- AI classification, response generation or chatbots.
- WhatsApp, SMS, voice or social-media integrations.
- Complex automation/rules engines and SLA contract management (this includes automatic closing of resolved tickets).
- Multiple inbound support channels or shared email inbox ingestion.
- Native mobile applications.
- Public anonymous ticket creation.
- Customer-facing knowledge base/community forum.
- Custom roles and a fully configurable permissions editor.
- Enterprise SSO, SCIM provisioning and advanced compliance certifications.
- User-facing deletion of organizations, tickets, messages, or individual attachments **[Decided — OD-10]** (account deletion with anonymized history is supported; see `AUTH-08`).

These may be considered later, but must not be allowed to expand v1 implicitly.

## 5. Personas and roles

A person has one authenticated account and may participate in multiple organizations. Their role is scoped to a particular organization, not globally assigned to the person. A person holds **exactly one role per organization** **[Changed — F-05]** (for example, someone cannot be both customer and agent of the same organization).

### 5.1 Organization owner

Responsible for the organization workspace.

Needs:

- Create and configure the organization.
- Invite and manage members (staff and customers).
- Assign supported organization roles (`admin`, `agent`, `customer`).
- Access all organization tickets, ticket history, and organization audit logs.
- Single-owner model in v1: an organization has exactly one owner, and ownership transfer or owner leaving is not supported in v1 **[Decided — OD-04]**.

### 5.2 Organization admin

Helps operate the workspace.

Needs:

- Manage members and invitations, subject to ownership safeguards (cannot modify or remove the owner).
- View and manage organization tickets.
- Access organization-level settings included in v1.
- Review the organization audit history (membership and invitation changes) and ticket history.

### 5.3 Support agent

Handles customer requests.

Needs:

- View **all** organization tickets **[Decided — OD-06]**.
- Assign tickets to **themselves** (self-assign/unassign only; cannot assign tickets to other staff members) **[Decided — OD-06]**.
- Update status and priority **[Changed — F-06]**, including reopening closed tickets **[Decided — OD-03]**.
- Reply publicly to customers and add internal notes **[Decided — OD-02]**.
- Review the full history of a ticket (public messages, internal notes, and ticket audit events).
- Cannot view the organization-wide audit log (membership/invitation changes) **[Decided — OD-06]**.

### 5.4 Customer

Requests support from an organization.

Needs:

- Have an authenticated account.
- Be invited to an organization (`role = customer`) to become authorized to submit tickets **[Decided — OD-01]**.
- Create tickets for organizations where they hold an active `customer` membership.
- View their own tickets, public conversation history, and status change events, with staff members identified by their display names **[Decided — OD-07]**.
- Reply publicly to their own open, in-progress, waiting, or resolved tickets (cannot reply to `closed` tickets).

A customer must not gain access to internal notes, non-status ticket audit events, organization audit logs, another customer's tickets, or other members of the organization beyond the display names of staff who participate in their tickets **[Decided — OD-07]**.

## 6. Product concepts and terminology

- **Organization:** A tenant/workspace that owns support data.
- **Membership:** The relationship between an authenticated user and an organization, including their organization-scoped role (`owner`, `admin`, `agent`, `customer`) and membership status.
- **Membership status:** `active`, `suspended`, `removed`, or `deleted_user` **[Changed — F-05; Decided — OD-05, OD-10]**. Suspended, removed, and deleted members have no access to the organization's protected data. Removal is a status change, not erasure of history: tickets assigned to a removed/suspended member are automatically unassigned, while their created tickets and authored messages are retained. Re-adding a removed user reactivates their existing membership **[Decided — OD-05]**.
- **Ticket:** A support request belonging to one organization, created by one customer, and identified both by UUID and a per-organization sequential number (e.g., `#101`) **[Decided — OD-13]**.
- **Assignee:** An eligible (active, staff-role) support-team member responsible for handling a ticket.
- **Message:** A conversation entry attached to a ticket. The customer's initial description is the ticket's first public message.
- **Internal note:** A P1 agent/staff-only message **[Decided — OD-02]**. It must never be visible to customers, **directly or through any derived record** (attachments, history, notifications, counts) **[Changed — F-03]**.
- **Ticket event / audit event:** A durable record of an important ticket, membership or invitation change.
- **Invitation:** A time-limited (7-day), single-use invitation link for a specific email address to join an organization in a given role **[Decided — OD-08]**.

## 7. Functional requirements

### 7.1 Authentication and account

| ID      | Priority | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AUTH-01 | P0       | Users can register and sign in using Supabase Auth.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| AUTH-02 | P0       | Users can sign out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| AUTH-03 | P0       | Users can recover access through the supported password-reset flow.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| AUTH-04 | P0       | Authenticated identity is mapped to an application profile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| AUTH-05 | P1       | Users can update basic profile information (`display_name`, avatar).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| AUTH-06 | P0       | Protected application operations reject unauthenticated requests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| AUTH-07 | **P0**   | **[New — F-09; Changed — D3]** A user's email address must be verified before they can accept an invitation. Invitation acceptance is bound to that verified address (see ORG-06). **Promoted from P1:** P0 onboarding (`ORG-10`) and ticket creation depend on it, so a P1 verification requirement would leave the P0 flow unreachable. Requires a working Auth email path (see §11).                                                                                                                                                                                                                                                                                                                |
| AUTH-08 | P1       | **[Decided — OD-10]** Users can delete their own account (unless they are the sole active owner of an organization, in which case they are blocked per v1 single-owner rule). Account deletion removes the `auth.users` identity, anonymizes `profiles` (display name `"Deleted User"`, avatar cleared), transitions active memberships to `deleted_user`, auto-unassigns any assigned tickets, and retains all historical tickets, messages, and audit records intact. Deletion is **blocked for an active owner** until ownership is resolved (`ORG-09`), and `profiles` carries **no foreign key** to `auth.users` so identity removal never depends on deleting retained history (`SPEC.md §8.1`). |

### 7.2 Organizations and memberships

| ID     | Priority | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ORG-01 | P0       | An authenticated user can create an organization and becomes its sole initial owner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ORG-02 | P0       | A user can belong to more than one organization.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ORG-03 | P0       | A user can switch between organizations they belong to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ORG-04 | P0       | Organization membership and role are scoped to the organization.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ORG-05 | P1       | **[Changed — F-09; Decided — OD-08]** Owners/admins can invite people (staff or customers) by email address. Invitations generate a copyable invite link (no automated email sending in v1). At most one pending invitation may exist per `(organization_id, email)`; owners/admins can cancel pending invitations or resend (which revokes the prior link and issues a fresh 7-day link). The raw link is displayed **once** and never retrievable afterwards, so a lost link is recovered by resending rather than by re-reading it.                                                                                 |
| ORG-06 | P1       | **[Decided — OD-08]** Invitations expire after 7 days, are single-use, and can be accepted only by an authenticated user whose verified email matches the invited email (`AUTH-07`).                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ORG-07 | P1       | **[Decided — OD-05]** Owners/admins can suspend, remove, or reactivate memberships, and change roles **between `admin` and `agent`**, subject to owner safeguards. **Customer ↔ staff is not an in-place role change in v1 (`D-7`):** a person changing population is removed and re-invited, so no membership row ever carries a dual customer/staff history on the same tickets. Suspending or removing a member automatically unassigns any open/active tickets assigned to them; their authored messages and created tickets are preserved. Re-adding a removed user reactivates their existing membership record. |
| ORG-08 | P0       | **[Changed — F-05]** A removed, suspended, or deleted member loses access to that organization's protected data immediately (including tickets they created). The _enforcement_ is P0; the _management actions_ are ORG-07 (P1).                                                                                                                                                                                                                                                                                                                                                                                       |
| ORG-09 | P0       | **[Decided — OD-04]** Single-owner model: an organization has at most one active `owner`, and that owner cannot be removed, demoted, or leave the organization in v1.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ORG-10 | P0       | **[New — F-01; Decided — OD-01]** Invite-only customer onboarding: customers become authorized to submit tickets to an organization by accepting an invitation with `role = customer` issued by an owner/admin (reusing `ORG-05`/`ORG-06`). Minimal invite creation and acceptance ship in the Core helpdesk milestone.                                                                                                                                                                                                                                                                                                |

### 7.3 Tickets

| ID     | Priority | Requirement                                                                                                                                                                                                                                                                  |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TKT-01 | P0       | An authorized customer (`ORG-10`) can create a ticket for an organization.                                                                                                                                                                                                   |
| TKT-02 | P0       | **[Decided — OD-03, OD-13]** A ticket has a per-organization sequential `#number`, subject, description (the customer's initial public message), status (`open`), priority (defaults to `normal` on customer creation), organization, and creator.                           |
| TKT-03 | P0       | **[Decided — OD-06]** All staff roles (owner, admin, agent) can view all tickets in their organization.                                                                                                                                                                      |
| TKT-04 | P0       | Customers can view only tickets they created within the organization.                                                                                                                                                                                                        |
| TKT-05 | P0       | **[Decided — OD-05, OD-06]** Owners and admins can assign or unassign any eligible active staff member (`owner`, `admin`, `agent`) to a ticket. Agents can only assign or unassign **themselves**. Suspending or removing an assignee automatically unassigns their tickets. |
| TKT-06 | P0       | Authorized team members (owner, admin, agent) can change ticket status and priority.                                                                                                                                                                                         |
| TKT-07 | P0       | Tickets can be filtered by status, priority, and assignee, and searched/located by `#number` or subject.                                                                                                                                                                     |
| TKT-08 | P0       | **[Changed — F-14]** Ticket lists are bounded (paginated) with deterministic sorting.                                                                                                                                                                                        |
| TKT-09 | P1       | **[Decided — OD-03]** Resolved tickets can be reopened by the ticket's customer (via public reply or reopen action) or by staff.                                                                                                                                             |
| TKT-10 | P1       | **[Decided — OD-03]** Tickets can be closed by staff; closed tickets cannot be replied to or reopened by customers, but **can be reopened by staff** (`closed` → `open`).                                                                                                    |

### 7.4 Conversation

| ID     | Priority | Requirement                                                                                                                                                                                                    |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MSG-01 | P0       | Customers and authorized staff can add public replies to a ticket (customers cannot reply when status is `closed`).                                                                                            |
| MSG-02 | P0       | Messages are displayed in stable chronological order.                                                                                                                                                          |
| MSG-03 | P0       | A message is visible only to users authorized to view its ticket (and, for internal notes, only to staff).                                                                                                     |
| MSG-04 | P1       | **[Decided — OD-02]** Staff (owner, admin, agent) can add internal notes (`visibility = internal`) that customers cannot read. Ships in v1.                                                                    |
| MSG-05 | P1       | Message history remains available after ticket resolution or closure.                                                                                                                                          |
| MSG-06 | P0       | **[New — F-03]** Internal-note content and existence must not be disclosed to customers through any derived record or channel: attachments, ticket history, notifications, counts, filters, or error messages. |

### 7.5 Attachments

| ID     | Priority | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ATT-01 | P1       | **[Changed — F-12; Decided — OD-12]** Authorized users can attach up to **5 files per message** (including the initial request), up to **10 MB per file** and **25 MB combined per message**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ATT-02 | P1       | **[Decided — OD-12]** Allowed MIME/file types are strictly `PNG`, `JPEG`, `WebP`, `GIF`, `PDF`, `TXT`, `CSV`, and `MD`. File type (validated via server-side file-signature/magic-byte inspection, not browser headers alone), per-file size, per-message size, and the **500 MB per-organization storage quota** are enforced atomically before availability. Attachment bytes upload **directly to private storage** via a short-lived, single-use signed URL for a server-generated path — never proxied through an application request route, because the hosting platform caps request bodies at 4.5 MB. Quota is reserved when the upload is requested and reconciled against the stored object afterwards: the reserved size may shrink, never grow. Abandoned uploads are reclaimed so the quota never drifts below real usage. |
| ATT-03 | P1       | **[Changed — F-03]** Downloads use private storage and short-lived authorized URLs, requiring authorization for the associated ticket **and** visibility of the message the file is attached to. An attachment on an internal note is staff-only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ATT-04 | P1       | Storage paths and metadata do not expose cross-tenant files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

### 7.6 Notifications

| ID     | Priority | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NOT-01 | P1       | **[Decided — OD-09]** Users receive in-app notifications according to the approved event-to-recipient rules: (1) **Ticket assigned** → notifies the new assignee (if assigned by someone else); (2) **Customer public reply** → notifies the current assignee, or all active staff in the org if unassigned; (3) **Staff public reply** → notifies the ticket's customer; (4) **Ticket status change** → notifies the ticket's customer; (5) **Internal notes** → **never** notify customers (optionally notify other staff if mentioned/assigned, never the customer). |
| NOT-02 | P1       | Users can mark notifications as read (individually or all read).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| NOT-03 | P1       | **[Changed — F-03]** A user can only read or modify their own notifications, and cannot read notifications about organizations or tickets they no longer have access to. Notifications never reveal internal-note content to customers.                                                                                                                                                                                                                                                                                                                                 |
| NOT-04 | P1       | **[Decided — OD-11]** In-app notifications are delivered in real time via Supabase Realtime (private user-scoped channels), backed by persistent database records so missed events appear on reload.                                                                                                                                                                                                                                                                                                                                                                    |
| NOT-05 | P2       | Email notifications for selected events.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### 7.7 Audit history

| ID     | Priority | Requirement                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AUD-01 | P1       | Important ticket changes (creation, assignment/unassignment, status change, priority change, reopen) create durable event records.                                                                                                                                                                                                                                                                           |
| AUD-02 | P1       | Membership and invitation changes (invite created/resent/revoked/accepted, role changed, member suspended/removed/reactivated, user account deleted) are recorded.                                                                                                                                                                                                                                           |
| AUD-03 | P1       | Audit records identify the actor, action, target, and timestamp.                                                                                                                                                                                                                                                                                                                                             |
| AUD-04 | P1       | Ordinary users cannot edit or delete audit history.                                                                                                                                                                                                                                                                                                                                                          |
| AUD-05 | P1       | **[New — F-08; Decided — OD-07]** **Staff** see full ticket history (all ticket audit events + public messages + internal notes). **Owners and admins** see the organization-wide audit log (membership/invitation events); **agents** do not (`OD-06`). **Customers** see only public messages and **ticket status change** events on their own tickets, with staff actors shown by display name (`OD-07`). |
| AUD-06 | P1       | **[New — F-08]** _Sequencing requirement:_ the ticket-event write path is built together with the first state-changing ticket mutation (assignment/status), not retrofitted afterwards.                                                                                                                                                                                                                      |

### 7.8 Dashboard and reporting

| ID      | Priority | Requirement                                                   |
| ------- | -------- | ------------------------------------------------------------- |
| DASH-01 | P1       | Agents see a useful overview of their assigned/open workload. |
| DASH-02 | P1       | Authorized organization members see ticket counts by status.  |
| DASH-03 | P1       | Organization views are tenant-scoped.                         |
| DASH-04 | P2       | Response-time and workload trend reporting.                   |

## 8. Ticket workflow

Initial statuses: `open`, `in_progress`, `waiting_for_customer`, `resolved`, `closed`.

Initial priorities: `low`, `normal`, `high`, `urgent`.

The application must define and enforce valid transitions in one domain-level policy, not scatter transition rules across UI components.

### 8.1 Approved transition matrix — **[Decided — OD-03]**

| From                                          | To                     | Who                                 | Notes                                                                                                                         |
| --------------------------------------------- | ---------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| _(creation)_                                  | `open`                 | Customer                            | Initial priority defaults to `normal`; staff can adjust priority afterward.                                                   |
| `open`                                        | `in_progress`          | Staff                               | Assignment does **not** change status automatically.                                                                          |
| `in_progress`                                 | `open`                 | Staff                               | Returns the ticket to the queue.                                                                                              |
| `open`, `in_progress`                         | `waiting_for_customer` | Staff                               |                                                                                                                               |
| `waiting_for_customer`                        | `open`                 | Customer (by public reply) or staff | Customer public reply triggers this automatically.                                                                            |
| `open`, `in_progress`, `waiting_for_customer` | `resolved`             | Staff                               |                                                                                                                               |
| `resolved`                                    | `open` (reopen)        | Customer (own ticket) or staff      | A customer public reply on a resolved ticket automatically reopens it to `open`.                                              |
| `resolved`                                    | `closed`               | Staff                               | Manual only (automation is a non-goal).                                                                                       |
| `closed`                                      | `open` (reopen)        | **Staff only**                      | Customers cannot reply to or reopen `closed` tickets; staff (`owner`, `admin`, `agent`) may reopen a closed ticket to `open`. |

Priority changes: staff only (`owner`, `admin`, `agent`).

## 9. Authorization expectations

Authorization must be enforced server-side **and** in PostgreSQL, not merely through hidden navigation or disabled buttons.

At minimum:

- A user must be authenticated for protected operations.
- Organization membership (`active` status) is required to access organization-private resources.
- Organization roles determine team-management and ticket-management capabilities.
- Customers can access only their own tickets.
- Internal notes are visible only to eligible organization team members (`owner`, `admin`, `agent`).
- Attachments inherit the access rules of their parent ticket **and of the message they are attached to** **[Changed — F-03]**.
- Membership suspension, removal, or account deletion takes effect immediately for subsequent database operations.
- Cross-organization identifiers supplied by a client must never grant access.
- **[New — F-02]** The same access and business rules must hold on _every_ access path the platform exposes to an authenticated user, not only through Tcktr's own UI and server code. A user who bypasses the UI and calls an exposed backend API directly with their own credentials must gain nothing the UI would not allow.

The database security model and the application authorization model must agree. Any privileged operation that bypasses ordinary RLS must be narrowly scoped, justified, enumerated, and tested (the technical register is in `SPEC.md §6.5`). **[Changed — F-04]**

## 10. UX requirements

- Responsive layouts for desktop, tablet and mobile.
- Clear distinction between customer and support-team experiences.
- Organization context is always visible when operating in a workspace.
- Loading, empty, success and error states are designed for primary workflows.
- Forms provide accessible labels and actionable validation feedback.
- Destructive actions (suspending/removing members, revoking invitations, deleting user account) require confirmation.
- Keyboard navigation and semantic controls are supported.
- Status and priority are not communicated by color alone.

## 11. Non-functional requirements

### Security

- Enforce tenant isolation using PostgreSQL RLS.
- Never expose Supabase secret/service-role credentials to the browser.
- Validate untrusted input on the server.
- Apply authorization checks to reads, writes, storage access, and Realtime notification channels (`OD-11`).
- Protect invitation acceptance and other sensitive flows against replay and identity mismatch (verified email, `AUTH-07`).
- Avoid leaking whether another tenant's private resource exists.
- **[New — F-16; Decided — OD-12]** Enforce server-side per-user rate limits on ticket creation, message submission, and invitation creation, plus atomic storage quota enforcement (`500 MB` per organization; `10 MB` max per attachment; `5` attachments / `25 MB` max per message) and file-signature validation. Rate limits are held in a **shared persistent store**, never in process memory: the deployment is serverless, so an in-memory limiter resets per instance and is bypassed by any retry.
- **[Changed — D3]** Authentication email must be deliverable: Supabase Auth sends verification and password-reset mail through a custom SMTP provider (Resend), with SPF, DKIM and DMARC configured on the sending domain. The provider's built-in mail path sends only 2 messages per hour to team addresses and cannot serve a real sign-up.

### Reliability and data integrity

- Use foreign keys, unique constraints, check constraints and transactions where appropriate.
- Ensure ticket events and the state changes they describe cannot drift apart.
- Handle duplicate submissions safely for operations where retries are possible.
- Define behavior for concurrent assignment and status updates (stale writes must not silently overwrite newer state).

### Performance

- Paginate ticket and message histories (from P0 — see `TKT-08`).
- Add indexes based on actual access patterns and query plans.
- Avoid unbounded list queries.
- Avoid N+1 query patterns in dashboard and ticket views.

### Accessibility and usability

- **WCAG 2.2 AA is a release gate (`D-10`), not an aspiration.** Five core flows — sign-in/register, ticket list and filters, create ticket, ticket thread and reply, member/invite management — must pass automated `axe-core` checks in Playwright with **zero critical or serious violations**, plus one manual keyboard-only pass covering focus visibility, labels, form errors, and non-colour status/priority indicators.

### Maintainability

- Keep schema changes in reviewed, version-controlled migrations.
- Keep domain rules testable outside UI components.
- Document important architectural decisions.
- Maintain automated checks for critical security boundaries.

## 12. Success criteria

The project is considered portfolio-ready when:

1. A user can register, create an organization and invite another user via a copyable link.
2. Users can belong to multiple organizations and switch between them.
3. An invited customer can accept an invitation, create a ticket (`#number`), and exchange messages with the support team.
4. Agents can self-assign, prioritize, update, resolve, and reopen tickets; admins/owners can assign tickets to any staff member.
5. Internal notes are never visible to customers — directly, via attachments, history, or notifications **[Changed — F-03]**.
6. Cross-tenant access attempts fail at the database boundary.
7. Customer-to-customer ticket access attempts fail.
8. Attachment access is authorized through the parent ticket and the message's visibility, with file-signature validation and atomic org storage quotas enforced.
9. A removed, suspended, or deleted member loses access immediately, with their assigned tickets auto-unassigned and history preserved/anonymized **[New — F-05; Decided — OD-05, OD-10]**. _Scope (`D-6`):_ access revokes immediately for database reads, server actions, request handlers and storage authorization. **Realtime is the documented exception** — channel permissions are cached for the lifetime of the connection, so a live notification stream may deliver a stale signal until the session token is refreshed. Payloads carry identifiers only and the client re-queries under RLS, so no unauthorized data is exposed.
10. Direct calls to any exposed backend API using a normal user's credentials cannot do more than the UI allows **[New — F-02]**.
11. Critical workflows have automated tests.
12. The project can be deployed from documented setup instructions.

## 13. Product analytics to demonstrate

Use tenant-scoped, clearly defined metrics.

**Required for v1 (P1, from DASH-01/02):**

- Open ticket count.
- Ticket count by status and priority.
- Tickets assigned per agent.

**Deferred (P2, from DASH-04) — [Changed — F-14]:**

- Time to first public agent response.
- Time from creation to resolution.

**Why deferred (`D-9`):** under the approved transition matrix these measures have no single definition — reopens (`OD-03`), `waiting_for_customer` pauses, and business-hour/timezone assumptions each change the number. v1 therefore demonstrates operational queue visibility and tenant-scoped data integrity, and keeps `created_at`, `resolved_at` and `audit_events` so the P2 metrics become a query rather than a schema change. Metric definitions must specify their start/end events, timezone assumptions and treatment of reopened tickets. Do not label a metric "SLA" unless an actual SLA policy exists.

## 14. Product decisions register (all resolved in v1.2)

All 13 product decisions from the v1.1 review are now resolved and locked into the requirements above:

| ID        | Topic                                     | Approved Decision                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **OD-01** | Customer authorization to submit tickets  | **Invite-only**, reusing the organization invitation flow (`role = customer`). Minimal invite create/accept ships in the Core helpdesk milestone (`ORG-10`).                                                                                                                                                                                                                                                                   |
| **OD-02** | Internal notes in v1                      | **Ship internal notes in v1 (P1)** (`MSG-04`), with strict isolation across attachments, history, and notifications (`MSG-06`).                                                                                                                                                                                                                                                                                                |
| **OD-03** | Ticket workflow rules                     | **Approved §8.1 matrix**, with initial priority defaulting to `normal` and **staff able to reopen `closed` tickets** (`closed` → `open`). Customers cannot reply to or reopen `closed` tickets.                                                                                                                                                                                                                                |
| **OD-04** | Ownership model                           | **Single owner** per organization (`ORG-09`). No ownership transfer or owner leaving in v1; owner cannot be removed or demoted.                                                                                                                                                                                                                                                                                                |
| **OD-05** | Member removal/suspension semantics       | **Status change only** (`suspended`/`removed`); no row erasure. Assigned tickets **auto-unassign** in the same transaction; created tickets and authored messages are retained; re-adding reactivates the existing membership (`ORG-07`).                                                                                                                                                                                      |
| **OD-06** | Staff permission details                  | Agents **see all organization tickets**, can **self-assign/unassign only** (only owners/admins assign others), and **cannot view the organization audit log** (`ORG` membership/invite history is owner/admin only).                                                                                                                                                                                                           |
| **OD-07** | Customer-visible history & staff identity | Customers see **public messages and ticket status changes only** on their own tickets, with staff actors displayed by their **display name** (`AUD-05`).                                                                                                                                                                                                                                                                       |
| **OD-08** | Invitation delivery and lifecycle         | **Copyable invite link** (no system email sending in v1), **7-day expiry**, **resend and cancel allowed** (resend revokes prior token), **at most one pending invite per `(organization_id, email)`** (`ORG-05`, `ORG-06`).                                                                                                                                                                                                    |
| **OD-09** | In-app notification triggers & recipients | **Assignment** → notifies assignee (when assigned by another user); **Customer reply** → notifies assignee (or all active staff if unassigned); **Staff public reply** → notifies customer; **Status change** → notifies customer; **Internal notes** → **never** notify customers (`NOT-01`).                                                                                                                                 |
| **OD-10** | Retention and account deletion            | **Allow user account deletion with anonymized history** (`AUTH-08`): deletes `auth.users`, anonymizes `profiles`, sets memberships to `deleted_user`, auto-unassigns tickets, and retains tickets/messages/audit history. No user-facing delete for orgs, tickets, messages, or files in v1.                                                                                                                                   |
| **OD-11** | Realtime updates                          | **Realtime for in-app notifications only** (`NOT-04`), using user-scoped private Realtime channels. Ticket lists/threads use standard navigation and revalidation.                                                                                                                                                                                                                                                             |
| **OD-12** | Abuse controls, quotas & attachment rules | **Max 10 MB per attachment**, **max 5 attachments per message (25 MB combined)**, allowed types **`PNG`, `JPEG`, `WebP`, `GIF`, `PDF`, `TXT`, `CSV`, `MD`**, **500 MB per-org storage quota**, private storage, **server-side file-signature validation**, **atomic quota enforcement**, and **server-side per-user rate limits** on ticket creation, message submission, and invitation creation (`ATT-01`, `ATT-02`, `§11`). |
| **OD-13** | Human-readable ticket numbers             | **Yes** — per-organization sequential `#number` (e.g., `#101`) assigned atomically on ticket creation (`TKT-02`).                                                                                                                                                                                                                                                                                                              |

### Engineering decisions register (`D-01`–`D-07`)

Recorded here so product and engineering trace the same baseline. Detail lives in `SPEC.md`.

| ID       | Topic                | Decision                                                                                                                                                                                                                  |
| -------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D-01** | RLS identity         | Policies never call `auth.uid()`: the application role cannot use the `auth` schema on hosted Supabase. A `SECURITY DEFINER` helper `private.current_user_id()` resolves the caller; policies call it once per statement. |
| **D-02** | Attachment transport | Direct-to-Storage signed upload with quota reserved at intent, verification against the stored object, and a three-state lifecycle. Never proxied through a request route.                                                |
| **D-03** | Auth email           | Custom SMTP (Resend) is a P0 release gate for verification and password reset. Application email stays deferred (`NOT-05`).                                                                                               |
| **D-04** | Database driver      | `node-postgres`, not `postgres-js`, whose pipelining is unsafe through the shared transaction pooler.                                                                                                                     |
| **D-05** | Test topology        | Local Supabase stack for CI/RLS; a hosted project on demand for pooler, session and storage verification.                                                                                                                 |
| **D-06** | Revocation scope     | Immediate for reads, actions, handlers and storage; Realtime delivery may lag until token refresh, bounded by identifier-only payloads.                                                                                   |
| **D-07** | Drizzle version      | Drizzle v1 (`1.0.0-rc.6`, pinned exactly) for declarative RLS, with a documented fallback checkpoint to `0.45.x`.                                                                                                         |

## 15. Release approach

### Foundation

Authentication, profiles, organization creation, membership model, database schema and tested tenant isolation, **including the tested closure of every unintended access path to the data (`SPEC.md §6`)** **[Changed — F-02]**.

### Core helpdesk

Ticket creation (with per-org sequential `#number`), minimal invite-only customer/staff onboarding (`ORG-05`/`ORG-06`/`ORG-10`/`AUTH-07`), assignment, status/priority changes (including staff reopen of closed tickets), and customer/agent conversations **[Changed — F-01; Decided — OD-01, OD-03, OD-13]**. The ticket-event write path (`AUD-06`) is built with the first state-changing mutation.

**Auth email is a gate for this milestone (`D-3`):** custom SMTP configured, SPF/DKIM/DMARC verified, and a real confirmation plus password-reset message received by a non-team address. Without it, `AUTH-03` and `AUTH-07` are P0 requirements that cannot actually be exercised.

### Complete v1

Full invitation management UI (resend/cancel), internal notes (`MSG-04`), attachments with file-signature validation and atomic 500 MB org quota (`ATT-01`..`04`), in-app notifications with Realtime delivery (`NOT-01`..`04`), audit history views (`AUD-01`..`05`), account deletion with anonymization (`AUTH-08`), dashboard, the accessibility gate (`D-10`), and end-to-end coverage.

### Portfolio release

Deployment, seeded demo data, architecture diagram, ERD, ADRs, screenshots and a clear README.

A release must not be considered complete merely because the UI works; the security acceptance criteria are release blockers.
