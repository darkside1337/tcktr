-- Ponytail audit finding 2: tcktr_app may only update the columns the app
-- writes, and the ticket counter stays out of direct reach. Assignment changes
-- require an active staff actor.

revoke update on table public.organizations from tcktr_app;
grant update (name, slug) on table public.organizations to tcktr_app;

revoke update on table public.tickets from tcktr_app;
grant update (assignee_user_id, status, priority, resolved_at, closed_at, version, updated_at)
  on table public.tickets to tcktr_app;

-- P-17 sibling: only assign_ticket_number (nested, depth >= 2) or the trusted
-- null-claims path may change organizations.next_ticket_number.
create or replace function private.protect_organization_next_ticket_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.next_ticket_number is distinct from old.next_ticket_number then
    if private.current_user_id() is not null and pg_trigger_depth() <= 1 then
      raise exception 'organization ticket counter is maintained by ticket creation'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.protect_organization_next_ticket_number()
  from public, anon, authenticated, service_role;
grant execute on function private.protect_organization_next_ticket_number()
  to tcktr_app;

create trigger organizations_protect_next_ticket_number
  before update of next_ticket_number on public.organizations
  for each row execute function private.protect_organization_next_ticket_number();

create or replace function private.enforce_ticket_membership_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_role text;
  v_customer_status text;
  v_assignee_role text;
  v_assignee_status text;
begin
  select m.role, m.status
    into v_customer_role, v_customer_status
    from public.memberships m
   where m.organization_id = new.organization_id
     and m.user_id = new.customer_user_id;

  if v_customer_role is distinct from 'customer' then
    raise exception 'ticket customer must have the customer role' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' and v_customer_status is distinct from 'active' then
    raise exception 'ticket customer must be an active member' using errcode = '23514';
  end if;

  if private.current_user_id() is not null
     and (
       (tg_op = 'INSERT' and new.assignee_user_id is not null)
       or (tg_op = 'UPDATE' and new.assignee_user_id is distinct from old.assignee_user_id)
     )
     and not private.is_active_staff(new.organization_id) then
    raise exception 'only active staff may change ticket assignment' using errcode = '42501';
  end if;

  if new.assignee_user_id is not null then
    select m.role, m.status
      into v_assignee_role, v_assignee_status
      from public.memberships m
     where m.organization_id = new.organization_id
       and m.user_id = new.assignee_user_id;

    if v_assignee_role not in ('owner', 'admin', 'agent')
       or v_assignee_status is distinct from 'active' then
      raise exception 'ticket assignee must be an active staff member' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;
