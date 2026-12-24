-- R4 DB fixes (append-only).
--
-- M1: private.accept_invitation (P-3) locked the profile and invitation rows
-- but read the membership without a lock and reactivated a removed member
-- with an unconditional UPDATE, so a concurrent admin reactivate/suspend
-- could be silently overwritten. The membership select now takes FOR UPDATE
-- (lock order profile -> invitation -> membership, matching delete_account)
-- and the removed-branch UPDATE CASes on status = 'removed', raising
-- membership_role_conflict (23514) when the row changed underneath. Body is
-- otherwise unchanged from 20261218130000_account_deletion_guards.
--
-- R4-DB: the R2 default-privilege revokes used IN SCHEMA private, which is a
-- no-op against the built-in global PUBLIC EXECUTE default: a function newly
-- created by postgres in private still had no ACL and was executable by
-- PUBLIC (and therefore authenticated/tcktr_app). Revoke globally instead;
-- explicit per-function grants remain the only path.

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
    if exists (
      select 1
        from public.tickets t
       where t.organization_id = v_invitation.organization_id
         and t.assignee_user_id = v_user_id
         and t.status <> 'closed'
    ) then
      raise exception 'membership_has_assigned_tickets' using errcode = '23514';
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

-- R4-DB: without IN SCHEMA this replaces the built-in global PUBLIC EXECUTE
-- default for postgres-created functions in every schema, private included.
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres
  revoke execute on functions from tcktr_app;
