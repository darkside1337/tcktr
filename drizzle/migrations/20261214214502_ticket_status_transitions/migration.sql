-- Ticket status transitions and priority changes: the PostgreSQL mirror of the
-- domain matrix (SPEC §6.5 P-14) and the deferred change-audit constraint
-- trigger (SPEC §6.5 P-15, ADR-0007).
--
-- Both helpers are SECURITY DEFINER, owned by postgres, pinned search_path = '',
-- take no user-id argument and grant EXECUTE only to tcktr_app. The first
-- executable statement in both is the null-claims return: the trusted postgres
-- DIRECT / migration fixture path. Empty-claims app execution still fails
-- grants/RLS and rolls back.

create or replace function private.enforce_ticket_status_transitions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.current_user_id() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status is distinct from 'open'
       or new.priority is distinct from 'normal'
       or new.version is distinct from 1 then
      raise exception 'new tickets must start open with normal priority and version 1'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- No-op update: neither status nor priority changed. Version and ownership
  -- are immutable here; updated_at may still move.
  if new.status is not distinct from old.status
     and new.priority is not distinct from old.priority then
    if new.version is distinct from old.version
       or new.organization_id is distinct from old.organization_id
       or new.customer_user_id is distinct from old.customer_user_id then
      raise exception 'ticket version, organization and customer are immutable on a no-op update'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- Either status or priority changed: version must advance and ownership is
  -- immutable. Ordered before the pair/priority/actor checks so those resolve
  -- deterministically.
  if new.version is distinct from old.version + 1
     or new.organization_id is distinct from old.organization_id
     or new.customer_user_id is distinct from old.customer_user_id then
    raise exception 'ticket status or priority change requires version + 1 and unchanged ownership'
      using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'open' and new.status = 'in_progress')
      or (old.status = 'in_progress' and new.status = 'open')
      or (old.status = 'open' and new.status = 'waiting_for_customer')
      or (old.status = 'in_progress' and new.status = 'waiting_for_customer')
      or (old.status = 'waiting_for_customer' and new.status = 'open')
      or (old.status = 'open' and new.status = 'resolved')
      or (old.status = 'in_progress' and new.status = 'resolved')
      or (old.status = 'waiting_for_customer' and new.status = 'resolved')
      or (old.status = 'resolved' and new.status = 'open')
      or (old.status = 'resolved' and new.status = 'closed')
      or (old.status = 'closed' and new.status = 'open')
    ) then
      raise exception 'ticket status transition is not allowed'
        using errcode = '23514';
    end if;
  end if;

  if new.priority is distinct from old.priority then
    if old.status = 'closed' or new.status = 'closed' then
      raise exception 'ticket priority cannot be changed while closed'
        using errcode = '23514';
    end if;
  end if;

  if new.status is distinct from old.status then
    if (old.status = 'waiting_for_customer' or old.status = 'resolved')
       and new.status = 'open' then
      if not (
        private.is_active_staff(old.organization_id)
        or (
          old.customer_user_id = private.current_user_id()
          and private.is_active_customer(old.organization_id)
        )
      ) then
        raise exception 'actor may not reopen this ticket'
          using errcode = '42501';
      end if;
    else
      if not private.is_active_staff(old.organization_id) then
        raise exception 'only active staff may change ticket status'
          using errcode = '42501';
      end if;
    end if;
  end if;

  if new.priority is distinct from old.priority then
    if not private.is_active_staff(old.organization_id) then
      raise exception 'only active staff may change ticket priority'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_ticket_status_transitions()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_ticket_status_transitions()
  to tcktr_app;

create or replace function private.enforce_ticket_change_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status_total integer;
  v_status_match integer;
  v_priority_total integer;
  v_priority_match integer;
begin
  if private.current_user_id() is null then
    return new;
  end if;

  if new.status is distinct from old.status then
    -- Count rows from this transaction by system transaction identity, never
    -- caller-supplied created_at. One status change per ticket per transaction.
    select count(*)
      into v_status_total
      from public.audit_events a
     where a.xmin = (pg_current_xact_id()::text)::xid
       and a.ticket_id = old.id
       and a.event_type = 'ticket.status_changed';
    if v_status_total <> 1 then
      raise exception 'a transaction must write exactly one status change audit event per ticket'
        using errcode = '23514';
    end if;

    select count(*)
      into v_status_match
      from public.audit_events a
     where a.xmin = (pg_current_xact_id()::text)::xid
       and a.organization_id = old.organization_id
       and a.ticket_id = old.id
       and a.actor_user_id = private.current_user_id()
       and a.actor_type = 'user'
       and a.entity_type = 'ticket'
       and a.entity_id = old.id
       and a.event_type = 'ticket.status_changed'
       and a.payload = jsonb_build_object(
         'from_status', old.status,
         'to_status', new.status
       );
    if v_status_match <> 1 then
      raise exception 'status change requires exactly one matching audit event in the same transaction'
        using errcode = '23514';
    end if;

    -- Ticket-customer identity only: no deferred membership role/status lookup.
    if old.customer_user_id = private.current_user_id()
       and (old.status = 'waiting_for_customer' or old.status = 'resolved')
       and new.status = 'open' then
      if not exists (
        select 1
          from public.messages m
         where m.xmin = (pg_current_xact_id()::text)::xid
           and m.organization_id = old.organization_id
           and m.ticket_id = old.id
           and m.author_user_id = private.current_user_id()
           and m.visibility = 'public'
      ) then
        raise exception 'customer reply reopen requires a same-transaction public message'
          using errcode = '23514';
      end if;
    end if;
  end if;

  if new.priority is distinct from old.priority then
    select count(*)
      into v_priority_total
      from public.audit_events a
     where a.xmin = (pg_current_xact_id()::text)::xid
       and a.ticket_id = old.id
       and a.event_type = 'ticket.priority_changed';
    if v_priority_total <> 1 then
      raise exception 'a transaction must write exactly one priority change audit event per ticket'
        using errcode = '23514';
    end if;

    select count(*)
      into v_priority_match
      from public.audit_events a
     where a.xmin = (pg_current_xact_id()::text)::xid
       and a.organization_id = old.organization_id
       and a.ticket_id = old.id
       and a.actor_user_id = private.current_user_id()
       and a.actor_type = 'user'
       and a.entity_type = 'ticket'
       and a.entity_id = old.id
       and a.event_type = 'ticket.priority_changed'
       and a.payload = jsonb_build_object(
         'from_priority', old.priority,
         'to_priority', new.priority
       );
    if v_priority_match <> 1 then
      raise exception 'priority change requires exactly one matching audit event in the same transaction'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_ticket_change_audit()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_ticket_change_audit()
  to tcktr_app;

create trigger tickets_enforce_status_transitions
  before insert or update of status, priority on public.tickets
  for each row execute function private.enforce_ticket_status_transitions();

create constraint trigger tickets_require_change_audit
  after update of status, priority on public.tickets
  deferrable initially deferred
  for each row
  when (
    old.status is distinct from new.status
    or old.priority is distinct from new.priority
  )
  execute function private.enforce_ticket_change_audit();
