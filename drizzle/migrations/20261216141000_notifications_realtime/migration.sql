-- S-09 notifications: the authenticated read path (P-20, SPEC §8.9), the
-- fan-out writer (P-4, SPEC §6.5/§13), the shared ticket-visibility predicate
-- (P-8) and the Realtime publication/private-channel authorization (SPEC §13).
--
-- No notifications column, index or constraint changes. The existing
-- tcktr_app policies notifications_select/notifications_update are untouched,
-- and no INSERT policy or authenticated UPDATE grant is added.

-- P-8: one implementation of ticket visibility for an explicit user. The
-- caller-resolving can_view_ticket(p_ticket_id) remains the wrapper with its
-- unchanged signature and grants; the two-argument helper is internal only
-- (P-4 recipient filtering), so it is revoked from every API role.
create or replace function private.user_can_view_ticket(
  p_user_id uuid,
  p_ticket_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tickets t
    join public.memberships m
      on m.organization_id = t.organization_id
     and m.user_id = p_user_id
    where t.id = p_ticket_id
      and m.status = 'active'
      and (
        m.role in ('owner', 'admin', 'agent')
        or (m.role = 'customer' and t.customer_user_id = p_user_id)
      )
  );
$$;

revoke all on function private.user_can_view_ticket(uuid, uuid)
  from public, anon, authenticated, service_role, tcktr_app;

create or replace function private.can_view_ticket(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.user_can_view_ticket(private.current_user_id(), p_ticket_id);
$$;

-- P-20: read-time access check for one notification row. Resolves the caller
-- internally; true only for the row's recipient while they hold an active
-- membership and may view the row's ticket (the NULL ticket branch is
-- explicit). Mirrors the tcktr_app notifications_select policy exactly.
create or replace function private.can_read_notification(
  p_notification_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.notifications n
    where n.id = p_notification_id
      and n.recipient_user_id = private.current_user_id()
      and (
        private.is_active_staff(n.organization_id)
        or private.is_active_customer(n.organization_id)
      )
      and (
        n.ticket_id is null
        or private.can_view_ticket(n.ticket_id)
      )
  );
$$;

revoke all on function private.can_read_notification(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.can_read_notification(uuid)
  to tcktr_app, authenticated;

-- P-4: notification fan-out. The actor is resolved from the request claims,
-- never passed in; kind, actor role and event-on-ticket are validated before
-- the matrix derives recipients, and every recipient is filtered through the
-- same active-membership + ticket-visibility predicate as the read path.
-- Idempotent per (event, recipient, kind) via the deterministic id.
create or replace function private.enqueue_notifications(
  p_ticket_id uuid,
  p_kind text,
  p_event_id uuid
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_ticket public.tickets%rowtype;
  v_inserted integer;
begin
  v_actor := private.current_user_id();
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  select * into v_ticket from public.tickets t where t.id = p_ticket_id;
  if not found then
    raise exception 'ticket not found' using errcode = '23503';
  end if;

  if not private.can_view_ticket(p_ticket_id) then
    raise exception 'actor may not enqueue notifications for this ticket'
      using errcode = '42501';
  end if;

  if p_kind is null or p_kind not in (
    'ticket.assigned',
    'ticket.reply_public_customer',
    'ticket.reply_public_staff',
    'ticket.status_changed'
  ) then
    raise exception 'unknown notification kind' using errcode = '22023';
  end if;

  if p_kind = 'ticket.reply_public_customer' then
    if v_ticket.customer_user_id is distinct from v_actor
       or not private.is_active_customer(v_ticket.organization_id) then
      raise exception 'only the active ticket customer may enqueue a customer reply notification'
        using errcode = '42501';
    end if;
  elsif not private.is_active_staff(v_ticket.organization_id) then
    raise exception 'only active staff may enqueue this notification kind'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.audit_events e
    where e.id = p_event_id
      and e.ticket_id = p_ticket_id
  ) and not exists (
    select 1
    from public.messages m
    where m.id = p_event_id
      and m.ticket_id = p_ticket_id
  ) then
    raise exception 'notification event does not belong to the ticket'
      using errcode = '23514';
  end if;

  insert into public.notifications (
    id,
    recipient_user_id,
    organization_id,
    ticket_id,
    type,
    payload
  )
  select
    md5(p_event_id::text || ':' || c.recipient_user_id::text || ':' || p_kind)::uuid,
    c.recipient_user_id,
    v_ticket.organization_id,
    v_ticket.id,
    p_kind,
    jsonb_build_object('ticketId', v_ticket.id, 'eventId', p_event_id)
  from (
    -- ticket.assigned: the new assignee, never the actor.
    select v_ticket.assignee_user_id as recipient_user_id
    where p_kind = 'ticket.assigned'
      and v_ticket.assignee_user_id is not null
      and v_ticket.assignee_user_id <> v_actor
    union
    -- ticket.reply_public_customer: the current assignee ...
    select v_ticket.assignee_user_id
    where p_kind = 'ticket.reply_public_customer'
      and v_ticket.assignee_user_id is not null
    union
    -- ... or every active staff member when the ticket is unassigned.
    select m.user_id
    from public.memberships m
    where p_kind = 'ticket.reply_public_customer'
      and v_ticket.assignee_user_id is null
      and m.organization_id = v_ticket.organization_id
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'agent')
    union
    -- ticket.reply_public_staff: the ticket customer.
    select v_ticket.customer_user_id
    where p_kind = 'ticket.reply_public_staff'
      and v_ticket.customer_user_id is not null
    union
    -- ticket.status_changed: the customer ...
    select v_ticket.customer_user_id
    where p_kind = 'ticket.status_changed'
      and v_ticket.customer_user_id is not null
    union
    -- ... plus the assignee when it is not the actor.
    select v_ticket.assignee_user_id
    where p_kind = 'ticket.status_changed'
      and v_ticket.assignee_user_id is not null
      and v_ticket.assignee_user_id <> v_actor
  ) c
  where private.user_can_view_ticket(c.recipient_user_id, v_ticket.id)
  on conflict (id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function private.enqueue_notifications(uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.enqueue_notifications(uuid, text, uuid)
  to tcktr_app;

-- Authenticated read path (SPEC §8.9): the only authenticated notification
-- policy is SELECT, and the only authenticated table grant is SELECT.
drop policy if exists notifications_select_authenticated
  on public.notifications;
create policy notifications_select_authenticated on public.notifications
  for select to authenticated
  using ((select private.can_read_notification(id)));

grant select on table public.notifications to authenticated;

-- Realtime (SPEC §13): publish notifications. The publication exists on the
-- local and hosted stacks; re-running must not duplicate the membership.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end
$$;

-- Private channels for postgres_changes need a read policy on
-- realtime.messages (Spike C, docs/spikes/C.md). Realtime authorizes a private
-- channel join by inserting rolled-back probe rows with extension 'broadcast'
-- and 'presence' and requiring SELECT on the broadcast probe; a
-- postgres_changes subscription has no message extension of its own, so the
-- policy must cover broadcast (a postgres_changes-only predicate denies the
-- join). This grants read of broadcast messages only, with no INSERT policy,
-- so authenticated cannot publish to any channel, and presence read is not
-- granted because the app uses none. Postgres Changes delivery is still
-- authorized per event by the notifications SELECT policy above; the topic is
-- client-chosen, so a topic predicate would add no protection.
drop policy if exists realtime_messages_select_authenticated
  on realtime.messages;
create policy realtime_messages_select_authenticated on realtime.messages
  for select to authenticated
  using (extension = 'broadcast');
