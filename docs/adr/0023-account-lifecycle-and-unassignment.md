---
id: ADR-0023
title: Account lifecycle, unassignment and account deletion ordering
status: Accepted
date: 2026-12-17
deciders: project owner
supersedes: none
affects:
  [
    SPEC §5,
    SPEC §6.5,
    SPEC §8.1,
    SPEC §8.3,
    SPEC §8.8,
    SPEC §9,
    SPEC §12,
    SPEC §18,
    SPEC §19,
  ]
---

## Context

S-11 turns the S-02 membership states into a real lifecycle (P-13) and ships
account deletion (P-20) through P-7 (`OD-05`, `OD-10`). Two invariants span
tables and systems. Suspending, removing or deleting a member must unassign
their non-`closed` tickets and record a system audit event in the same
transaction, including when a sole admin suspends themselves or P-7 deletes a
staff member. Account deletion must anonymise the retained `profiles` row and
`memberships` while removing the Supabase Auth identity, and the database
already holds a `memberships` UPDATE trigger path that any new writer must not
bypass.

## Options considered

- **Application-only unassignment and audit.** Rejected: P-7, a future write
  path or a direct status change could omit the ticket update or audit row;
  ordering against the active-staff ticket trigger would also depend on every
  caller getting the order right. A structural `BEFORE UPDATE` trigger
  enforces it for every writer.
- **Delete the Auth identity before the database change.** Rejected: if P-7
  later fails or the owner block applies, the identity is gone while the
  live profile, memberships and tickets remain. Retrying cannot recover the
  sign-in and the account is left in an inconsistent state. Running P-7 first
  makes every DB step rollback-safe and retryable.
- **Have the definer delete `auth.users`.** Rejected: PostgreSQL cannot call
  the Supabase Auth Admin API, and holding the service secret in a database
  function would move a server-only credential into SQL and widen the
  privileged surface. Identity removal stays a server-only application step
  after the database transaction commits.

## Decision

1. **Membership status side effects are structural (P-23).**
   `private.enforce_membership_status_side_effects()` runs as a `BEFORE UPDATE
OF status` trigger `memberships_apply_status_side_effects` on `memberships`
   when `OLD.status = 'active'` and `NEW.status IN
('suspended','removed','deleted_user')`. It runs while the row is still
   active, so the same transaction's active-staff actor check on the ticket
   trigger still passes for a self-suspending admin or a self-deleting staff
   member. It unassigns every non-`closed` ticket assigned to that membership's
   user in the membership's organisation (`assignee_user_id = NULL`,
   `version = version + 1`, `updated_at = now()`) and inserts one system
   `audit_events` row per unassigned ticket: `event_type = 'ticket.unassigned'`,
   `actor_type = 'system'`, `actor_user_id = NULL`, `entity_type = 'ticket'`,
   `entity_id = ticket_id = ticket.id`, payload `{from_assignee_user_id,
to_assignee_user_id: null}`. Closed tickets stay assigned. The trigger writes
   no membership event; the caller writes that org-level user event.
2. **Membership management and its audit vocabulary.** Active owners and admins
   manage active staff: role change only `admin`↔`agent` while `active`;
   suspend `active → suspended`; remove `active | suspended → removed`;
   reactivate `suspended | removed → active`; `deleted_user` is terminal; an
   active owner is never actionable. Mutations CAS on `expectedRole` /
   `expectedStatus`; a zero-row CAS raises `ConflictError("member_changed")`.
   Org-level (`ticket_id IS NULL`) user events are
   `membership.role_changed` payload `{displayName, fromRole, toRole}` and
   `membership.suspended | removed | reactivated` payload `{displayName}`. The
   event is inserted **before** the membership CAS `UPDATE` so self-suspend,
   self-remove and self-demote still satisfy `audit_events_insert`'s active
   admin/owner check; a failed CAS rolls the event back. `audit_events_insert`
   admits those four events plus admin `invitation.revoked` payload `{email,
role}`; there is no system branch.
3. **Account deletion is P-7 `private.delete_account()`.** The no-argument
   definer resolves the caller through `private.current_user_id()` and returns
   one row `(outcome text, blocking_organizations text[], previous_avatar_path
text)`. Null claims raise `28000`. An active owner is blocked with
   `outcome = 'owner_blocked'`, sorted active-owner organisation names in
   `blocking_organizations`, and no writes. A non-`closed` ticket assigned to
   the caller under a non-active membership raises `23514`
   `account_deletion_inactive_assignment` with no writes (a defensive guard for
   stale/trusted-fixture rows; P-23 and normal app paths prevent them).
   Otherwise, in one transaction it sets every non-`deleted_user` membership to
   `deleted_user` (P-23 unassigns active memberships' non-closed tickets),
   revokes pending invitations where `invited_by = caller` (`accepted_at IS
NULL AND revoked_at IS NULL`) with system `invitation.revoked` events,
   anonymises the profile (`is_deleted = true`, `display_name = 'Deleted User'`,
   `avatar_path = NULL`, `updated_at = now()`), and writes one org-level
   `membership.account_deleted` user event per changed membership with the
   caller as actor and payload `{displayName: "Deleted User"}`. `outcome =
'deleted'` and `previous_avatar_path` is returned for best-effort object
   cleanup. Retrying P-7 after success changes nothing and still returns
   `deleted` with the now-null previous path.
4. **Database first, Auth identity second.** `deleteOwnAccount` runs P-7 and
   then calls `deleteAuthUser` in the server-only `lib/auth/admin` module to
   remove `auth.users` through the Admin API. `deleteAuthUser` treats "user not
   found" as success. The action reports success only after both steps, then
   clears the server session via best-effort `signOutCurrentSession()` and
   redirects to `/login?reason=account-deleted` in a `finally` path; a sign-out
   failure still lands on P-01. If Auth deletion fails after the P-7 commit,
   the mutation throws and the action returns the failure state; a retry
   completes idempotently because P-7's steps are already in place. The secret
   key is confined to server-only `lib/storage` and `lib/auth/admin`; neither
   queries domain tables and neither is imported by client code.
5. **Definer guardrails.** P-23 and P-7 are `SECURITY DEFINER`, owned by
   `postgres`, pinned `SET search_path = ''`, take no user-id argument,
   `REVOKE ALL` from `PUBLIC`/`anon`/`authenticated`/`service_role`, and grant
   `EXECUTE` only to `tcktr_app`.

## Consequences

- Unassignment and the system `ticket.unassigned` audit rows exist for every
  membership status transition, including P-7 and self-target changes, without
  duplicating rules in each mutation. Closed-ticket assignment remains history.
- Membership and invitation audit events stay org-level (`ticket_id IS NULL`)
  and owner/admin readable; system events are written only by definers. The
  existing `membership.%` / `invitation.%` wildcards admit the new names, so
  no CHECK change is needed; P-17/S-10 must later label
  `membership.account_deleted` (known limit).
- **Cross-system retry residual:** a failed Auth deletion after the P-7
  commit leaves the profile anonymised and memberships `deleted_user` while
  the sign-in identity still exists. The database already reads as deleted and
  the next deletion retry finishes identity removal. The opposite order is
  never used, so live data cannot outlive a removed identity.
- Reactivation does not restore deleted-user identity or closed-ticket
  assignment; re-invitation acceptance remains P-3's path for removed members.
  A stale non-active assignment before deletion requires an admin to unassign
  it before P-7 will proceed.
- Reversing the trigger, P-7 transaction, audit ordering or Auth deletion
  ordering requires a superseding ADR.

## References

[ADR-0005](0005-membership-tenant-authorization.md),
[ADR-0007](0007-privileged-operations-and-audit.md),
[ADR-0010](0010-rls-identity-helper.md),
[ADR-0015](0015-organisation-chrome-is-presentation.md),
[ADR-0024](0024-private-avatars-and-avatar-downloads.md),
[SPEC §5, §6.5, §8.1, §8.3, §8.8, §9, §12, §18, §19](../SPEC.md); PRD
AUTH-08, OD-05, OD-10; FLOWS P-13, P-20, P-21; [S-11 plan](../plans/S-11.md)
