-- Invitation security functions: the public-by-token preview (SPEC §6.5 P-11)
-- and the authoritative acceptance write (SPEC §6.5 P-3, ADR-0018).
--
-- Both are SECURITY DEFINER helpers owned by postgres with a pinned
-- search_path. `invitations_select` is owner/admin only, so an invitee cannot
-- read the facts before membership and cannot write acceptance at all.
-- `tcktr_app` is the only grantee; no service-role path exists.

-- P-11: invitation facts by bearer-token hash only -----------------------------
create or replace function private.preview_invitation(p_token_hash text)
returns table (
  invitation_id uuid,
  organization_id uuid,
  organization_name text,
  organization_slug text,
  email text,
  role text,
  expires_at timestamptz,
  accepted_at timestamptz,
  revoked_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id,
         o.id,
         o.name,
         o.slug,
         i.email,
         i.role,
         i.expires_at,
         i.accepted_at,
         i.revoked_at
    from public.invitations i
    join public.organizations o on o.id = i.organization_id
   where i.token_hash = p_token_hash;
$$;

revoke all on function private.preview_invitation(text)
  from public, anon, authenticated, service_role;
grant execute on function private.preview_invitation(text) to tcktr_app;

-- P-3: the authoritative acceptance write -------------------------------------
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
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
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
