-- Ponytail audit finding 4: the ticket customer-role guard ran on every
-- assignee update, so a historical requester whose membership later changed
-- role blocked assignment changes and P-23 unassignment on their old tickets.
-- The customer role still has to hold when a ticket is created or its
-- customer changes; otherwise the row's existing customer is left alone.

create or replace function private.enforce_ticket_membership_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_role text;
  v_customer_status text;
  v_check_customer boolean;
  v_assignee_role text;
  v_assignee_status text;
begin
  v_check_customer := tg_op = 'INSERT';
  if tg_op = 'UPDATE' then
    v_check_customer := new.customer_user_id is distinct from old.customer_user_id;
  end if;

  if v_check_customer then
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

revoke all on function private.enforce_ticket_membership_roles()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_ticket_membership_roles()
  to tcktr_app;
