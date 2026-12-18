-- Account deletion guards: reject an anonymised profile in profile
-- provisioning, organisation creation and invitation acceptance, and make
-- P-7 a true no-op on an already-deleted profile so an incomplete deletion
-- only retries the Auth identity removal.
--
-- All four functions stay SECURITY DEFINER, owned by postgres, pinned to
-- search_path = '', and executable only by tcktr_app.

-- P-1: reject a deleted profile instead of silently doing nothing.
create or replace function private.ensure_profile(p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_is_deleted boolean;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  -- Lock order: caller profile row first; no earlier row locks.
  -- Lock the caller's row so a concurrent anonymisation cannot slip between
  -- the deleted check and the insert.
  select p.is_deleted
    into v_is_deleted
    from public.profiles p
   where p.id = v_user_id
   for update;
  if found then
    if v_is_deleted then
      raise exception 'profile_deleted' using errcode = '42501';
    end if;
    return;
  end if;
  insert into public.profiles (id, display_name)
  values (v_user_id, coalesce(nullif(btrim(p_display_name), ''), 'User'))
  on conflict (id) do nothing;
end;
$$;

revoke all on function private.ensure_profile(text)
  from public, anon, authenticated, service_role;
grant execute on function private.ensure_profile(text) to tcktr_app;

-- P-2: reject a deleted profile before creating anything.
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
  if found and v_profile_deleted then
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

-- P-3: reject a deleted profile before reading or writing invitation state.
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
     and m.user_id = v_user_id;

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
     where m.id = v_membership_id;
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

-- P-7: account deletion and anonymisation (OD-10). Repeating it on an
-- already-deleted profile is a no-op: only the Auth identity removal is left.
create or replace function private.delete_account()
returns table (
  outcome text,
  blocking_organizations text[],
  previous_avatar_path text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_blocking_names text[];
  v_avatar_path text;
  v_profile_found boolean;
  v_profile_deleted boolean;
  v_membership record;
  v_invitation record;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

  -- Lock order: caller profile row first, then invitation/membership row locks.
  -- Lock the caller's profile row first: a concurrent deletion or profile
  -- change serialises here instead of racing the write below.
  select p.is_deleted, p.avatar_path
    into v_profile_deleted, v_avatar_path
    from public.profiles p
   where p.id = v_user_id
   for update;
  v_profile_found := found;

  select coalesce(array_agg(o.name order by o.name asc, o.id asc), '{}'::text[])
    into v_blocking_names
    from public.memberships m
    join public.organizations o on o.id = m.organization_id
   where m.user_id = v_user_id
     and m.role = 'owner'
     and m.status = 'active';

  if cardinality(v_blocking_names) > 0 then
    outcome := 'owner_blocked';
    blocking_organizations := v_blocking_names;
    previous_avatar_path := null;
    return next;
    return;
  end if;

  -- Defensive guard for stale/trusted-fixture assignments: P-23 only fires
  -- from active memberships, so a non-closed ticket assigned under a
  -- non-active membership would otherwise survive deletion.
  if exists (
    select 1
      from public.tickets t
      join public.memberships m
        on m.organization_id = t.organization_id
       and m.user_id = v_user_id
     where t.assignee_user_id = v_user_id
       and t.status <> 'closed'
       and m.status <> 'active'
  ) then
    raise exception 'account_deletion_inactive_assignment' using errcode = '23514';
  end if;

  if not v_profile_found then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;

  -- A retry after the anonymisation committed is a true no-op: only the Auth
  -- identity removal is left, so no writes or loops run again.
  if v_profile_deleted then
    outcome := 'deleted';
    blocking_organizations := '{}'::text[];
    previous_avatar_path := null;
    return next;
    return;
  end if;

  -- Pending invitations sent by the caller are revoked with a system event.
  for v_invitation in
    select i.id, i.organization_id, i.email, i.role
      from public.invitations i
     where i.invited_by = v_user_id
       and i.accepted_at is null
       and i.revoked_at is null
     order by i.id
     for update
  loop
    update public.invitations
       set revoked_at = now()
     where id = v_invitation.id;

    insert into public.audit_events (
      organization_id,
      ticket_id,
      actor_user_id,
      actor_type,
      entity_type,
      entity_id,
      event_type,
      payload
    )
    values (
      v_invitation.organization_id,
      null,
      null,
      'system',
      'invitation',
      v_invitation.id,
      'invitation.revoked',
      jsonb_build_object(
        'email', v_invitation.email,
        'role', v_invitation.role
      )
    );
  end loop;

  -- Every non-deleted_user membership becomes deleted_user. For active rows
  -- the P-23 trigger unassigns non-closed tickets and writes system events in
  -- this same transaction.
  for v_membership in
    select m.id, m.organization_id
      from public.memberships m
     where m.user_id = v_user_id
       and m.status <> 'deleted_user'
     order by m.organization_id, m.id
     for update
  loop
    update public.memberships
       set status = 'deleted_user'
     where id = v_membership.id;

    insert into public.audit_events (
      organization_id,
      ticket_id,
      actor_user_id,
      actor_type,
      entity_type,
      entity_id,
      event_type,
      payload
    )
    values (
      v_membership.organization_id,
      null,
      v_user_id,
      'user',
      'membership',
      v_membership.id,
      'membership.account_deleted',
      jsonb_build_object('displayName', 'Deleted User')
    );
  end loop;

  -- The predicate is the idempotency guard: an already-anonymised profile is
  -- not updated, so a retry leaves updated_at and xmin untouched.
  update public.profiles
     set is_deleted = true,
         display_name = 'Deleted User',
         avatar_path = null,
         updated_at = now()
   where id = v_user_id
     and is_deleted = false;

  outcome := 'deleted';
  blocking_organizations := '{}'::text[];
  previous_avatar_path := v_avatar_path;
  return next;
  return;
end;
$$;

revoke all on function private.delete_account()
  from public, anon, authenticated, service_role;
grant execute on function private.delete_account() to tcktr_app;
