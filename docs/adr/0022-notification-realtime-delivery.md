---
id: ADR-0022
title: Notification Realtime delivery
status: Accepted
date: 2026-12-16
deciders: project owner
supersedes: none
affects: [SPEC §6.5, SPEC §8.9, SPEC §13, SPEC §18, SPEC §20]
---

## Context

ADR-0009 decided that notification rows persist in the same transaction as
the event that creates them and that Realtime is only a signal whose data the
client re-reads under RLS. S-09 had to build that decision: choose the Realtime
mechanism, decide who writes the rows, authorize the `authenticated` read path
(notifications is the one domain table a raw user JWT can reach), and scope a
private channel. Spike C's Realtime half ran locally; R1 reviewed the
authenticated policy, P-4, P-8 and P-20.

## Options considered

- **Broadcast via `realtime.send()`** from the application. Rejected: it needs
  a broadcast producer and a SPEC change, and ADR-0009's signal is the row
  itself.
- **TypeScript fan-out inserting notification rows.** Rejected: `tcktr_app`
  has no `INSERT` grant, and a caller-supplied actor would be an
  authorization oracle. The SQL definer resolves the actor from the claims.
- **A public Realtime channel.** It needs no `realtime.messages` policy, but a
  private per-user channel keeps broadcast and presence closed and confines
  joins and stored-broadcast replays to the caller's own topic family.
- **Postgres Changes on `public.notifications`** (chosen): the row insert is
  the signal, and delivery is authorized per event by the notifications
  `SELECT` policy.

## Decision

1. **Delivery.** Postgres Changes on `public.notifications`, added to the
   `supabase_realtime` publication. The client subscribes on a private
   per-user topic (`notifications-<user id>-<instance id>`) filtered by
   `recipient_user_id=eq.<user id>`. Every event is a refresh signal: the
   client re-queries under RLS and never renders the event data. The observed
   event carries the notification row (ids, `type`, the `{ticketId, eventId}`
   payload and timestamps, never a message body or internal-note text).
2. **Writer.** P-4 `private.enqueue_notifications(p_ticket_id, p_kind,
p_event_id)`, a `SECURITY DEFINER` function called inside the triggering
   mutation's transaction. It resolves the actor from
   `private.current_user_id()`, validates the kind vocabulary, the actor's
   role and the event-to-kind binding (reply kinds need a same-ticket `public`
   message authored by the actor; assignment/status need the matching
   same-ticket audit event type), derives recipients from the SPEC §13 matrix,
   re-filters each through active membership plus ticket visibility, and
   writes deterministic ids `md5(eventId:recipient:kind)::uuid` with payload
   `{ticketId, eventId}` under `ON CONFLICT DO NOTHING`.
3. **Read path.** `authenticated` holds exactly `SELECT` on `notifications`
   through `notifications_select_authenticated` using P-20
   `private.can_read_notification(id)`. The existing `tcktr_app` `SELECT` and
   `UPDATE` policies are untouched and there is no authenticated `INSERT` or
   `UPDATE`; mark-read runs as `tcktr_app` through the existing `UPDATE`
   policy.
4. **Channel authorization.** One `realtime.messages` `SELECT` policy for
   `authenticated`: `extension = 'broadcast' AND starts_with(topic,
'notifications-' || (select auth.uid())::text || '-')`. There is no `INSERT`
   policy (authenticated cannot publish) and no presence policy.
5. **Recorded limits.**
   - Revocation lag: channel permissions are computed at join and cached, so
     a removed member may keep receiving signals until JWT expiry (~15 min).
     Database reads re-revoke immediately; only notification delivery lags.
   - A reinstated member sees their historical notifications again under
     current-state RLS.
   - Mark-all is organisation-scoped while the unread count and the panel list
     are user-global.
   - A priority change writes no notification, an internal note notifies
     nobody, and a reply that reopens a ticket writes one reply notification
     (status fan-out runs only from an explicit status mutation).
   - Realtime evidence is local only (Spike C's Realtime half,
     [docs/spikes/C.md](../spikes/C.md)); hosted Realtime is unclaimed.

## Consequences

- Notifications survive Realtime outages: the bell reads the persisted count
  and list, and Realtime only makes them fresher.
- The private-channel policy grants broadcast read on the caller's own topic
  prefix. The client can therefore join any topic under its own prefix and
  replay stored broadcast messages there. The app publishes no broadcasts
  today; a future broadcast producer must treat those topics as non-sensitive
  or add a narrower policy (R1 F1).
- The `realtime.messages` policy is asserted in the §18 gate and its snapshot,
  so a widened qual, an extra policy or a dropped policy fails the gate.
- Hosted ownership assumptions (the migration role can alter the publication
  and create a policy on `supabase_realtime_admin`'s table) remain A2/hosted
  verification, not claimed.
- Reversing delivery, fan-out or read authorization together requires a
  superseding ADR.

## References

[ADR-0009](0009-notification-delivery.md), [ADR-0007](0007-privileged-operations-and-audit.md), [ADR-0010](0010-rls-identity-helper.md), [SPEC §6.5, §8.9, §13, §18, §20; PRD OD-09, OD-11, D-06](../SPEC.md), [docs/spikes/C.md](../spikes/C.md), [S-09 plan](../plans/S-09.md)
