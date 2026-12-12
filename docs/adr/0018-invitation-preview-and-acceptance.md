---
id: ADR-0018
title: Invitation preview and acceptance are separate definers
status: Accepted
date: 2026-12-12
deciders: project owner
supersedes: none
affects: [SPEC §5, §6.5, §8.4, §8.8, §19, §20]
---

## Context

P-06 is public: a visitor holding an invitation link must see the organisation,
role and invited address before they sign in or hold any membership.
`invitations` is protected by RLS, and `invitations_select` is limited to an
active owner or admin of the row's organisation, so an invitee cannot read
their own invitation through ordinary RLS. The raw token is a bearer
capability: whoever holds the link can read those invitation facts, and only
its SHA-256 hash is stored.

Acceptance has the same non-member problem and additionally writes membership
and audit rows. Combining the public read with the acceptance write would give
the preview path the write function's privileges.

## Options considered

- **Read the invitation with the service role.** Bypasses RLS for a public
  request and introduces a service-role path, which is a release blocker.
  Rejected.
- **Add an invitee `SELECT` policy on `invitations`.** The invitee has no
  membership yet, so the policy would have to trust an email or token supplied
  by the client, and it would widen the table for every future invitee.
  Rejected.
- **One combined `SECURITY DEFINER` function for preview and acceptance.** The
  public read would execute with the acceptance function's write privileges,
  and the §6.5 register could no longer describe one operation per row.
  Rejected.
- **Split the operations into two reviewed definers.** Chosen.

## Decision

Two `SECURITY DEFINER` functions owned by `postgres`, with pinned
`search_path = ''`, no user-id argument and `EXECUTE` granted only to
`tcktr_app`, registered as SPEC §6.5 P-11 and P-3:

- `private.preview_invitation(p_token_hash text)` is `STABLE`. It returns the
  invitation and organisation facts for the hashed token only; an unknown
  token returns zero rows. It never returns the raw token or the token hash
  and cannot list invitations.
- `private.accept_invitation(p_token_hash text)` is `VOLATILE`. It locks the
  invitation row `FOR UPDATE` before any identity or state check, then reads
  `auth.users.email_confirmed_at` and the verified email directly (never user
  metadata or claims), rejects a non-matching or unconfirmed identity, checks
  expiry, revocation and single use, applies the membership matrix, rejects a
  removed membership that still has non-`closed` assigned tickets with
  `membership_has_assigned_tickets` until those tickets are unassigned, marks
  the invitation accepted and writes `invitation.accepted` in the same
  transaction.

The server generates a 256-bit raw token and stores only its SHA-256 hash. The
token travels only in the `/invite/[token]` path and, for the sign-in round
trip, the short-lived HttpOnly invite-return cookie; it never enters `next`,
the OAuth `redirectTo`, logs or JS-readable storage. No service-role path
exists.

## Consequences

- P-11 joins the §6.5 register and the drift gate; the gate snapshot gains two
  functions and two routine `EXECUTE` grants, with no table, policy, trigger or
  index change.
- A token holder can read the invitation facts for that token, including after
  expiry, revocation or acceptance, so P-06 can render the state. That is the
  intended bearer-capability exposure; the raw token is still required.
- The verified address comes from Auth, not from the invitation. Changing the
  user's email invalidates acceptance until it matches the invited address
  again.
- A removed member with live assigned tickets must be unassigned before the
  invitation can reactivate the membership.
- Revocation is deferred to Complete v1 and regeneration keeps the same email
  and role, so a pending invitation with a mistyped address or wrong role
  cannot be corrected for seven days.
- Any hosted verification of the `auth.users` read is a recorded probe; the
  functions remain `tcktr_app`-only and no invitee RLS policy is added.

## References

[SPEC §5, §6.5, §8.4, §8.8, §19, §20](../SPEC.md);
[ADR-0007](0007-privileged-operations-and-audit.md);
[ADR-0014](0014-google-only-sign-in.md); [ROADMAP S-02](../ROADMAP.md);
[S-02 plan §C.6, §D P1](../plans/S-02.md)
