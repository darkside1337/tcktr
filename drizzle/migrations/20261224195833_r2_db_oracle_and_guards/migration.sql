-- R2 DB fixes (append-only).
--
-- M1: collapse enqueue_notifications missing-ticket / inaccessible-ticket
-- branches into the same 42501 so a missing ticket does not oracle its
-- existence. Everything else (signature, checks, deterministic id, payload,
-- ON CONFLICT, volatility, SECURITY DEFINER, search_path, ACLs) is unchanged
-- from 20261216153000_notifications_hardening.
--
-- DB-01: remove default EXECUTE on future private functions from PUBLIC and
-- tcktr_app; explicit grants remain the only path.
--
-- DB-02: reject a missing caller profile in create_organization with a
-- deliberate profile_not_found (P0002) before the memberships FK.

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
  if not found or not private.can_view_ticket(p_ticket_id) then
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

-- DB-01: future private functions must not inherit execute by default.
alter default privileges for role postgres in schema private
  revoke execute on functions from public;
alter default privileges for role postgres in schema private
  revoke execute on functions from tcktr_app;

-- DB-02: missing caller profile is a deliberate P0002, not a raw FK 23503.
create or replace function private.create_organization(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_organization_id uuid;
  v_name text;
  v_slug text;
  v_profile_deleted boolean;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  -- Lock order: caller profile row first, then organisation/slug/membership writes.
  select p.is_deleted
    into v_profile_deleted
    from public.profiles p
   where p.id = v_user_id
   for update;
  if not found then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;
  if v_profile_deleted then
    raise exception 'profile_deleted' using errcode = '42501';
  end if;
  v_name := btrim(p_name);
  v_slug := btrim(p_slug);
  if v_name is null or v_name = '' then
    raise exception 'organization name is required' using errcode = '22023';
  end if;
  if v_slug is null or v_slug = '' then
    raise exception 'organization slug is required' using errcode = '22023';
  end if;

  insert into public.organizations (name, slug)
  values (v_name, v_slug)
  returning id into v_organization_id;

  insert into public.organization_slugs (slug, organization_id)
  values (v_slug, v_organization_id);

  insert into public.memberships (organization_id, user_id, role, status)
  values (v_organization_id, v_user_id, 'owner', 'active');

  insert into public.audit_events (
    organization_id, actor_user_id, actor_type, entity_type, entity_id, event_type, payload
  )
  values (
    v_organization_id,
    v_user_id,
    'user',
    'organization',
    v_organization_id,
    'organization.created',
    jsonb_build_object('name', v_name, 'slug', v_slug)
  );

  return v_organization_id;
end;
$$;

revoke all on function private.create_organization(text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.create_organization(text, text) to tcktr_app;
