-- Ponytail audit finding 2: close standalone resolved_at, closed_at and version
-- writes by customers. Staff status/priority changes and versioned assignment
-- remain allowed; trusted null-claims migrations keep their early return.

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

  -- No-op update: neither status nor priority changed. Ownership is immutable;
  -- only active staff may move lifecycle/version columns here, and a no-op
  -- version advance is reserved for assignment (assignee change + version + 1).
  if new.status is not distinct from old.status
     and new.priority is not distinct from old.priority then
    if new.organization_id is distinct from old.organization_id
       or new.customer_user_id is distinct from old.customer_user_id then
      raise exception 'ticket organization and customer are immutable on a no-op update'
        using errcode = '23514';
    end if;

    if new.version is distinct from old.version
       or new.resolved_at is distinct from old.resolved_at
       or new.closed_at is distinct from old.closed_at then
      if not private.is_active_staff(old.organization_id) then
        raise exception 'only active staff may change ticket version, resolution or closure on a no-op update'
          using errcode = '42501';
      end if;

      if new.version is distinct from old.version
         and not (
           new.assignee_user_id is distinct from old.assignee_user_id
           and new.version is not distinct from old.version + 1
         ) then
        raise exception 'ticket version is immutable on a no-op update'
          using errcode = '23514';
      end if;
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

drop trigger if exists tickets_enforce_status_transitions on public.tickets;

create trigger tickets_enforce_status_transitions
  before insert or update of status, priority, resolved_at, closed_at, version
  on public.tickets
  for each row execute function private.enforce_ticket_status_transitions();
