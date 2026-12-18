-- Ticket change-audit trigger: the "exactly one" total counts now carry the
-- same organization predicate as their match counts, so the counts are scoped
-- to the ticket's organization instead of scanning every tenant's events for
-- the transaction. Predicates only; the trigger's behaviour is unchanged.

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
       and a.organization_id = old.organization_id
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
       and a.organization_id = old.organization_id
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
