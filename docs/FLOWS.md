# Tcktr — Interface Flows and Screen Map (FLOWS)

## 1. Purpose and ownership

This document owns the product's information architecture: which screens exist, what each is for, which states each must survive, and how a person moves between them. It is the input for visual design on `/design` and the reference for anyone adding a route or a navigation entry.

It does not own requirements ([PRD §7](PRD.md#7-functional-requirements)), the technical contract ([SPEC §4](SPEC.md#4-application-architecture-and-code-organization), [SPEC §7](SPEC.md#7-multi-tenancy-and-authorization-model), [SPEC §12](SPEC.md#12-storage-design--baseline--od-12-d2), [SPEC §13](SPEC.md#13-realtime-notifications-and-email)), visual language and tokens (DESIGN, planned), or delivery order ([ROADMAP](ROADMAP.md)). Where this document names a status or a capability, it points at the owner rather than restating it.

Use it to check that a screen has a requirement behind it, to design every state rather than only the populated one, and to trace a journey before changing a route. If a screen here conflicts with SPEC's route structure or capability matrix, SPEC wins and this document is corrected.

## 2. Design principles and interface decisions

### 2.1 Principles

1. **The staff inbox is the hub.** Every staff decision starts or ends in the filtered list, so scanning, returning and resuming must survive a queue that never fits on one page. **In practice:** rows carry status, priority, assignee and last activity; filters live in the URL; opening a ticket never destroys the list state.
2. **Customers see one request, not a system.** A customer's mental model is a conversation with an organisation, not a queue or a role model. **In practice:** a separate, quieter shell with no staff navigation, no priority or assignee vocabulary, and no suggestion that other customers' tickets exist.
3. **Tenancy is always visible.** A person can hold different roles in different organisations, so the current organisation and role must be unmistakable at every depth. **In practice:** organisation and role sit in the persistent header; switching is explicit and visibly changes content.
4. **Permission states are designed, not absent.** A customer opening a staff URL, or an agent opening the organisation log, is a foreseeable destination. **In practice:** refusal has its own screen with an explanation and a safe way back; missing navigation is never the only signal.
5. **Nothing destructive is one click.** Suspension, removal, invitation revocation and account deletion change access or identity, and some cannot be undone. **In practice:** the consequence is stated before confirmation, and irreversible identity loss requires typed confirmation.

### 2.2 Pattern decisions

| Decision            | Choice                                                                                                                                                                               | Reason                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation model    | Staff get a persistent organisation sidebar plus a global header. Customers get a single top bar with organisation, their requests, a new-request action, notifications and account. | Staff move sideways between sections; customers move between one request and the next. Giving customers the staff shell would imply queues, members and workload they cannot see.                                             |
| Ticket creation     | A full page at the organisation's `/tickets/new`, not a dialog or drawer.                                                                                                            | Subject, description and up to five attachments with per-file validation need room, a stable URL and a recoverable draft. A dialog loses work on dismissal and cannot be linked or retried safely.                            |
| Organisation switch | A header switcher for people in more than one organisation; P-07 only when there is no organisation or the person creates another.                                                   | Switching is frequent and should preserve the current section. First run has nothing to switch to, so it needs a decision screen. Switching to a role that cannot see the section lands on that role's landing, P-08 or P-09. |
| List to detail      | A navigated page at every width; no fixed split pane.                                                                                                                                | A thread, composer, context rail and attachments need the width. A split pane at a wide viewport compresses the conversation and makes back behaviour ambiguous. On a phone the list and detail are separate pages.           |
| Notifications       | A panel from the header bell, with no standalone page.                                                                                                                               | Notifications are a glance and a jump, not an archive. A page would need its own pagination, filters and empty states for little value; the panel closes into the ticket.                                                     |
| Filters             | An inline toolbar on desktop and a filter sheet on a phone, with every filter, search term and page held in the URL.                                                                 | URL state survives back from a ticket, makes a filtered queue shareable, and lets the server render the same list a colleague opens. Client-only filters break the staff habit of returning to the same queue.                |
| Destructive weight  | A consequence-stating confirmation for recoverable access changes; typed confirmation for irreversible identity deletion.                                                            | Removal and revocation are recoverable by re-invitation; account deletion removes the identity and cannot be undone. One confirmation weight for both teaches people to click through the serious one.                        |

### 2.3 Confirmation tiers

| Action                       | Confirmation        | Consequence stated before the action                                                                          |
| ---------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| Suspend member               | Confirmation dialog | Access ends immediately, active assigned tickets are unassigned, history and authored messages remain.        |
| Remove member                | Confirmation dialog | Access ends, membership ends, active assigned tickets are unassigned, re-invitation reactivates the record.   |
| Resend or revoke invitation  | Confirmation dialog | The current link stops working immediately; only a new link works.                                            |
| Close ticket                 | No confirmation     | Reversible by staff; the closed state explains that customers cannot reply.                                   |
| Delete account               | Typed confirmation  | The identity is removed, the profile is anonymised, memberships end, tickets are unassigned, history remains. |
| Discard a draft with content | Confirmation        | The subject, description and any uploaded files are lost.                                                     |

### 2.4 Density and responsive behaviour

| Surface group                                  | Wide viewport                                                                                       | Below tablet and on a phone                                                                                                                                     |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staff queue and detail (P-08, P-10)            | Compact one-line rows with inline metadata; detail splits into conversation and a context rail.     | Rows stack into two-line records; the sidebar becomes a drawer; filters become a sheet; the rail becomes a summary above the thread; the composer stays inline. |
| Customer list and detail (P-09, P-11)          | One calm column with no table.                                                                      | The same column, not a compressed admin table; the reply action stays visible without covering the last message.                                                |
| Auth and onboarding (P-01 to P-07)             | Single narrow column with one primary action.                                                       | Full width; the primary action stays above the keyboard; secondary links move below it.                                                                         |
| Members, invitations, audit (P-13, P-14, P-17) | Dense records with role, status and row actions; audit reads chronologically.                       | Stacked records with per-row overflow; audit keeps actor, action, target and time on separate lines.                                                            |
| Dashboard (P-16)                               | Counts first, then the caller's work and the unassigned queue, each linking into the filtered list. | A single column of counts, each still a link and still above the fold.                                                                                          |
| Notifications (P-18)                           | A panel anchored to the bell.                                                                       | A full-height sheet with the same content and a clear close action.                                                                                             |

### 2.5 Accessibility decisions

- Focus after a dialog closes returns to the control that opened it; after a destructive confirmation, focus moves to the affected row, or to the heading when the row no longer exists.
- After a reply, note or status change is sent, focus moves to the new message or updated status and a polite announcement confirms it. Live notification arrivals never steal focus.
- Async refreshes announce the result politely, for example "12 tickets match" or "2 new", rather than announcing every placeholder.
- Status and priority always carry a text label and a shape or icon difference; colour is redundant. The ticket list uses native links in document order; arrow-key navigation is deliberately not implemented because it adds a second interaction model and changes screen-reader mode.
- Field errors sit beside the field and a summary at the top links to each one; focus moves to the summary after a failed submit.
- The notification bell's accessible name includes the unread count; the panel traps focus, closes on Escape and returns focus to the bell. A skip link reaches main content on every shell, and timestamps show a relative form with the absolute value on focus.

### 2.6 Anti-patterns

- **Infinite scroll in the staff inbox.** Agents audit a queue; without a total and a page position they cannot tell whether they have seen everything.
- **Optimistic assignment or status change.** A concurrent update can conflict; show pending, then confirmed or conflicted, never success before the server accepts it.
- **A customer-facing vocabulary that mirrors the internal workflow.** Priority, assignee, "unassigned" and raw enum labels tell customers about a system they are not in.
- **Date-only timestamps in a reply stream.** Relative time with the absolute value on focus makes sequence readable.
- **A dialog containing attachments or a long description.** Dismissal loses work and the file picker fights the dialog.
- **The same shell for staff and customers.** It leaks queues, members and audit.
- **A blanket "Are you sure?"** It names no consequence; the confirmation must say what stops working and what is retained.
- **Hiding a permission boundary by removing navigation only.** Direct URLs still arrive; P-23 exists for that reason.

## 3. Actors and access

A person has one account and exactly one role per organisation ([PRD §5](PRD.md#5-personas-and-roles)). Capabilities are owned by [SPEC §7.2.1](SPEC.md#721-capability-matrix--baseline--all-od-01od-10-resolved); this section describes the surfaces each role reaches, not the matrix.

| Actor    | Reaches                                                                                                                               | Does not reach                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Owner    | Every staff surface, the audit log, settings, member and invitation management. Owns the organisation and cannot leave or be removed. | Customer ticket creation; another organisation without a membership; deletion while an active owner.               |
| Admin    | Every staff surface except changing or removing the owner. Manages members, invitations, settings and tickets.                        | Owner safeguards; customer ticket creation; organisation deletion or ownership transfer, which do not exist in v1. |
| Agent    | The staff inbox, all organisation tickets, self-assignment, status, priority, replies and internal notes.                             | The audit log, invitations, settings and member management beyond the staff list needed for assignment.            |
| Customer | Their own requests, replies while the ticket is not closed, attachments on their messages, and their own notifications.               | Other customers' tickets, internal notes, priority, assignee, the member list, the audit log and staff routes.     |

An unauthenticated visitor reaches only P-01 to P-05, the invitation landing at P-06, and P-21 and P-22. Staff do not create tickets: creation is a customer capability, so no staff surface offers a create action.

## 4. Route map

Routes marked † are this document's choices inside the structure SPEC defines; they add no capability.

| Group        | Route                                 | Access                                                                             | Notes                                                                            |
| ------------ | ------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Public       | `/`                                   | Anyone                                                                             | Redirect hint only; sends a signed-in person to their last organisation or P-07. |
| Public       | `/design`                             | Anyone with the deployment                                                         | Internal reference; never linked from product navigation.                        |
| Auth         | `/login`                              | Unauthenticated; signed-in users are redirected                                    | P-01.                                                                            |
| Auth         | `/register`                           | Unauthenticated; signed-in users are redirected                                    | P-02.                                                                            |
| Auth         | `/verify-email` †                     | Authenticated, unverified                                                          | P-03.                                                                            |
| Auth         | `/reset-password`                     | Unauthenticated                                                                    | P-04.                                                                            |
| Auth         | `/reset-password/confirm` †           | Holder of a valid reset link                                                       | P-05.                                                                            |
| Auth         | `/invite/[token]`                     | Public to open; acceptance requires authentication and a matching verified address | P-06.                                                                            |
| Account      | `/organisations` †                    | Authenticated; no membership required                                              | P-07.                                                                            |
| Account      | `/account`                            | Authenticated                                                                      | P-19.                                                                            |
| Account      | `/account/delete` †                   | Authenticated; blocked for an active owner                                         | P-20.                                                                            |
| Org-scoped   | `/o/[orgSlug]`                        | Authenticated, active membership; staff see P-16, customers redirect to P-09       | P-16.                                                                            |
| Org-scoped   | `/o/[orgSlug]/tickets`                | Authenticated, active membership                                                   | P-08 for staff, P-09 for customers; one route, two surfaces.                     |
| Org-scoped   | `/o/[orgSlug]/tickets/new`            | Authenticated, active customer                                                     | P-12.                                                                            |
| Org-scoped   | `/o/[orgSlug]/tickets/[ticketNumber]` | Authenticated, active membership, plus ticket visibility                           | P-10 for staff, P-11 for the ticket's customer.                                  |
| Org-scoped   | `/o/[orgSlug]/members`                | Authenticated, active membership; write actions owner or admin                     | P-13.                                                                            |
| Org-scoped   | `/o/[orgSlug]/invitations`            | Authenticated, active membership; owner or admin                                   | P-14.                                                                            |
| Org-scoped   | `/o/[orgSlug]/audit`                  | Authenticated, active membership; owner or admin                                   | P-17.                                                                            |
| Org-scoped   | `/o/[orgSlug]/settings`               | Authenticated, active membership; owner or admin                                   | P-15.                                                                            |
| Not a screen | `/api/...`                            | Authenticated where required                                                       | Signed download redirects and non-form HTTP contracts only.                      |

Access has three levels: unauthenticated, authenticated without an active membership, and authenticated with one. A suspended, removed or deleted membership is treated as no membership and receives P-21, not P-23. A member without the role for a route receives P-23.

`orgSlug` and `ticketNumber` are selectors, not secrets. The slug is guessable and the ticket number is sequential per organisation, so neither may act as authorisation. Unknown or inaccessible resources return the same P-21 surface, so the interface never confirms that another organisation's ticket exists. **Never routable:** another customer's ticket; internal notes or their attachments; attachment bytes as a stable page; another person's notifications; organisation data without an active membership; organisation, ticket, message or attachment deletion; email notification preferences; reporting and trends.

## 5. Screen inventory

Role abbreviations: O owner, A admin, Ag agent, C customer. "All" includes every authenticated role.

| ID   | Screen                              | Route                                    | Purpose                                                               | Primary action                 | Roles                     | Key states                                                                                                                  |
| ---- | ----------------------------------- | ---------------------------------------- | --------------------------------------------------------------------- | ------------------------------ | ------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| P-01 | Sign in                             | `/login`                                 | Return an existing account to its landing.                            | Sign in                        | All, pre-role             | Idle, submitting, invalid credentials, unverified address, rate-limited, session-expired notice.                            |
| P-02 | Register                            | `/register`                              | Create an account and start verification.                             | Create account                 | All, pre-role             | Idle, validation, address already registered, submitting, verification sent, service failure.                               |
| P-03 | Verify email notice                 | `/verify-email` †                        | Explain that verification is required and offer a resend.             | Resend verification            | All, pre-role             | Awaiting, resent, link expired, verified landing, wrong account, resend throttled.                                          |
| P-04 | Password reset request              | `/reset-password`                        | Start recovery without revealing whether an address exists.           | Send reset link                | All, pre-role             | Idle, submitted neutrally, throttled, mail failure.                                                                         |
| P-05 | Password reset confirm              | `/reset-password/confirm` †              | Set a new password from a valid link.                                 | Save new password              | All, pre-role             | Valid link, expired or used link, weak or mismatched password, submitting, success.                                         |
| P-06 | Invitation acceptance               | `/invite/[token]`                        | Accept an invitation and become a member.                             | Accept invitation              | Matching verified account | Unauthenticated, wrong account, unverified, expired, revoked, already accepted, valid, accepting, failure.                  |
| P-07 | Organisation selection and creation | `/organisations` †                       | Choose an organisation or create the first one.                       | Open or create organisation    | All authenticated         | No organisations, one organisation, many, creation validation, creation failure, suspended membership absent.               |
| P-08 | Ticket list for staff               | `/o/[orgSlug]/tickets`                   | Scan and narrow the organisation queue.                               | Open ticket                    | O, A, Ag                  | First load, no tickets, no matches, failure, paginated, page past the end, stale counts.                                    |
| P-09 | Ticket list for customers           | `/o/[orgSlug]/tickets`                   | Track the customer's own requests.                                    | Open ticket or new request     | C                         | First load, no requests, no matches, failure, paginated, closed ticket still listed.                                        |
| P-10 | Ticket detail for staff             | `/o/[orgSlug]/tickets/[ticketNumber]`    | Work one ticket.                                                      | Reply or change status         | O, A, Ag                  | First load, not found, failure, open, waiting, resolved, closed, conflict, attachment failure, ineligible assignee.         |
| P-11 | Ticket detail for customers         | `/o/[orgSlug]/tickets/[ticketNumber]`    | Follow and reply to the customer's own request.                       | Reply                          | C                         | First load, not found, failure, open, waiting, resolved reopen warning, closed without composer, send failure.              |
| P-12 | Create ticket                       | `/o/[orgSlug]/tickets/new`               | Submit a new request with attachments.                                | Submit request                 | C                         | Idle, validation, uploading, rejected file, message total exceeded, quota exhausted, submitting, duplicate submit, success. |
| P-13 | Members                             | `/o/[orgSlug]/members`                   | See who is in the organisation and manage access.                     | Invite or manage member        | O, A write; Ag read       | First load, owner only, many, filtered empty, failure, role change, suspend or remove confirmation, owner safeguards.       |
| P-14 | Invitations                         | `/o/[orgSlug]/invitations`               | Create, copy, resend and revoke invitation links.                     | Create invitation              | O, A                      | First load, none pending, pending, link shown once, resend, revoke, expired, duplicate address, failure.                    |
| P-15 | Organisation settings               | `/o/[orgSlug]/settings`                  | Maintain the organisation's identity.                                 | Save settings                  | O, A                      | First load, editable, saved, validation, slug conflict, failure, permission denied. No empty state.                         |
| P-16 | Dashboard                           | `/o/[orgSlug]`                           | Give staff an overview of workload.                                   | Open a filtered queue          | O, A, Ag                  | First load, zero tickets, populated, stale counts, failure.                                                                 |
| P-17 | Audit log                           | `/o/[orgSlug]/audit`                     | Review membership and invitation history.                             | Filter the record              | O, A                      | First load, empty, populated, filtered empty, failure, paginated.                                                           |
| P-18 | Notifications panel                 | No route; panel on authenticated screens | See and clear personal alerts.                                        | Open an alert or mark all read | All members               | First load, empty, unread, read, live arrival, failure, alerts for a lost organisation disappear.                           |
| P-19 | Profile and account                 | `/account`                               | Maintain the person's profile and account.                            | Save profile or sign out       | All authenticated         | First load, saved, validation, avatar failure, memberships list, no memberships, owner deletion block.                      |
| P-20 | Account deletion confirmation       | `/account/delete` †                      | Confirm irreversible account deletion.                                | Delete account                 | All except active owner   | Warning, incomplete typed confirmation, blocked for owner, submitting, failure, success.                                    |
| P-21 | Not found and no access             | In place; no route                       | Refuse without confirming that a resource exists.                     | Return to own landing          | All                       | Unknown route, unknown slug, no membership, suspended or removed membership, another customer's ticket.                     |
| P-22 | Error and session expired           | In place; no route                       | Recover from a failed request or a lost session.                      | Sign in or retry               | All                       | Transient failure, session expired mid-action, repeated failure, draft preserved, action already completed.                 |
| P-23 | Access denied for role              | In place; no route                       | Explain a role boundary inside an organisation the person belongs to. | Go to an allowed screen        | All members               | Agent on audit, invitations or settings; customer on a staff route; admin on an owner-only action.                          |

## 6. Screen detail

**P-01 — Sign in.** **Purpose.** Return an existing account to its landing. **Regions.** A centred form holds identity fields, the primary sign-in action, recovery and registration links, and a notice slot for a session-expired message. **Actions.** Anyone may sign in; recovery and registration are the only secondary paths. **States.** Idle; submitting with the action held; invalid credentials with the reason beside the field; an unverified address with a resend path; a rate-limited wait message; service failure with retry. Empty and permission-denied do not apply before sign-in. **Entry and exit.** From any protected URL, from sign-out, or directly; success goes to P-07 when there is no organisation, otherwise to the last-used landing, and an invitation in progress returns to P-06.

**P-02 — Register.** **Purpose.** Create an account and start email verification. **Regions.** Display name, email, password, the primary create action, a sign-in link, and a short statement that joining an organisation requires an invitation. **Actions.** Anyone may register. **States.** Idle; field-level validation; an address already registered with a sign-in path; submitting; verification sent; service failure with retry. There is no empty state, and permission-denied does not apply before an account exists. **Entry and exit.** From P-01, an invitation at P-06, or directly; success goes to P-03, and a registration started from an invitation returns to P-06 after verification.

**P-03 — Verify email notice.** **Purpose.** Explain why the account cannot proceed until the address is verified, and offer a resend. **Regions.** The address being verified, the instruction, the resend action with its cooldown, and a change-account link. **Actions.** The signed-in but unverified person can resend; anyone can sign out and use another account. **States.** Awaiting verification; resent with a confirmation; an expired link with a fresh resend; a verified landing with a continue action; wrong account; a throttled resend. **Entry and exit.** From P-02 or from a protected action that requires verification; continue goes to P-07, or back to the interrupted destination, which is P-06 when accepting an invitation.

**P-04 — Password reset request.** **Purpose.** Start password recovery without revealing whether an address exists. **Regions.** A single email field and a neutral submit action; there is no success detail to leak. **Actions.** Anyone may request a reset. **States.** Idle; submitted with the same neutral message for every address; throttled; mail delivery failure with a retry path. Empty and permission-denied do not apply. **Entry and exit.** From P-01; success stays here with the neutral confirmation, and the link in the mail leads to P-05.

**P-05 — Password reset confirm.** **Purpose.** Set a new password from a valid link. **Regions.** The new-password field with its rule, the confirmation field, the save action, and a link back to sign-in. **Actions.** The holder of a valid link can set a password. **States.** Valid link; expired or already-used link with a request-another path; weak or mismatched password beside the field; submitting; success with a sign-in action; service failure with retry. **Entry and exit.** From the reset mail; success goes to P-01 with a confirmation notice, and an invalid link goes to P-04.

**P-06 — Invitation acceptance.** **Purpose.** Accept an invitation and become a member of the organisation named in it. **Regions.** The organisation name, the offered role, the invited address, the accept action, and the reason acceptance is blocked when it is. **Actions.** An authenticated person whose verified address matches may accept; anyone may sign in, register, verify or switch account from here. **States.** Unauthenticated with sign-in and register paths; the wrong signed-in account with a switch path; an unverified address with a verify path; expired, revoked or already-accepted links with an ask-the-administrator-to-resend path; an existing membership in another role, which cannot be converted in place, with an ask-an-administrator path; valid; accepting; failure with retry. The role is shown before acceptance. **Entry and exit.** From a copied link; success goes to P-09 for a customer or P-08 for staff with a one-time confirmation, and failure stays here with the specific reason.

**P-07 — Organisation selection and creation.** **Purpose.** Choose the organisation to enter, or create the first one. **Regions.** A list of organisations with the person's role in each, a create action, and an account and sign-out entry. **Actions.** Every authenticated person can open an organisation they belong to, and anyone can create one and become its sole owner. **States.** No organisations with creation as the only meaningful action; one organisation, which redirects straight through; many organisations; creation validation; creation failure with retry; a suspended membership absent from the list. **Entry and exit.** From `/`, the account menu, or after sign-in when no organisation is known; opening goes to P-08 or P-16 by role, and creating goes to the new organisation's P-08 empty state.

**P-08 — Ticket list for staff.** **Purpose.** Scan and narrow the organisation's queue. **Regions.** A filter bar for status, priority, assignee and search by number or subject, a result count, the list, pagination, and an empty region whose copy differs by cause. **Actions.** Owner, admin and agent can open any ticket; assignment and status changes happen in P-10. There is no create action because staff do not create tickets. **States.** First load with row placeholders; no tickets at all with an invite-a-customer path; no matches with clear-filters; request failure with retry that preserves filters; a page past the end returning to the last page; stale counts after a mutation with a refresh path. **Entry and exit.** The staff landing and the return destination from P-10; opening a row goes to P-10, and back restores the exact filter, search and page from the URL.

**P-09 — Ticket list for customers.** **Purpose.** Track the customer's own requests. **Regions.** A simple status filter and search, a list with number, subject, status and last activity, pagination, and a primary create action. **Actions.** A customer can open their own ticket and start a new request. **States.** First load; no requests with a start-a-request action; no matches with clear-filters; failure with retry; pagination; a closed ticket that still opens but cannot be replied to. **Entry and exit.** The customer landing after sign-in, invitation acceptance or organisation switch; opening goes to P-11, and create goes to P-12.

**P-10 — Ticket detail for staff.** **Purpose.** Work one ticket. **Regions.** The identity and status header, the conversation, internal notes in the same stream but visually and semantically distinct, the reply composer, and a context rail for assignee, priority, status actions, requester, attachments and ticket history. **Actions.** Staff reply publicly, add internal notes, change status and priority, assign (owner and admin to any eligible staff member, agent to self only), reopen resolved or closed tickets, and download attachments. **States.** First load; not found; failure with retry; open; waiting for customer; resolved; closed with reopen available to staff; a stale-version conflict with a review-the-latest action; attachment failure with per-file retry; assignment rejected because the member is no longer eligible. The conversation is never empty because creation writes the first message. **Entry and exit.** From P-08, P-16, P-18 or a direct URL; back returns to the preserved list, and a status change keeps the person here with a confirmation.

**P-11 — Ticket detail for customers.** **Purpose.** Follow and reply to the customer's own request. **Regions.** The request header with number, subject and customer-facing status, the conversation, attachments, the reply composer, and a closed-state notice. There are no internal notes, assignee, priority, staff list or audit controls. **Actions.** The customer can reply while open, in progress, waiting or resolved; replying to a resolved ticket reopens it after a warning; a closed ticket has no composer. **States.** First load; not found rather than forbidden when the ticket is not theirs; failure with retry; open; waiting with a prompt to reply; resolved with the reopen warning; closed with an explanation that staff can reopen; attachment failure; send failure that preserves the draft. **Entry and exit.** From P-09, P-12 or a notification; back returns to P-09, and after sending the new message is in place and the status change is announced.

**P-12 — Create ticket.** **Purpose.** Submit a new request. **Regions.** Subject, description, an attachment area with per-file state and the limits stated before upload, the submit action, and a cancel path to P-09. **Actions.** An active customer can submit; staff cannot. **States.** Idle; field validation beside the field; uploading with per-file progress; a rejected file with the reason and remove-or-replace; the message total exceeded; organisation quota exhausted with a send-without-files path; submitting; a duplicate submit prevented and recoverable; success. **Entry and exit.** From P-09 or P-07; success goes to the new ticket's P-11, and cancel returns to P-09 without creating anything.

**P-13 — Members.** **Purpose.** See who is in the organisation and manage access. **Regions.** Staff and customer groups, search, role and status per member, per-member actions, a separate suspended and removed view, and an owner row that is visibly protected. **Actions.** Owner and admin invite at P-14, change staff roles between admin and agent (customer and staff are different populations, so a change is remove and re-invite), suspend, remove and reactivate; agents see the staff list for assignment context and nothing else; customers cannot reach the screen. **States.** First load; only the owner with no removal action and an explanation; many members; filtered empty; failure with retry; role-change confirmation; suspend or remove confirmation stating loss of access and ticket unassignment; owner safeguards explained rather than a disabled control with no reason; a removed member still visible with status. **Entry and exit.** From staff navigation or a P-10 assignee link; invite goes to P-14, and a successful change stays here with the row updated and an audit note.

**P-14 — Invitations.** **Purpose.** Create, copy, resend and revoke invitation links. **Regions.** The create form for email and role, the pending list with address, role, expiry and status, and a one-time link region after creation or resend. **Actions.** Owner and admin can create, resend and revoke; agents and customers cannot. **States.** First load; none pending with a create action; pending; link shown once with a copy action and a warning that it cannot be retrieved; resend confirmation explaining that the old link dies; revoke confirmation; expired; failure with retry; a duplicate pending invitation for the same address with a resend-instead path. **Entry and exit.** From P-13 or staff navigation; creating stays here with the link, and the invitee's path continues at P-06.

**P-15 — Organisation settings.** **Purpose.** Maintain the organisation's identity. **Regions.** The organisation name and slug, the save action, and a read-only summary of the caller's role. There are no billing, deletion or ownership controls. **Actions.** Owner and admin can edit; agents and customers cannot. **States.** First load; editable; saved; validation beside the field; a slug conflict with an alternative; failure with retry; permission denied through P-23 on direct access. There is no empty state because an organisation always has a name. **Entry and exit.** From staff navigation; saving stays here, and changing the slug changes the URL without silently breaking the current page. This screen has no requirement behind it; see §11.3.

**P-16 — Dashboard.** **Purpose.** Give staff an overview of workload. **Regions.** Counts by status and priority, the caller's assigned and open work, the unassigned queue, and links into the filtered list. Customers do not get this screen. **Actions.** Owner, admin and agent can open any count as a filtered P-08; no mutation happens here. **States.** First load; zero tickets with an invite-a-customer path; populated; stale counts after a mutation with a refresh path; failure with retry. **Entry and exit.** The organisation landing for staff, while a customer reaching the same route is redirected to P-09 rather than refused; each count goes to P-08 with the matching filter in the URL.

**P-17 — Audit log.** **Purpose.** Review membership and invitation history. **Regions.** Filters for event type, actor and date, a chronological record with actor, action, target and time, pagination, and a link to the related member or invitation. **Actions.** Owner and admin can read; nobody can edit or delete; agents and customers cannot reach it. **States.** First load; empty with an explanation that membership changes will appear here; populated; filtered empty with clear-filters; failure with retry; pagination. **Entry and exit.** From staff navigation; an actor or target link goes to P-13, and ticket history remains in P-10 rather than appearing in this log.

**P-18 — Notifications panel.** **Purpose.** See and clear personal alerts without leaving the current screen. **Regions.** The unread count, alerts with type, organisation, ticket and relative time, a mark-all-read action, and a link into the ticket. **Actions.** Every member can read and mark their own alerts; nobody can see another person's. **States.** First load; empty with "You're up to date"; unread; read; a live arrival announced politely; failure with retry; alerts for an organisation the person has left disappearing rather than appearing inaccessible. **Entry and exit.** Reachable from every authenticated screen; selecting an alert goes to P-10 or P-11 by role, and the panel closes and returns focus to the bell.

**P-19 — Profile and account.** **Purpose.** Maintain the person's profile and account. **Regions.** Display name and avatar, organisation memberships with role and status, sign-out, and an account-deletion entry that states the owner block up front. **Actions.** Every authenticated person can update their profile and sign out; deletion continues to P-20. **States.** First load; saved; validation; avatar upload failure with retry; a membership list; no memberships with a link to P-07; sign-out; deletion blocked because the person is an active owner, naming each organisation that blocks it. **Entry and exit.** From the account menu on any screen; deletion goes to P-20, and losing the last membership returns to P-07.

**P-20 — Account deletion confirmation.** **Purpose.** Confirm irreversible account deletion. **Regions.** What is removed, what is retained in anonymised form, the typed confirmation field, the delete action, and a cancel path. **Actions.** Any authenticated non-owner can delete; an active owner sees the block instead. **States.** Warning; incomplete typed confirmation with the action held; blocked for an owner with the reason and no workaround, naming each organisation that blocks it; submitting; failure with retry; success, which signs out to P-01 with a final confirmation. **Entry and exit.** From P-19; cancel returns to P-19, and success ends the session while retained history remains visible to staff in P-10 and P-17.

**P-21 — Not found and no access.** **Purpose.** Answer a request for something the person cannot see without confirming whether it exists. **Regions.** A short explanation, a safe destination, and a support path where one exists. **Actions.** Return to the person's own landing, or sign in with another account. **States.** Unknown route; unknown organisation slug; no membership; suspended or removed membership; another customer's ticket. All look the same on purpose; the copy differs only where the person's own state is safe to name, such as suspended or removed. **Entry and exit.** Rendered in place by the route boundary; the exit is P-07 for organisation problems, and P-09 or P-08 for ticket problems.

**P-22 — Error and session expired.** **Purpose.** Recover from a failed request or a lost session without losing work. **Regions.** What happened, whether the action completed, a retry or sign-in action, and the preserved draft where one exists. **Actions.** Retry, sign in, or return to a safe screen. **States.** Transient failure; session expired mid-action; repeated failure with a support path; draft preserved; action already completed, in which case the screen says so rather than inviting a duplicate. **Entry and exit.** Rendered by the root error boundary or the session check; sign-in returns to the same URL, and retry stays in place.

**P-23 — Access denied for role.** **Purpose.** Explain a role boundary inside an organisation the person already belongs to. **Regions.** What the screen is, why this role cannot use it, what the role can do instead, and who can help. **Actions.** Go to an allowed screen; no elevation action exists in v1. **States.** Agent on the organisation log, invitations or settings; customer on a staff route; an owner-only action attempted by an admin. It is not used for non-members, who get P-21. **Entry and exit.** Rendered in place when the route capability check fails; exit goes to P-08 for staff, P-09 for customers, or the nearest allowed screen.

## 7. Role and screen matrix

R means read or view only; W means the primary action is available; – means unreachable. This is a screen-level view, not the capability matrix, which remains [SPEC §7.2.1](SPEC.md#721-capability-matrix--baseline--all-od-01od-10-resolved).

| Screen                             | Owner | Admin | Agent     | Customer |
| ---------------------------------- | ----- | ----- | --------- | -------- |
| P-01 Sign in                       | n/a   | n/a   | n/a       | n/a      |
| P-02 Register                      | n/a   | n/a   | n/a       | n/a      |
| P-03 Verify email notice           | n/a   | n/a   | n/a       | n/a      |
| P-04 Password reset request        | n/a   | n/a   | n/a       | n/a      |
| P-05 Password reset confirm        | n/a   | n/a   | n/a       | n/a      |
| P-06 Invitation acceptance         | W\*   | W\*   | W\*       | W\*      |
| P-07 Organisation selection        | W     | W     | W         | W        |
| P-08 Ticket list for staff         | R     | R     | R         | –        |
| P-09 Ticket list for customers     | –     | –     | –         | R        |
| P-10 Ticket detail for staff       | W     | W     | W         | –        |
| P-11 Ticket detail for customers   | –     | –     | –         | W        |
| P-12 Create ticket                 | –     | –     | –         | W        |
| P-13 Members                       | W     | W     | R (staff) | –        |
| P-14 Invitations                   | W     | W     | –         | –        |
| P-15 Organisation settings         | W     | W     | –         | –        |
| P-16 Dashboard                     | R     | R     | R         | –        |
| P-17 Audit log                     | R     | R     | –         | –        |
| P-18 Notifications panel           | W     | W     | W         | W        |
| P-19 Profile and account           | W     | W     | W         | W        |
| P-20 Account deletion confirmation | R\*\* | W     | W         | W        |
| P-21 Not found and no access       | R     | R     | R         | R        |
| P-22 Error and session expired     | R     | R     | R         | R        |
| P-23 Access denied for role        | R     | R     | R         | R        |

\* Only when the signed-in verified address matches the invitation, which may be in a role the person does not yet hold.
\*\* An active owner can open the screen but cannot complete deletion; the screen states the block and offers no workaround.

## 8. User flows

Screens are named by ID. The diamond nodes are the decision points.

### 8.1 First run

```mermaid
flowchart TD
  A["P-02 Register"] --> B["P-03 Verify email"] --> C{"Verified?"}
  C -->|"No"| B
  C -->|"Yes"| D{"Any organisation?"}
  D -->|"No"| E["P-07 Create organisation"] --> G["P-08 Empty ticket list"]
  D -->|"Yes"| F["P-07 Select organisation"] --> G
```

### 8.2 Invitation

```mermaid
flowchart TD
  A["P-14 Create invitation"] --> B["P-06 Open link"] --> C{"Signed in with matching verified address?"}
  C -->|"No"| D["P-01, P-02 or P-03, then return"] --> B
  C -->|"Yes"| E["Accept; membership active"] --> F["P-09 Customer list"]
  F --> G["P-12 Create ticket"] --> H["P-11 Ticket detail"]
```

### 8.3 Staff triage

```mermaid
flowchart TD
  A["P-08 Staff inbox"] --> B["Filter or search; state in URL"] --> C["P-10 Ticket detail"]
  C --> D{"Assign, reply or change status"} --> E["In progress, waiting or resolved"]
  E --> F{"Customer replies?"}
  F -->|"Yes"| G["Reopens to open"] --> C
  F -->|"No"| H["Close, or staff reopen"] --> C
```

### 8.4 Customer reply

```mermaid
flowchart TD
  A["P-09 or P-11"] --> B{"Status"}
  B -->|"Closed"| C["No composer; staff can reopen"]
  B -->|"Resolved"| D["Warn: reply reopens"] --> F["Send public reply"]
  B -->|"Waiting"| E["Reply returns to open"] --> F
  F --> G["P-18 Assignee notification"] --> H["P-10 Assignee opens"]
```

### 8.5 Attachment

```mermaid
flowchart TD
  A["P-12 Add files"] --> B{"Type, size, total and quota valid?"}
  B -->|"No"| C["Per-file error; remove or replace"] --> A
  B -->|"Yes"| D["Upload; verify signature"] --> E{"Signature valid?"}
  E -->|"No"| C
  E -->|"Yes"| F["Public attachments on ticket"]
  F --> G["P-11 Customer downloads"]
  F --> H["P-10 Internal note attachment"] --> I["Customer download denied"]
```

### 8.6 Membership removal

```mermaid
flowchart TD
  A["P-13 Choose suspend or remove"] --> B["Confirmation states consequences"] --> C{"Confirmed?"}
  C -->|"No"| A
  C -->|"Yes"| D["Status changes; tickets unassigned"] --> E["Audit event written"]
  D --> F["Next request: P-21 not found"]
  E --> G["Staff see unassigned in P-08 or P-10"]
  F --> G
```

### 8.7 Account deletion

```mermaid
flowchart TD
  A["P-19 Account"] --> B["P-20 Delete account"] --> C{"Active owner?"}
  C -->|"Yes"| D["Blocked; names each organisation"] --> A
  C -->|"No"| E["Typed confirmation"] --> F["Profile anonymised; memberships deleted"]
  F --> G["Tickets unassigned; signed out to P-01"] --> H["History remains in P-10 and P-17"]
```

## 9. Cross-screen states

Global states are rendered by the route boundary or the shell; per-screen states need their own copy and recovery action. Session expiry, request failure, no membership, not found and role denial are global, so the screen lists in §6 name only the domain states each surface adds.

| State                                     | Scope                            | Designed response                                                                                                                            |
| ----------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| First load                                | Global shell, per-screen content | The shell appears immediately; content shows stable placeholders; one polite "Loading" announcement; no layout shift when data arrives.      |
| Empty because there is no data            | Per screen                       | Cause-specific copy plus the next useful action: invite a customer at P-08, start a request at P-09, create an invitation at P-14.           |
| Empty because filters excluded everything | Per screen                       | A distinct message and a clear-filters action; never reuse the no-data copy.                                                                 |
| Request failure                           | Global boundary and per screen   | Name what failed, keep the URL and filters, and retry. Partial failures stay local, such as one attachment or the notification panel.        |
| Session expired mid-action                | Global P-22                      | Say whether the action completed, preserve the draft, and return to the same URL after sign-in. Do not silently repeat a destructive action. |
| No membership                             | Global P-21                      | Not-found, not access-denied, so the interface does not confirm that an organisation or ticket exists.                                       |
| Not found                                 | Global P-21                      | The same template for an unknown route, slug or ticket, with a safe destination by context.                                                  |
| Role denied                               | Global P-23                      | Explain the boundary, name what the role can do, and offer an allowed destination. Never leave a blank page.                                 |
| Conflict                                  | P-10, P-11, P-13, P-14           | "This changed while you were working" with a reload-latest action; never overwrite newer state silently.                                     |
| Success                                   | Per action                       | Confirm in place and announce it; a destructive action is never confirmed only by a transient message.                                       |

## 10. Deferred screens

These are named so design does not accidentally cover them.

| Deferred surface                                               | Owner of the deferral | What not to design                                                            |
| -------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------- |
| Email notification preferences                                 | NOT-05, P2            | No settings screen, no per-event email switches.                              |
| Reporting and response-time trends                             | DASH-04, P2; PRD §13  | No charts beyond dashboard counts; no SLA vocabulary.                         |
| Organisation deletion                                          | PRD §4; OD-10         | No control in P-15 or elsewhere.                                              |
| Ticket deletion                                                | PRD §4; OD-10         | No delete action in P-08, P-10, P-11 or P-16.                                 |
| Message and attachment deletion                                | PRD §4; OD-10         | No delete action after send; removing a file before send is part of P-12.     |
| Ownership transfer or owner leaving                            | ORG-09; OD-04         | No transfer control; P-13 and P-20 state the block, they do not offer a path. |
| Billing, plans, SSO and SCIM                                   | PRD §4                | No pricing, plan or provisioning surface.                                     |
| Knowledge base, anonymous tickets, other channels, native apps | PRD §4                | No public submission, no channel picker, no mobile app shell.                 |

## 11. Requirement coverage

Every P0 and P1 requirement from [PRD §7](PRD.md#7-functional-requirements) appears below. The P2 requirements, NOT-05 and DASH-04, are deferred by design and are not mapped. Two P0 and P1 requirements have no screen because they are invariants, not destinations; they are reported in §11.3.

### 11.1 Screen to requirement

| Screen                             | Requirement IDs                                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| P-01 Sign in                       | AUTH-01, AUTH-06                                                                                   |
| P-02 Register                      | AUTH-01, AUTH-04, AUTH-07                                                                          |
| P-03 Verify email notice           | AUTH-07                                                                                            |
| P-04 Password reset request        | AUTH-03                                                                                            |
| P-05 Password reset confirm        | AUTH-03                                                                                            |
| P-06 Invitation acceptance         | AUTH-07, ORG-05, ORG-06, ORG-10                                                                    |
| P-07 Organisation selection        | ORG-01, ORG-02, ORG-03                                                                             |
| P-08 Ticket list for staff         | TKT-03, TKT-07, TKT-08                                                                             |
| P-09 Ticket list for customers     | TKT-04, TKT-08                                                                                     |
| P-10 Ticket detail for staff       | TKT-02, TKT-03, TKT-05, TKT-06, TKT-09, TKT-10, MSG-01 to MSG-05, ATT-01 to ATT-04, AUD-01, AUD-05 |
| P-11 Ticket detail for customers   | TKT-02, TKT-04, TKT-09, TKT-10, MSG-01, MSG-02, MSG-03, MSG-05, MSG-06, ATT-01 to ATT-04, AUD-05   |
| P-12 Create ticket                 | TKT-01, TKT-02, ATT-01, ATT-02                                                                     |
| P-13 Members                       | ORG-07, ORG-08, ORG-09, AUD-02                                                                     |
| P-14 Invitations                   | ORG-05, ORG-06, ORG-10, AUD-02                                                                     |
| P-15 Organisation settings         | None. See §11.3.                                                                                   |
| P-16 Dashboard                     | DASH-01, DASH-02, DASH-03                                                                          |
| P-17 Audit log                     | AUD-02, AUD-03, AUD-04, AUD-05                                                                     |
| P-18 Notifications panel           | NOT-01, NOT-02, NOT-03, NOT-04, MSG-06                                                             |
| P-19 Profile and account           | AUTH-02, AUTH-04, AUTH-05, AUTH-08                                                                 |
| P-20 Account deletion confirmation | AUTH-08, ORG-09                                                                                    |
| P-21 Not found and no access       | AUTH-06, ORG-08                                                                                    |
| P-22 Error and session expired     | AUTH-06                                                                                            |
| P-23 Access denied for role        | AUD-05                                                                                             |

### 11.2 Requirement to screen

| Requirement | Screens                | Requirement | Screens                |
| ----------- | ---------------------- | ----------- | ---------------------- |
| AUTH-01     | P-01, P-02             | AUTH-02     | P-19                   |
| AUTH-03     | P-04, P-05             | AUTH-04     | P-02, P-19             |
| AUTH-05     | P-19                   | AUTH-06     | P-01, P-21, P-22       |
| AUTH-07     | P-02, P-03, P-06       | AUTH-08     | P-19, P-20             |
| ORG-01      | P-07                   | ORG-02      | P-07                   |
| ORG-03      | P-07                   | ORG-04      | None; invariant        |
| ORG-05      | P-06, P-14             | ORG-06      | P-06, P-14             |
| ORG-07      | P-13                   | ORG-08      | P-13, P-21             |
| ORG-09      | P-13, P-20             | ORG-10      | P-06, P-12, P-14       |
| TKT-01      | P-12                   | TKT-02      | P-10, P-11, P-12       |
| TKT-03      | P-08, P-10             | TKT-04      | P-09, P-11             |
| TKT-05      | P-10                   | TKT-06      | P-10                   |
| TKT-07      | P-08                   | TKT-08      | P-08, P-09             |
| TKT-09      | P-10, P-11             | TKT-10      | P-10, P-11             |
| MSG-01      | P-10, P-11             | MSG-02      | P-10, P-11             |
| MSG-03      | P-10, P-11             | MSG-04      | P-10                   |
| MSG-05      | P-10, P-11             | MSG-06      | P-11, P-18             |
| ATT-01      | P-10, P-11, P-12       | ATT-02      | P-10, P-11, P-12       |
| ATT-03      | P-10, P-11             | ATT-04      | P-10, P-11             |
| NOT-01      | P-18                   | NOT-02      | P-18                   |
| NOT-03      | P-18                   | NOT-04      | P-18                   |
| AUD-01      | P-10, P-11             | AUD-02      | P-13, P-14, P-17, P-20 |
| AUD-03      | P-17                   | AUD-04      | P-17                   |
| AUD-05      | P-10, P-11, P-17, P-23 | AUD-06      | None; write path       |
| DASH-01     | P-16                   | DASH-02     | P-16                   |
| DASH-03     | P-16                   | —           | —                      |

### 11.3 Coverage result

- **Requirements with no screen:** ORG-04 and AUD-06. ORG-04 is enforced by the `/o/[orgSlug]` route structure and the membership lookup; AUD-06 is the sequencing rule delivered with S-07. Neither should gain a screen.
- **Screens with no requirement:** P-15 is the only one. SPEC §4.1 defines the route and the capability matrix grants "manage organisation settings", but no PRD §7 requirement names what is managed. Either the PRD gains a requirement for organisation identity, or the route and its capability are removed. Until then, P-15 should be name and slug only, with no deletion, billing or ownership controls.
- **Cross-cutting screens:** P-21, P-22 and P-23 carry no feature requirement beyond AUTH-06 and AUD-05; AUTH-06 is also enforced on every protected route. They exist because permission and failure states are designed outcomes, and they should be reviewed as one family.
- **Unplaced flows:** P-04 and P-05 are not named by any slice; §12 explains the inferred placement.

## 12. Slice mapping

This maps [ROADMAP §4](ROADMAP.md#4-slice-catalogue) slices to the screens they deliver. It does not reorder or rescope a slice.

| Slice | Screens delivered                                          | Note                                                                                            |
| ----- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| S-00  | P-01, P-02, P-03, P-07, P-08, P-21, P-22                   | Sign-in, registration, first organisation and the empty staff list are the walking skeleton.    |
| S-01  | P-07, P-08, P-21                                           | Adds switching and the no-membership outcome; no new screen.                                    |
| S-02  | P-01, P-02, P-03, P-04, P-05, P-06, P-14                   | Invitation acceptance and password reset; Auth SMTP is the gate for both.                       |
| S-03  | P-09, P-11, P-12                                           | Customer creates a ticket and lands on its detail.                                              |
| S-04  | P-08, P-09                                                 | Staff inbox with filters, search and pagination; the customer list is exercised for visibility. |
| S-05  | P-10, P-11                                                 | Conversation and internal notes.                                                                |
| S-06  | P-08, P-10                                                 | Assignment from the inbox and the detail context rail.                                          |
| S-07  | P-10, P-11                                                 | Status transitions including reopen; the customer reply path is exercised too.                  |
| S-08  | P-10, P-11, P-12                                           | Attachments on creation, replies and internal notes.                                            |
| S-09  | P-10, P-11, P-18                                           | Notification triggers and the panel.                                                            |
| S-10  | P-10, P-11, P-17                                           | Full ticket history for staff, reduced history for customers, organisation log for owners.      |
| S-11  | P-13, P-19, P-20, P-21                                     | Account deletion, plus the membership list that shows a deleted member.                         |
| S-12  | P-01, P-02, P-08, P-09, P-10, P-11, P-12, P-13, P-14, P-16 | Dashboard, plus the five accessibility flows named in PRD §11.                                  |
| S-13  | All screens                                                | Deployment, seeded demo data and the scripted demo path; no new product screen.                 |

One gap remains. P-15 is delivered by no slice, consistent with its missing requirement; it needs either a PRD requirement for organisation identity or removal of the route and its capability.
