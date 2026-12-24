-- R5 DB hardening (append-only).
--
-- 1. Ticket membership-role validation now locks the validated membership rows
--    FOR SHARE so P-23/P-7 membership transitions serialize with assignment
--    instead of racing past it. The trigger also fires on status changes so a
--    closed ticket cannot be reopened while assigned to an inactive member,
--    without taking the assignee lock on ordinary non-closed transitions.
-- 2. private.lock_membership_for_assignment gives ticket assignment the same
--    membership row lock before the ticket lock, matching the global order
--    profile -> membership -> ticket -> counter.
-- 3. accept_invitation rejects reactivating a removed member as a customer
--    when any ticket (including closed) is assigned to them.
-- 4. Ticket status changes reject non-staff lifecycle timestamp writes while
--    keeping the normal null-clearing customer reopen.
-- 5. notifications UPDATE is narrowed from the whole table to read_at only.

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
  v_check_assignee boolean;
  v_assignee_role text;
  v_assignee_status text;
begin
  v_check_customer := tg_op = 'INSERT';
  v_check_assignee := tg_op = 'INSERT' and new.assignee_user_id is not null;
  if tg_op = 'UPDATE' then
    v_check_customer := new.customer_user_id is distinct from old.customer_user_id;
    v_check_assignee :=
      new.organization_id is distinct from old.organization_id
      or new.customer_user_id is distinct from old.customer_user_id
      or new.assignee_user_id is distinct from old.assignee_user_id
      or (old.status = 'closed' and new.status is distinct from 'closed');
  end if;

  if v_check_customer then
    select m.role, m.status
      into v_customer_role, v_customer_status
      from public.memberships m
     where m.organization_id = new.organization_id
       and m.user_id = new.customer_user_id
     for share of m;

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

  if v_check_assignee and new.assignee_user_id is not null then
    select m.role, m.status
      into v_assignee_role, v_assignee_status
      from public.memberships m
     where m.organization_id = new.organization_id
       and m.user_id = new.assignee_user_id
     for share of m;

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

drop trigger if exists tickets_enforce_membership_roles on public.tickets;

create trigger tickets_enforce_membership_roles
  before insert or update of organization_id, customer_user_id, assignee_user_id, status
  on public.tickets
  for each row execute function private.enforce_ticket_membership_roles();

create function private.lock_membership_for_assignment(
  p_organization_id uuid,
  p_member_id uuid
)
returns table (
  role text,
  status text,
  display_name text,
  is_deleted boolean
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null or not private.is_active_staff(p_organization_id) then
    return;
  end if;

  return query
    select m.role, m.status, p.display_name, p.is_deleted
      from public.memberships m
      left join public.profiles p on p.id = m.user_id
     where m.organization_id = p_organization_id
       and m.user_id = p_member_id
     limit 1
       for share of m;
end;
$$;

revoke all on function private.lock_membership_for_assignment(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.lock_membership_for_assignment(uuid, uuid)
  to tcktr_app;

create or replace function private.accept_invitation(p_token_hash text)
returns table (
  organization_id uuid,
  organization_slug text,
  organization_name text,
  role text,
  membership_id uuid,
  reactivated boolean
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_invitation public.invitations%rowtype;
  v_email text;
  v_email_confirmed_at timestamptz;
  v_membership_id uuid;
  v_membership_role text;
  v_membership_status text;
  v_reactivated boolean := false;
  v_profile_deleted boolean;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  -- Lock order: caller profile row first, then invitation/membership row locks.
  select p.is_deleted
    into v_profile_deleted
    from public.profiles p
   where p.id = v_user_id
   for update;
  if found and v_profile_deleted then
    raise exception 'profile_deleted' using errcode = '42501';
  end if;

  -- Lock the invitation row only, before reading identity or state.
  select *
    into v_invitation
    from public.invitations i
   where i.token_hash = p_token_hash
   for update;

  if not found then
    raise exception 'invitation_not_found' using errcode = 'P0002';
  end if;

  -- The verified address comes from Auth, never from user metadata or claims.
  select u.email, u.email_confirmed_at
    into v_email, v_email_confirmed_at
    from auth.users u
   where u.id = v_user_id;

  if not found or v_email is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  if v_email_confirmed_at is null then
    raise exception 'email_not_verified' using errcode = '42501';
  end if;
  if lower(v_email) <> v_invitation.email then
    raise exception 'email_mismatch' using errcode = '42501';
  end if;

  if v_invitation.accepted_at is not null then
    raise exception 'invitation_already_accepted' using errcode = '23514';
  end if;
  if v_invitation.revoked_at is not null then
    raise exception 'invitation_revoked' using errcode = '23514';
  end if;
  if v_invitation.expires_at <= now() then
    raise exception 'invitation_expired' using errcode = '23514';
  end if;

  select m.id, m.role, m.status
    into v_membership_id, v_membership_role, v_membership_status
    from public.memberships m
   where m.organization_id = v_invitation.organization_id
     and m.user_id = v_user_id
   for update;

  if not found then
    insert into public.memberships (organization_id, user_id, role, status)
    values (
      v_invitation.organization_id,
      v_user_id,
      v_invitation.role,
      'active'
    )
    returning id into v_membership_id;
    v_reactivated := false;
  elsif v_membership_status = 'active' then
    if v_membership_role <> v_invitation.role then
      raise exception 'membership_role_conflict' using errcode = '23514';
    end if;
    v_reactivated := false;
  elsif v_membership_status = 'removed' then
    -- The later membership slice owns unassignment; until it lands, a removed
    -- member with live assignments cannot be reactivated as an assignee.
    -- A customer may not keep any assigned ticket, closed included.
    if v_invitation.role = 'customer' then
      if exists (
        select 1
          from public.tickets t
         where t.organization_id = v_invitation.organization_id
           and t.assignee_user_id = v_user_id
      ) then
        raise exception 'membership_has_assigned_tickets' using errcode = '23514';
      end if;
    else
      if exists (
        select 1
          from public.tickets t
         where t.organization_id = v_invitation.organization_id
           and t.assignee_user_id = v_user_id
           and t.status <> 'closed'
      ) then
        raise exception 'membership_has_assigned_tickets' using errcode = '23514';
      end if;
    end if;

    update public.memberships m
       set role = v_invitation.role,
           status = 'active'
     where m.id = v_membership_id
       and m.status = 'removed';
    if not found then
      raise exception 'membership_role_conflict' using errcode = '23514';
    end if;
    v_reactivated := true;
  else
    raise exception 'membership_not_active' using errcode = '42501';
  end if;

  update public.invitations i
     set accepted_at = now()
   where i.id = v_invitation.id;

  insert into public.audit_events (
    organization_id,
    actor_user_id,
    actor_type,
    entity_type,
    entity_id,
    event_type,
    payload
  )
  values (
    v_invitation.organization_id,
    v_user_id,
    'user',
    'invitation',
    v_invitation.id,
    'invitation.accepted',
    jsonb_build_object(
      'email', v_invitation.email,
      'role', v_invitation.role,
      'membershipId', v_membership_id
    )
  );

  return query
    select o.id, o.slug, o.name, v_invitation.role, v_membership_id, v_reactivated
      from public.organizations o
     where o.id = v_invitation.organization_id;
end;
$$;

revoke all on function private.accept_invitation(text)
  from public, anon, authenticated, service_role;
grant execute on function private.accept_invitation(text) to tcktr_app;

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

  if new.status is distinct from old.status
     and not private.is_active_staff(old.organization_id)
     and (
       new.resolved_at is distinct from old.resolved_at
       or new.closed_at is distinct from old.closed_at
     )
     and (new.resolved_at is not null or new.closed_at is not null) then
    raise exception 'only active staff may set resolution or closure timestamps'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_ticket_status_transitions()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_ticket_status_transitions()
  to tcktr_app;

revoke update on table public.notifications from tcktr_app;
grant update (read_at) on table public.notifications to tcktr_app;
