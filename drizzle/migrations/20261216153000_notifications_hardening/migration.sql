-- S-09 R1 hardening (append-only: 20261216141000_notifications_realtime is not
-- edited).
--
-- 1. P-4 binds the event to the notification kind (R1 F2): a reply kind needs a
--    same-ticket public message authored by the actor, assignment/status need
--    the matching same-ticket audit event type. Everything else (signature,
--    volatility, SECURITY DEFINER, search_path, ACLs, matrix, deterministic id,
--    payload and ON CONFLICT) is unchanged.
-- 2. The realtime.messages broadcast-read policy is scoped to the caller's own
--    notification topic (R1 F1), so a private channel join or broadcast replay
--    is confined to `notifications-<auth.uid()>-*` instead of every topic.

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

  -- Kind-bound event: an audit event of exactly this kind, or (for replies
  -- only) a public message on the ticket written by the actor. An internal
  -- note, another author's message or a mismatched audit type is rejected
  -- before any recipient is derived.
  if not exists (
    select 1
    from public.audit_events e
    where e.id = p_event_id
      and e.ticket_id = p_ticket_id
      and e.event_type = p_kind
  ) and not exists (
    select 1
    from public.messages m
    where m.id = p_event_id
      and m.ticket_id = p_ticket_id
      and p_kind in (
        'ticket.reply_public_customer',
        'ticket.reply_public_staff'
      )
      and m.visibility = 'public'
      and m.author_user_id = v_actor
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

-- Broadcast read is authorized only for the caller's own topic family. The
-- topic carries the user id, so a client cannot join or replay another user's
-- channel; presence stays unauthorized (no policy) and there is no INSERT
-- policy, so authenticated can still publish nothing.
drop policy if exists realtime_messages_select_authenticated
  on realtime.messages;
create policy realtime_messages_select_authenticated on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and starts_with(
      topic,
      'notifications-' || (select auth.uid())::text || '-'
    )
  );
