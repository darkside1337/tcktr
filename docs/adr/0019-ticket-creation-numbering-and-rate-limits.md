---
id: ADR-0019
title: Ticket creation, numbering and rate limits
status: Accepted
date: 2026-12-12
deciders: project owner
supersedes: none
affects: [SPEC §6.5, §8.5, §8.6, §8.8, §9, §19]
---

## Context

Creating a ticket needs four things that ordinary request-scoped RLS cannot
provide together. The per-organisation ticket number must be allocated
atomically, with no duplicate and no gap, and the counter must roll back when
the transaction fails. A customer must not be able to move
`organizations.next_ticket_number`: `organizations_update` allows only an
active admin or owner, and a write path that moved the counter itself could
also be forgotten by a future caller. A retried submission must return the
original ticket rather than create a second row. New tickets per user must be
capped, and the cap must hold across serverless instances.

The rate-limit work also closes the S-02 deferral: invitation creation and
resend need the same persistent limiter, counted per user.

## Options considered

- **Allocate with `SELECT max(number) + 1`.** Two concurrent creates read the
  same maximum, so they race to the same number. Rejected.
- **One PostgreSQL sequence per organisation.** Requires DDL per organisation
  and leaves gaps when a transaction rolls back, which contradicts the
  no-gap exit test. Rejected.
- **Move the counter from the mutation or through a service role.** The
  mutation cannot update `organizations` as a customer, and a service-role
  path or a widened `organizations_update` is a privilege breach. Rejected.
- **An in-memory rate limiter.** It resets per serverless instance and is not
  shared between instances. Rejected.
- **A structural trigger plus a private counter and definer.** Chosen.

## Decision

`private.assign_ticket_number()` is a `BEFORE INSERT` trigger on `tickets`,
registered as SPEC §6.5 P-12. It is `SECURITY DEFINER`, owned by `postgres`,
with pinned `search_path = ''`, no user-id argument, `REVOKE ALL` from
`PUBLIC`, `anon`, `authenticated` and `service_role`, and `EXECUTE` only to
`tcktr_app`. When a request user is present it first checks that
`customer_user_id` is the caller and an active customer, raising `42501`
otherwise, before touching the organisation row, so a foreign organisation is
never locked or probed; only the migration/fixture path with no request user
skips that check. It assigns only when `NEW.number IS NULL`, locking the
organisation row and reading `next_ticket_number`; an explicitly supplied
number reconciles the counter with
`next_ticket_number = greatest(next_ticket_number, number + 1)`, so fixtures
need no separate counter update. The counter moves inside the insert
transaction and rolls back with it. The trigger is not user-callable outside
the trigger.

Ticket creation looks up a replay by `(organization_id, customer_user_id,
idempotency_key)` through RLS **before** the limiter and before allocation, so
a replay consumes no number and no rate-limit slot. The unique
`tickets_idempotency_idx` remains the backstop; only a `23505` on that
constraint re-reads and returns the winner, and a number collision is never
mapped to replay. The initial `public` message stores the same idempotency
key, and exactly one `ticket.created` event is written with
`entity_type = 'ticket'`, `entity_id` and `ticket_id` set to the ticket id,
`actor_type = 'user'`, the current user as actor and payload
`{number, status: "open"}`. Creation writes no notification row; the §13
matrix has no creation event.

`private.rate_limit_counters` holds `(user_id, bucket, window_start)` with a
primary key over all three, count `> 0`, RLS enabled and forced, no policies
and no grants. `private.consume_rate_limit(p_bucket text, p_limit integer,
p_window_seconds integer)` is `VOLATILE`, `SECURITY DEFINER`, owned by
`postgres`, with pinned `search_path = ''`, no user-id argument, `REVOKE ALL`
from `PUBLIC`, `anon`, `authenticated` and `service_role`, and `EXECUTE` only
to `tcktr_app`, registered as SPEC §6.5 P-13. It resolves the caller with
`private.current_user_id()`, keys the counter by current user plus bucket,
prunes only windows before the current one, increments atomically and returns
the whole seconds to the window end (minimum 1) when the limit is exceeded.
The limits are constants in `lib/rate-limit`: 10 tickets per user per hour and
20 invitations per user per hour, fixed one-hour windows, and invitation
creation and resend consume the same invitation bucket.

## Consequences

- The drift gate gains two functions, two routine `EXECUTE` grants and one
  trigger, with no public table, policy or index change. The private counter
  table is gate-covered for existence, owner, RLS/FORCE, primary key, zero
  policies and no grants, and the gate selftest mutates it.
- The trigger's active-caller guard runs before the organisation update, so a
  caller submitting for another customer gets `42501` without locking or
  probing that organisation.
- Explicit-number inserts reconcile the counter, which keeps fixtures honest;
  the `seedTicket` counter update remains as belt-and-braces.
- The limiter is per user across organisations, not per organisation: hitting
  the ticket limit in one organisation also blocks ticket creation in another
  for the rest of the window. That is the intended reading of a per-user cap.
- The window is fixed, not sliding, so a burst across a window boundary can
  briefly exceed the nominal rate. Retry copy is rounded up to whole minutes
  by one shared formatter.
- Thresholds change in code, never through client input; the counter is
  private and no API role holds a table privilege on it.

## References

[SPEC §6.5, §8.5, §8.6, §8.8, §9, §19](../SPEC.md);
[ADR-0007](0007-privileged-operations-and-audit.md);
[ADR-0018](0018-invitation-preview-and-acceptance.md);
[ROADMAP S-03](../ROADMAP.md); [S-03 plan §A, §B, §J](../plans/S-03.md)
