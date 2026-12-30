-- Showcase demo identity classification, isolation guards, provisioning
-- registration and strict preflight-gated purge with storage grace state.
--
-- This migration is append-only and replaces earlier definitions of the
-- affected helpers/functions. All private helpers are SECURITY DEFINER owned
-- by postgres with search_path = ''; grants are explicit and API roles never
-- see raw auth metadata.

-- Lifecycle metadata for preflight and bounded storage reconciliation.
alter table private.demo_assignments
  add column purge_preflight_passed_at timestamptz,
  add column purge_preflight_failed_at timestamptz,
  add column purge_preflight_result jsonb not null default '{}'::jsonb,
  add column storage_reconcile_until timestamptz,
  add column storage_reconciled_at timestamptz;

-- Identity classification ----------------------------------------------------
create or replace function private.demo_identity_status(p_subject uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_app jsonb;
  v_marker_present boolean := false;
  v_valid_marker boolean := false;
  v_marker_assignment uuid;
  v_marker_persona text;
  v_map_count integer;
  v_assign private.demo_assignments%rowtype;
  v_slot_count integer;
begin
  if p_subject is null then
    return 'real';
  end if;

  select u.raw_app_meta_data
    into v_app
    from auth.users u
   where u.id = p_subject;

  if v_app is not null and jsonb_typeof(v_app) = 'object' then
    v_marker_present :=
      (v_app ? 'tcktr_demo')
      or (v_app ? 'demo_assignment_id')
      or (v_app ? 'demo_persona');
    if (v_app -> 'tcktr_demo') = 'true'::jsonb
       and jsonb_typeof(v_app -> 'demo_assignment_id') = 'string'
       and (v_app ->> 'demo_assignment_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       and jsonb_typeof(v_app -> 'demo_persona') = 'string'
       and (v_app ->> 'demo_persona') in ('customer', 'agent', 'owner') then
      v_valid_marker := true;
      v_marker_assignment := (v_app ->> 'demo_assignment_id')::uuid;
      v_marker_persona := v_app ->> 'demo_persona';
    end if;
  end if;

  select count(*)::integer
    into v_map_count
    from private.demo_assignments a
   where p_subject in (a.customer_user_id, a.agent_user_id, a.owner_user_id);

  if v_map_count = 0 then
    if v_marker_present then
      return 'orphan_demo';
    end if;
    return 'real';
  end if;

  if not v_marker_present then
    return 'legacy_demo';
  end if;
  if not v_valid_marker or v_map_count <> 1 then
    return 'mismatch_demo';
  end if;

  select *
    into v_assign
    from private.demo_assignments a
   where a.id = v_marker_assignment;
  if not found then
    return 'mismatch_demo';
  end if;

  v_slot_count := 0;
  if v_marker_persona = 'customer' and v_assign.customer_user_id = p_subject then
    v_slot_count := v_slot_count + 1;
  end if;
  if v_marker_persona = 'agent' and v_assign.agent_user_id = p_subject then
    v_slot_count := v_slot_count + 1;
  end if;
  if v_marker_persona = 'owner' and v_assign.owner_user_id = p_subject then
    v_slot_count := v_slot_count + 1;
  end if;
  if v_slot_count <> 1 then
    return 'mismatch_demo';
  end if;

  if v_assign.state = 'provisioning' then
    return 'provisioning_demo';
  end if;
  if v_assign.state = 'active' then
    if v_assign.idle_expires_at is null
       or v_assign.expires_at is null
       or v_assign.idle_expires_at <= now()
       or v_assign.expires_at <= now() then
      return 'revoked_demo';
    end if;
    return 'active_demo';
  end if;
  return 'revoked_demo';
end;
$$;

revoke all on function private.demo_identity_status(uuid)
  from public, anon, authenticated, service_role, tcktr_app;

create or replace function private.is_demo_user(p_subject uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_subject is not null
    and private.demo_identity_status(p_subject) <> 'real';
$$;

revoke all on function private.is_demo_user(uuid)
  from public, anon, authenticated, service_role, tcktr_app;

create or replace function private.is_demo_organization(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org_id is not null
    and exists (
      select 1
        from private.demo_assignments a
       where a.organization_id = p_org_id
    );
$$;

revoke all on function private.is_demo_organization(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.is_demo_organization(uuid) to tcktr_app;

create or replace function private.demo_persona_marker_valid(
  p_subject uuid,
  p_assignment_id uuid,
  p_persona text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_subject is not null
    and p_assignment_id is not null
    and p_persona in ('customer', 'agent', 'owner')
    and exists (
      select 1
        from auth.users u
       where u.id = p_subject
         and u.raw_app_meta_data is not null
         and jsonb_typeof(u.raw_app_meta_data) = 'object'
         and (u.raw_app_meta_data -> 'tcktr_demo') = 'true'::jsonb
         and u.raw_app_meta_data ->> 'demo_assignment_id' = p_assignment_id::text
         and u.raw_app_meta_data ->> 'demo_persona' = p_persona
    );
$$;

revoke all on function private.demo_persona_marker_valid(uuid, uuid, text)
  from public, anon, authenticated, service_role, tcktr_app;

create or replace function private.user_org_scope_ok(
  p_subject uuid,
  p_org_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if p_subject is null or p_org_id is null then
    return false;
  end if;
  v_status := private.demo_identity_status(p_subject);
  if v_status = 'real' then
    return not exists (
      select 1
        from private.demo_assignments a
       where a.organization_id = p_org_id
    );
  end if;
  if v_status <> 'active_demo' then
    return false;
  end if;
  return exists (
    select 1
      from private.demo_assignments a
     where a.organization_id = p_org_id
       and a.state = 'active'
       and a.idle_expires_at > now()
       and a.expires_at > now()
       and p_subject in (a.customer_user_id, a.agent_user_id, a.owner_user_id)
  );
end;
$$;

revoke all on function private.user_org_scope_ok(uuid, uuid)
  from public, anon, authenticated, service_role, tcktr_app;

create or replace function private.demo_provisioning_pair_ok(
  p_subject uuid,
  p_org_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if p_subject is null or p_org_id is null then
    return false;
  end if;
  v_status := private.demo_identity_status(p_subject);
  if v_status = 'provisioning_demo' then
    return exists (
      select 1
        from private.demo_assignments a
       where a.organization_id = p_org_id
         and a.state = 'provisioning'
         and p_subject in (a.customer_user_id, a.agent_user_id, a.owner_user_id)
    );
  end if;
  if v_status = 'active_demo' then
    return exists (
      select 1
        from private.demo_assignments a
       where a.organization_id = p_org_id
         and a.state = 'active'
         and a.idle_expires_at > now()
         and a.expires_at > now()
         and p_subject in (a.customer_user_id, a.agent_user_id, a.owner_user_id)
    );
  end if;
  return false;
end;
$$;

revoke all on function private.demo_provisioning_pair_ok(uuid, uuid)
  from public, anon, authenticated, service_role, tcktr_app;

create or replace function private.demo_current_identity()
returns table (
  status text,
  assignment_id uuid,
  organization_id uuid,
  organization_slug text,
  persona text,
  assignment_state text,
  idle_expires_at timestamptz,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_subject uuid;
  v_status text;
  v_row private.demo_assignments%rowtype;
  v_found boolean := false;
  v_persona text;
  v_slug text;
  v_app jsonb;
  v_marker_assignment uuid;
  v_marker_persona text;
begin
  v_subject := private.current_user_id();
  if v_subject is null then
    return;
  end if;
  v_status := private.demo_identity_status(v_subject);
  if v_status = 'real' then
    return query
      select 'real'::text, null::uuid, null::uuid, null::text, null::text,
             null::text, null::timestamptz, null::timestamptz;
    return;
  end if;

  select *
    into v_row
    from private.demo_assignments a
   where v_subject in (a.customer_user_id, a.agent_user_id, a.owner_user_id)
   order by a.created_at asc, a.id asc
   limit 1;
  v_found := found;

  if not v_found then
    select u.raw_app_meta_data
      into v_app
      from auth.users u
     where u.id = v_subject;
    if v_app is not null and jsonb_typeof(v_app) = 'object' then
      if (v_app -> 'tcktr_demo') = 'true'::jsonb
         and jsonb_typeof(v_app -> 'demo_assignment_id') = 'string'
         and (v_app ->> 'demo_assignment_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and (v_app ->> 'demo_persona') in ('customer', 'agent', 'owner') then
        v_marker_assignment := (v_app ->> 'demo_assignment_id')::uuid;
        v_marker_persona := v_app ->> 'demo_persona';
        select *
          into v_row
          from private.demo_assignments a
         where a.id = v_marker_assignment;
        v_found := found;
      end if;
    end if;
  end if;

  if not v_found then
    return query
      select v_status, null::uuid, null::uuid, null::text, null::text,
             null::text, null::timestamptz, null::timestamptz;
    return;
  end if;

  if v_row.customer_user_id = v_subject then
    v_persona := 'customer';
  elsif v_row.agent_user_id = v_subject then
    v_persona := 'agent';
  elsif v_row.owner_user_id = v_subject then
    v_persona := 'owner';
  else
    v_persona := coalesce(v_marker_persona, null);
  end if;

  if v_row.organization_id is not null then
    select o.slug
      into v_slug
      from public.organizations o
     where o.id = v_row.organization_id;
  end if;

  return query
    select
      v_status,
      v_row.id,
      v_row.organization_id,
      v_slug,
      v_persona,
      v_row.state,
      v_row.idle_expires_at,
      v_row.expires_at;
end;
$$;

revoke all on function private.demo_current_identity()
  from public, anon, authenticated, service_role;
grant execute on function private.demo_current_identity() to tcktr_app;

-- Read and write scope helpers -------------------------------------------------
create or replace function private.current_user_is_real()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_user_id() is not null
    and private.demo_identity_status(private.current_user_id()) = 'real';
$$;

revoke all on function private.current_user_is_real()
  from public, anon, authenticated, service_role;
grant execute on function private.current_user_is_real() to tcktr_app;

create or replace function private.current_user_can_read()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_user_id() is not null
    and private.demo_identity_status(private.current_user_id()) in ('real', 'active_demo');
$$;

revoke all on function private.current_user_can_read()
  from public, anon, authenticated, service_role;
grant execute on function private.current_user_can_read() to tcktr_app;

create or replace function private.membership_scope_visible(
  p_subject uuid,
  p_org_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if p_subject is null or p_org_id is null then
    return false;
  end if;
  v_status := private.demo_identity_status(p_subject);
  if v_status = 'real' then
    return not private.is_demo_organization(p_org_id);
  end if;
  if v_status in ('provisioning_demo', 'active_demo') then
    return private.demo_provisioning_pair_ok(p_subject, p_org_id);
  end if;
  return false;
end;
$$;

revoke all on function private.membership_scope_visible(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.membership_scope_visible(uuid, uuid) to tcktr_app;

create or replace function private.is_active_staff(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.organization_id = p_organization_id
      and m.user_id = private.current_user_id()
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'agent')
      and private.user_org_scope_ok(m.user_id, m.organization_id)
  );
$$;

create or replace function private.is_active_admin_or_owner(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.organization_id = p_organization_id
      and m.user_id = private.current_user_id()
      and m.status = 'active'
      and m.role in ('owner', 'admin')
      and private.user_org_scope_ok(m.user_id, m.organization_id)
  );
$$;

create or replace function private.is_active_customer(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.organization_id = p_organization_id
      and m.user_id = private.current_user_id()
      and m.status = 'active'
      and m.role = 'customer'
      and private.user_org_scope_ok(m.user_id, m.organization_id)
  );
$$;

create or replace function private.my_active_staff_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.memberships m
  where m.user_id = private.current_user_id()
    and m.status = 'active'
    and m.role in ('owner', 'admin', 'agent')
    and private.user_org_scope_ok(m.user_id, m.organization_id);
$$;

create or replace function private.my_active_admin_or_owner_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.memberships m
  where m.user_id = private.current_user_id()
    and m.status = 'active'
    and m.role in ('owner', 'admin')
    and private.user_org_scope_ok(m.user_id, m.organization_id);
$$;

create or replace function private.my_active_customer_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.memberships m
  where m.user_id = private.current_user_id()
    and m.status = 'active'
    and m.role = 'customer'
    and private.user_org_scope_ok(m.user_id, m.organization_id);
$$;

create or replace function private.my_customer_ticket_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id
  from public.tickets t
  where t.customer_user_id = private.current_user_id()
    and t.organization_id in (select * from private.my_active_customer_org_ids());
$$;

create or replace function private.my_real_admin_or_owner_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.memberships m
  where m.user_id = private.current_user_id()
    and m.status = 'active'
    and m.role in ('owner', 'admin')
    and private.user_org_scope_ok(m.user_id, m.organization_id)
    and not private.is_demo_organization(m.organization_id);
$$;

revoke all on function private.my_active_staff_org_ids()
  from public, anon, authenticated, service_role;
grant execute on function private.my_active_staff_org_ids() to tcktr_app;

revoke all on function private.my_active_admin_or_owner_org_ids()
  from public, anon, authenticated, service_role;
grant execute on function private.my_active_admin_or_owner_org_ids() to tcktr_app;

revoke all on function private.my_active_customer_org_ids()
  from public, anon, authenticated, service_role;
grant execute on function private.my_active_customer_org_ids() to tcktr_app;

revoke all on function private.my_customer_ticket_ids()
  from public, anon, authenticated, service_role;
grant execute on function private.my_customer_ticket_ids() to tcktr_app;

revoke all on function private.my_real_admin_or_owner_org_ids()
  from public, anon, authenticated, service_role;
grant execute on function private.my_real_admin_or_owner_org_ids() to tcktr_app;

create or replace function private.my_accessible_profile_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_user_id()
   where private.current_user_id() is not null
     and private.demo_identity_status(private.current_user_id()) in ('real', 'active_demo')
  union
  select m.user_id
    from public.memberships m
   where m.organization_id in (select * from private.my_active_staff_org_ids())
     and private.user_org_scope_ok(m.user_id, m.organization_id)
  union
  select msg.author_user_id
    from public.messages msg
    join public.tickets t
      on t.organization_id = msg.organization_id
     and t.id = msg.ticket_id
   where msg.visibility = 'public'
     and t.customer_user_id = private.current_user_id()
     and t.organization_id in (select * from private.my_active_customer_org_ids())
     and private.user_org_scope_ok(msg.author_user_id, t.organization_id)
  union
  select ae.actor_user_id
    from public.audit_events ae
    join public.tickets t
      on t.organization_id = ae.organization_id
     and t.id = ae.ticket_id
   where ae.event_type = 'ticket.status_changed'
     and ae.actor_user_id is not null
     and t.customer_user_id = private.current_user_id()
     and t.organization_id in (select * from private.my_active_customer_org_ids())
     and private.user_org_scope_ok(ae.actor_user_id, t.organization_id);
$$;

revoke all on function private.my_accessible_profile_ids()
  from public, anon, authenticated, service_role;
grant execute on function private.my_accessible_profile_ids() to tcktr_app;

create or replace function private.user_can_view_ticket(
  p_user_id uuid,
  p_ticket_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tickets t
    join public.memberships m
      on m.organization_id = t.organization_id
     and m.user_id = p_user_id
    where t.id = p_ticket_id
      and m.status = 'active'
      and private.user_org_scope_ok(p_user_id, t.organization_id)
      and (
        m.role in ('owner', 'admin', 'agent')
        or (m.role = 'customer' and t.customer_user_id = p_user_id)
      )
  );
$$;

revoke all on function private.user_can_view_ticket(uuid, uuid)
  from public, anon, authenticated, service_role, tcktr_app;

-- Demo uploads are permanently denied at the database boundary; only a
-- verified real identity can reserve or upload attachment objects.
create or replace function private.can_upload_attachment(
  p_object_name text,
  p_size bigint,
  p_mimetype text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_user_id() is not null
    and private.demo_identity_status(private.current_user_id()) = 'real'
    and p_object_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and exists (
      select 1
        from public.message_attachments a
       where a.storage_path = p_object_name
         and a.id::text = p_object_name
         and a.status = 'pending'
         and a.uploaded_by = private.current_user_id()
         and a.created_at > now() - interval '24 hours'
         and (
           private.is_active_staff(a.organization_id)
           or private.is_active_customer(a.organization_id)
         )
         and (p_size is null or p_size <= a.size_bytes)
         and (
           p_mimetype is null
           or split_part(lower(p_mimetype), ';', 1) = lower(a.content_type)
         )
    );
$$;

revoke all on function private.can_upload_attachment(text, bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function private.can_upload_attachment(text, bigint, text)
  to tcktr_app, authenticated;

-- Policies --------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to tcktr_app
  using (
    (
      id = (select private.current_user_id())
      or exists (
        select 1
        from public.memberships m
        where m.user_id = profiles.id
          and m.organization_id in (select * from private.my_active_staff_org_ids())
      )
      or exists (
        select 1
        from public.tickets t
        where t.customer_user_id = (select private.current_user_id())
          and t.organization_id in (select * from private.my_active_customer_org_ids())
          and (
            exists (
              select 1
              from public.messages msg
              where msg.organization_id = t.organization_id
                and msg.ticket_id = t.id
                and msg.author_user_id = profiles.id
                and msg.visibility = 'public'
            )
            or exists (
              select 1
              from public.audit_events ae
              where ae.organization_id = t.organization_id
                and ae.ticket_id = t.id
                and ae.actor_user_id = profiles.id
                and ae.event_type = 'ticket.status_changed'
            )
          )
      )
    )
    and id in (select * from private.my_accessible_profile_ids())
  );

drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships
  for select to tcktr_app
  using (
    (
      user_id = (select private.current_user_id())
      and private.current_user_can_read()
    )
    or (
      organization_id in (select * from private.my_active_staff_org_ids())
      and private.membership_scope_visible(user_id, organization_id)
    )
  );

drop policy if exists invitations_insert on public.invitations;
create policy invitations_insert on public.invitations
  for insert to tcktr_app
  with check (
    organization_id in (select * from private.my_active_admin_or_owner_org_ids())
    and not private.is_demo_organization(organization_id)
    and invited_by = (select private.current_user_id())
  );

drop policy if exists invitations_update on public.invitations;
create policy invitations_update on public.invitations
  for update to tcktr_app
  using (
    organization_id in (select * from private.my_active_admin_or_owner_org_ids())
    and not private.is_demo_organization(organization_id)
  )
  with check (
    organization_id in (select * from private.my_active_admin_or_owner_org_ids())
    and not private.is_demo_organization(organization_id)
  );

drop policy if exists message_attachments_insert on public.message_attachments;
create policy message_attachments_insert on public.message_attachments
  for insert to tcktr_app
  with check (
    uploaded_by = (select private.current_user_id())
    and status = 'pending'
    and message_id is null
    and (
      organization_id in (select * from private.my_active_staff_org_ids())
      or organization_id in (select * from private.my_active_customer_org_ids())
    )
    and private.current_user_is_real()
  );

drop policy if exists message_attachments_update on public.message_attachments;
create policy message_attachments_update on public.message_attachments
  for update to tcktr_app
  using (
    uploaded_by = (select private.current_user_id())
    and status in ('pending', 'expired')
    and private.current_user_is_real()
  )
  with check (
    uploaded_by = (select private.current_user_id())
    and status in ('pending', 'available', 'expired')
    and private.current_user_is_real()
  );

-- Write-boundary triggers -----------------------------------------------------
create or replace function private.enforce_demo_membership_scope()
returns trigger
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  v_status := private.demo_identity_status(new.user_id);
  if v_status = 'real' then
    if private.is_demo_organization(new.organization_id) then
      raise exception 'real_user_demo_organization_forbidden' using errcode = '42501';
    end if;
    return new;
  end if;
  if v_status in ('provisioning_demo', 'active_demo') then
    if not private.demo_provisioning_pair_ok(new.user_id, new.organization_id) then
      raise exception 'demo_membership_scope_forbidden' using errcode = '42501';
    end if;
    return new;
  end if;
  raise exception 'demo_identity_membership_forbidden' using errcode = '42501';
end;
$$;

revoke all on function private.enforce_demo_membership_scope()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_demo_membership_scope() to tcktr_app;

drop trigger if exists memberships_enforce_demo_scope on public.memberships;
create trigger memberships_enforce_demo_scope
  before insert or update on public.memberships
  for each row execute function private.enforce_demo_membership_scope();

create or replace function private.enforce_demo_invitation_scope()
returns trigger
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.is_demo_organization(new.organization_id) then
    raise exception 'demo_organization_invitations_forbidden' using errcode = '42501';
  end if;
  if new.invited_by is not null
     and private.demo_identity_status(new.invited_by) <> 'real' then
    raise exception 'demo_user_invitations_forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_demo_invitation_scope()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_demo_invitation_scope() to tcktr_app;

drop trigger if exists invitations_enforce_demo_scope on public.invitations;
create trigger invitations_enforce_demo_scope
  before insert or update on public.invitations
  for each row execute function private.enforce_demo_invitation_scope();

create or replace function private.enforce_demo_attachment_upload()
returns trigger
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.current_user_id() is not null then
    if private.demo_identity_status(private.current_user_id()) <> 'real'
       or private.is_demo_organization(new.organization_id) then
      raise exception 'demo_attachments_forbidden' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_demo_attachment_upload()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_demo_attachment_upload() to tcktr_app;

drop trigger if exists message_attachments_enforce_demo_upload on public.message_attachments;
create trigger message_attachments_enforce_demo_upload
  before insert or update on public.message_attachments
  for each row execute function private.enforce_demo_attachment_upload();

create or replace function private.enforce_demo_profile_avatar()
returns trigger
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.current_user_id() is not null
     and private.demo_identity_status(private.current_user_id()) <> 'real' then
    if tg_op = 'INSERT' and new.avatar_path is not null then
      raise exception 'demo_avatar_forbidden' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.avatar_path is distinct from old.avatar_path then
      raise exception 'demo_avatar_forbidden' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_demo_profile_avatar()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_demo_profile_avatar() to tcktr_app;

drop trigger if exists profiles_enforce_demo_avatar on public.profiles;
create trigger profiles_enforce_demo_avatar
  before insert or update of avatar_path on public.profiles
  for each row execute function private.enforce_demo_profile_avatar();

-- Provisioning registration ---------------------------------------------------
create or replace function private.demo_register_persona_identity(
  p_assignment_id uuid,
  p_persona text,
  p_persona_uid uuid
)
returns table (
  assignment_id uuid,
  persona text,
  persona_user_id uuid
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.demo_assignments%rowtype;
  v_existing uuid;
  v_in_use integer;
begin
  if p_assignment_id is null
     or p_persona_uid is null
     or p_persona is null
     or p_persona not in ('customer', 'agent', 'owner') then
    raise exception 'invalid_demo_persona_registration' using errcode = '22023';
  end if;

  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;
  if not found then
    raise exception 'demo_assignment_not_found' using errcode = 'P0002';
  end if;
  if v_row.state <> 'provisioning' then
    raise exception 'demo_assignment_not_provisioning' using errcode = '23514';
  end if;

  if not private.demo_persona_marker_valid(
    p_persona_uid,
    p_assignment_id,
    p_persona
  ) then
    raise exception 'demo_persona_marker_mismatch' using errcode = '42501';
  end if;

  select count(*)::integer
    into v_in_use
    from private.demo_assignments a
   where a.id <> p_assignment_id
     and p_persona_uid in (a.customer_user_id, a.agent_user_id, a.owner_user_id);
  if v_in_use > 0 then
    raise exception 'demo_persona_identity_in_use' using errcode = '23514';
  end if;

  v_existing := case p_persona
    when 'customer' then v_row.customer_user_id
    when 'agent' then v_row.agent_user_id
    else v_row.owner_user_id
  end;
  if v_existing is not null and v_existing <> p_persona_uid then
    raise exception 'demo_persona_slot_conflict' using errcode = '23514';
  end if;

  if p_persona = 'customer' then
    update private.demo_assignments a
       set customer_user_id = p_persona_uid,
           updated_at = now()
     where a.id = p_assignment_id
       and (a.customer_user_id is null or a.customer_user_id = p_persona_uid);
  elsif p_persona = 'agent' then
    update private.demo_assignments a
       set agent_user_id = p_persona_uid,
           updated_at = now()
     where a.id = p_assignment_id
       and (a.agent_user_id is null or a.agent_user_id = p_persona_uid);
  else
    update private.demo_assignments a
       set owner_user_id = p_persona_uid,
           updated_at = now()
     where a.id = p_assignment_id
       and (a.owner_user_id is null or a.owner_user_id = p_persona_uid);
  end if;

  return query select p_assignment_id, p_persona, p_persona_uid;
end;
$$;

revoke all on function private.demo_register_persona_identity(uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_register_persona_identity(uuid, text, uuid)
  to tcktr_app;


-- Organization creation, invitation acceptance and account deletion guards --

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
  if private.demo_identity_status(v_user_id) <> 'real' then
    raise exception 'demo_organization_creation_forbidden' using errcode = '42501';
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
  if private.demo_identity_status(v_user_id) <> 'real' then
    raise exception 'demo_invitation_acceptance_forbidden' using errcode = '42501';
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
  if private.is_demo_organization(v_invitation.organization_id) then
    raise exception 'demo_organization_invitation_forbidden' using errcode = '42501';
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
  if private.demo_identity_status(v_user_id) <> 'real' then
    raise exception 'demo_account_deletion_forbidden' using errcode = '42501';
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

  -- Lock every membership the loop below will visit, in its order, so the
  -- P-23 ticket locks that follow never interleave with another session's
  -- membership lock (memberships -> tickets -> counter).
  perform 1
    from public.memberships m
   where m.user_id = v_user_id
     and m.status <> 'deleted_user'
   order by m.organization_id, m.id
     for update;

  -- Lock every ticket P-23 will unassign across those memberships in one
  -- ordered statement, before the first membership update takes a counter
  -- lock. The per-membership P-23 pre-lock then re-locks rows this session
  -- already holds.
  perform 1
    from public.tickets t
    join public.memberships m
      on m.organization_id = t.organization_id
     and m.user_id = v_user_id
   where t.assignee_user_id = v_user_id
     and t.status <> 'closed'
     and m.status = 'active'
   order by t.organization_id, t.id
     for update of t;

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
    if not (
      private.user_org_scope_ok(new.customer_user_id, new.organization_id)
      or private.demo_provisioning_pair_ok(new.customer_user_id, new.organization_id)
    ) then
      raise exception 'ticket customer is outside the organisation scope' using errcode = '23514';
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
    if not (
      private.user_org_scope_ok(new.assignee_user_id, new.organization_id)
      or private.demo_provisioning_pair_ok(new.assignee_user_id, new.organization_id)
    ) then
      raise exception 'ticket assignee is outside the organisation scope' using errcode = '23514';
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


-- Seed activation with registry/marker validation and Paul Novak ---------------

create or replace function private.demo_seed_activate(
  p_assignment_id uuid,
  p_customer_id uuid,
  p_agent_id uuid,
  p_owner_id uuid
)
returns table (
  organization_id uuid,
  organization_slug text,
  idle_expires_at timestamptz,
  expires_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.demo_assignments%rowtype;
  v_now timestamptz := now();
  v_org_id uuid;
  v_slug text;
  v_slug_attempt integer;
  v_idle_expires_at timestamptz;
  v_expires_at timestamptz;
  v_profile_count integer;
  v_f record;
  v_ticket_id uuid;
  v_ticket_1052 uuid;
  v_ticket_1046 uuid;
  v_ticket_1048 uuid;
  v_message_id uuid;
  v_message_1052 uuid;
  v_reply_1046 uuid;
  v_initial_created_1052 timestamptz;
  v_reply_created_1046 timestamptz;
  v_event_1048 uuid;
  v_assignee_id uuid;
  v_assigned_by uuid;
  v_event_id uuid;
  v_resolved_at timestamptz;
  v_closed_at timestamptz;
begin
  if p_assignment_id is null
     or p_customer_id is null
     or p_agent_id is null
     or p_owner_id is null then
    raise exception 'demo_seed_ids_required' using errcode = '22023';
  end if;
  if p_customer_id = p_agent_id
     or p_customer_id = p_owner_id
     or p_agent_id = p_owner_id then
    raise exception 'demo_persona_ids_must_be_distinct' using errcode = '22023';
  end if;

  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;
  if not found then
    raise exception 'demo_assignment_not_found' using errcode = 'P0002';
  end if;

  if v_row.state = 'active' then
    if v_row.customer_user_id is distinct from p_customer_id
       or v_row.agent_user_id is distinct from p_agent_id
       or v_row.owner_user_id is distinct from p_owner_id then
      raise exception 'demo_assignment_already_active' using errcode = '23514';
    end if;
    return query
      select o.id, o.slug, v_row.idle_expires_at, v_row.expires_at
        from public.organizations o
       where o.id = v_row.organization_id;
    return;
  end if;
  if v_row.state <> 'provisioning' then
    raise exception 'demo_assignment_not_provisioning' using errcode = '23514';
  end if;

  if v_row.customer_user_id is distinct from p_customer_id
     or v_row.agent_user_id is distinct from p_agent_id
     or v_row.owner_user_id is distinct from p_owner_id then
    raise exception 'demo_persona_not_registered' using errcode = '23514';
  end if;
  if not private.demo_persona_marker_valid(p_customer_id, p_assignment_id, 'customer')
     or not private.demo_persona_marker_valid(p_agent_id, p_assignment_id, 'agent')
     or not private.demo_persona_marker_valid(p_owner_id, p_assignment_id, 'owner') then
    raise exception 'demo_persona_marker_mismatch' using errcode = '42501';
  end if;

  -- Slug allocation and organisation creation are serialised so the base
  -- slug belongs to the first available sandbox and concurrent sandboxes get
  -- a stable assignment-derived slug. Both the current organisation slug and
  -- the append-only slug history are probed: a renamed Harbour Supply keeps
  -- its old slug in organization_slugs.
  perform pg_advisory_xact_lock(73310026);

  select count(*)::integer
    into v_profile_count
    from public.profiles p
   where p.id in (p_customer_id, p_agent_id, p_owner_id);
  if v_profile_count > 0 then
    raise exception 'demo_persona_identity_in_use' using errcode = '23514';
  end if;

  v_slug := 'harbour-supply';
  v_slug_attempt := 0;
  while exists (select 1 from public.organizations o where o.slug = v_slug)
     or exists (select 1 from public.organization_slugs s where s.slug = v_slug)
  loop
    v_slug_attempt := v_slug_attempt + 1;
    if v_slug_attempt = 1 then
      v_slug := 'harbour-supply-' ||
        substr(replace(p_assignment_id::text, '-', ''), 1, 8);
    elsif v_slug_attempt = 2 then
      v_slug := 'harbour-supply-' ||
        replace(p_assignment_id::text, '-', '');
    else
      v_slug := 'harbour-supply-' ||
        replace(p_assignment_id::text, '-', '') || '-' ||
        v_slug_attempt::text;
    end if;
  end loop;

  insert into public.organizations (
    name,
    slug,
    next_ticket_number,
    created_at,
    updated_at
  )
  values (
    'Harbour Supply',
    v_slug,
    1053,
    v_now - interval '12 days',
    v_now
  )
  returning id into v_org_id;

  -- Persist the exact demo organisation relationship before protected
  -- memberships are written; provisioning state still denies read access.
  update private.demo_assignments a
     set organization_id = v_org_id,
         updated_at = v_now
   where a.id = p_assignment_id;

  insert into public.organization_slugs (slug, organization_id, created_at)
  values (v_slug, v_org_id, v_now - interval '12 days');

  insert into public.profiles (id, display_name, created_at, updated_at)
  values
    (p_customer_id, 'Maya Chen', v_now - interval '12 days', v_now),
    (p_agent_id, 'Jordan Blake', v_now - interval '12 days', v_now),
    (p_owner_id, 'Paul Novak', v_now - interval '12 days', v_now);

  insert into public.memberships (
    organization_id,
    user_id,
    role,
    status,
    created_at,
    updated_at
  )
  values
    (
      v_org_id,
      p_owner_id,
      'owner',
      'active',
      v_now - interval '12 days',
      v_now
    ),
    (
      v_org_id,
      p_agent_id,
      'agent',
      'active',
      v_now - interval '12 days',
      v_now
    ),
    (
      v_org_id,
      p_customer_id,
      'customer',
      'active',
      v_now - interval '12 days',
      v_now
    );

  insert into public.audit_events (
    organization_id,
    ticket_id,
    actor_user_id,
    actor_type,
    entity_type,
    entity_id,
    event_type,
    payload,
    created_at
  )
  values (
    v_org_id,
    null,
    p_owner_id,
    'user',
    'organization',
    v_org_id,
    'organization.created',
    jsonb_build_object('name', 'Harbour Supply', 'slug', v_slug),
    v_now - interval '12 days'
  );

  for v_f in
    select *
      from (values
        (
          1052,
          'Export to CSV times out for large accounts',
          'in_progress',
          'normal',
          'owner',
          'owner',
          v_now - interval '2 days',
          v_now - interval '12 minutes',
          3,
          'Our CSV export spins until it times out whenever we pick a full quarter of orders. Smaller ranges finish fine.'
        ),
        (
          1051,
          'Two seats billed twice in the same month',
          'open',
          'high',
          null::text,
          null::text,
          v_now - interval '3 days',
          v_now - interval '38 minutes',
          2,
          'We were billed for two seats twice on the same invoice this month. Can you check our plan?'
        ),
        (
          1050,
          'Cannot download VAT invoices from the billing portal',
          'resolved',
          'normal',
          'agent',
          'agent',
          v_now - interval '7 days',
          v_now - interval '8 hours',
          3,
          'I cannot download VAT invoices from the billing portal — the button just refreshes the page.'
        ),
        (
          1049,
          'Order arrived with two damaged pallets',
          'waiting_for_customer',
          'urgent',
          'agent',
          'agent',
          v_now - interval '8 days',
          v_now - interval '10 hours',
          4,
          'Two pallets arrived damaged in yesterday''s delivery. I have photos of the packaging.'
        ),
        (
          1048,
          'Bank transfer payment not showing on account',
          'in_progress',
          'high',
          'agent',
          'owner',
          v_now - interval '9 days',
          v_now - interval '14 hours',
          4,
          'Our bank transfer cleared on Monday but the balance still shows as unpaid.'
        ),
        (
          1047,
          'Need to add a second buyer to the account',
          'closed',
          'low',
          'agent',
          'agent',
          v_now - interval '10 days',
          v_now - interval '1 day',
          5,
          'Please add our new buyer, Sam, to the account so they can place orders.'
        ),
        (
          1046,
          'Refund missing from February invoice',
          'open',
          'normal',
          null::text,
          null::text,
          v_now - interval '6 days',
          v_now - interval '5 hours',
          1,
          'We were promised a refund on the February invoice but it is still missing from the total.'
        ),
        (
          1045,
          'Duplicate delivery charge on last week''s order',
          'resolved',
          'normal',
          'agent',
          'agent',
          v_now - interval '11 days',
          v_now - interval '2 days',
          3,
          'Last week''s order was charged twice on our card. Could you refund the duplicate?'
        ),
        (
          1039,
          'Wrong currency shown on the EU invoice',
          'open',
          'normal',
          null::text,
          null::text,
          v_now - interval '4 days',
          v_now - interval '2 hours',
          1,
          'The EU invoice shows prices in dollars instead of euros, so our finance team cannot process it.'
        ),
        (
          1035,
          'Payment receipt missing after a successful charge',
          'open',
          'low',
          null::text,
          null::text,
          v_now - interval '5 days',
          v_now - interval '3 hours',
          2,
          'The payment receipt never arrived after our card was charged successfully.'
        )
      ) as f(
        number,
        subject,
        status,
        priority,
        assignee_key,
        assigned_by_key,
        created_at,
        updated_at,
        version,
        body
      )
  loop
    v_assignee_id := case v_f.assignee_key
      when 'owner' then p_owner_id
      when 'agent' then p_agent_id
      else null
    end;
    v_resolved_at := case
      when v_f.status = 'resolved' then v_f.updated_at
      when v_f.status = 'closed' then v_f.updated_at - interval '1 hour'
      else null
    end;
    v_closed_at := case
      when v_f.status = 'closed' then v_f.updated_at
      else null
    end;

    insert into public.tickets (
      organization_id,
      number,
      customer_user_id,
      assignee_user_id,
      subject,
      status,
      priority,
      version,
      created_at,
      updated_at,
      resolved_at,
      closed_at
    )
    values (
      v_org_id,
      v_f.number,
      p_customer_id,
      v_assignee_id,
      v_f.subject,
      v_f.status,
      v_f.priority,
      v_f.version,
      v_f.created_at,
      v_f.updated_at,
      v_resolved_at,
      v_closed_at
    )
    returning id into v_ticket_id;

    insert into public.messages (
      organization_id,
      ticket_id,
      author_user_id,
      visibility,
      body,
      created_at
    )
    values (
      v_org_id,
      v_ticket_id,
      p_customer_id,
      'public',
      v_f.body,
      v_f.created_at
    )
    returning id into v_message_id;

    insert into public.audit_events (
      organization_id,
      ticket_id,
      actor_user_id,
      actor_type,
      entity_type,
      entity_id,
      event_type,
      payload,
      created_at
    )
    values (
      v_org_id,
      v_ticket_id,
      p_customer_id,
      'user',
      'ticket',
      v_ticket_id,
      'ticket.created',
      jsonb_build_object('number', v_f.number, 'status', 'open'),
      v_f.created_at
    );

    if v_assignee_id is not null then
      v_assigned_by := case
        when v_f.assigned_by_key = 'owner' then p_owner_id
        else p_agent_id
      end;
      insert into public.audit_events (
        organization_id,
        ticket_id,
        actor_user_id,
        actor_type,
        entity_type,
        entity_id,
        event_type,
        payload,
        created_at
      )
      values (
        v_org_id,
        v_ticket_id,
        v_assigned_by,
        'user',
        'ticket',
        v_ticket_id,
        'ticket.assigned',
        jsonb_build_object(
          'from_assignee_user_id', null::uuid,
          'to_assignee_user_id', v_assignee_id
        ),
        least(v_f.created_at + interval '1 hour', v_f.updated_at - interval '5 minutes')
      )
      returning id into v_event_id;
      if v_f.number = 1048 then
        v_event_1048 := v_event_id;
      end if;
    end if;

    if v_f.priority <> 'normal' then
      insert into public.audit_events (
        organization_id,
        ticket_id,
        actor_user_id,
        actor_type,
        entity_type,
        entity_id,
        event_type,
        payload,
        created_at
      )
      values (
        v_org_id,
        v_ticket_id,
        p_agent_id,
        'user',
        'ticket',
        v_ticket_id,
        'ticket.priority_changed',
        jsonb_build_object(
          'from_priority', 'normal',
          'to_priority', v_f.priority
        ),
        least(v_f.created_at + interval '2 hours', v_f.updated_at - interval '4 minutes')
      );
    end if;

    if v_f.status <> 'open' then
      if v_f.status = 'closed' then
        insert into public.audit_events (
          organization_id,
          ticket_id,
          actor_user_id,
          actor_type,
          entity_type,
          entity_id,
          event_type,
          payload,
          created_at
        )
        values (
          v_org_id,
          v_ticket_id,
          p_agent_id,
          'user',
          'ticket',
          v_ticket_id,
          'ticket.status_changed',
          jsonb_build_object(
            'from_status', 'open',
            'to_status', 'resolved'
          ),
          least(v_f.created_at + interval '3 hours', v_f.updated_at - interval '2 minutes')
        );
        insert into public.audit_events (
          organization_id,
          ticket_id,
          actor_user_id,
          actor_type,
          entity_type,
          entity_id,
          event_type,
          payload,
          created_at
        )
        values (
          v_org_id,
          v_ticket_id,
          p_agent_id,
          'user',
          'ticket',
          v_ticket_id,
          'ticket.status_changed',
          jsonb_build_object(
            'from_status', 'resolved',
            'to_status', 'closed'
          ),
          least(v_f.created_at + interval '4 hours', v_f.updated_at - interval '1 minute')
        );
      else
        insert into public.audit_events (
          organization_id,
          ticket_id,
          actor_user_id,
          actor_type,
          entity_type,
          entity_id,
          event_type,
          payload,
          created_at
        )
        values (
          v_org_id,
          v_ticket_id,
          p_agent_id,
          'user',
          'ticket',
          v_ticket_id,
          'ticket.status_changed',
          jsonb_build_object(
            'from_status', 'open',
            'to_status', v_f.status
          ),
          least(v_f.created_at + interval '3 hours', v_f.updated_at - interval '1 minute')
        );
      end if;
    end if;

    if v_f.number = 1052 then
      v_ticket_1052 := v_ticket_id;
      v_message_1052 := v_message_id;
      v_initial_created_1052 := v_f.created_at;
    elsif v_f.number = 1046 then
      v_ticket_1046 := v_ticket_id;
      insert into public.messages (
        organization_id,
        ticket_id,
        author_user_id,
        visibility,
        body,
        created_at
      )
      values (
        v_org_id,
        v_ticket_id,
        p_agent_id,
        'public',
        'Thanks Maya. I can see the refund was approved, so I am checking why it has not reached the February invoice yet.',
        v_f.updated_at
      )
      returning id into v_reply_1046;
      v_reply_created_1046 := v_f.updated_at;
    elsif v_f.number = 1048 then
      v_ticket_1048 := v_ticket_id;
    end if;
  end loop;

  insert into public.notifications (
    id,
    recipient_user_id,
    organization_id,
    ticket_id,
    type,
    payload,
    created_at
  )
  values
    (
      md5(v_message_1052::text || ':' || p_owner_id::text || ':ticket.reply_public_customer')::uuid,
      p_owner_id,
      v_org_id,
      v_ticket_1052,
      'ticket.reply_public_customer',
      jsonb_build_object('ticketId', v_ticket_1052, 'eventId', v_message_1052),
      v_initial_created_1052
    ),
    (
      md5(v_reply_1046::text || ':' || p_customer_id::text || ':ticket.reply_public_staff')::uuid,
      p_customer_id,
      v_org_id,
      v_ticket_1046,
      'ticket.reply_public_staff',
      jsonb_build_object('ticketId', v_ticket_1046, 'eventId', v_reply_1046),
      v_reply_created_1046
    ),
    (
      md5(v_event_1048::text || ':' || p_agent_id::text || ':ticket.assigned')::uuid,
      p_agent_id,
      v_org_id,
      v_ticket_1048,
      'ticket.assigned',
      jsonb_build_object('ticketId', v_ticket_1048, 'eventId', v_event_1048),
      v_now - interval '9 days' + interval '1 hour'
    );

  v_idle_expires_at := v_now + interval '900 seconds';
  v_expires_at := v_now + interval '3600 seconds';

  update private.demo_assignments a
     set organization_id = v_org_id,
         customer_user_id = p_customer_id,
         agent_user_id = p_agent_id,
         owner_user_id = p_owner_id,
         state = 'active',
         activated_at = v_now,
         idle_expires_at = v_idle_expires_at,
         expires_at = v_expires_at,
         updated_at = v_now
   where a.id = p_assignment_id;

  return query
    select v_org_id, v_slug, v_idle_expires_at, v_expires_at;
end;
$$;

revoke all on function private.demo_seed_activate(uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_seed_activate(uuid, uuid, uuid, uuid)
  to tcktr_app;


-- Purge lifecycle -------------------------------------------------------------
-- Snapshot only the exact registered organisation and its attachments plus
-- avatars of registered persona identities. No membership-based org discovery.
create or replace function private.demo_begin_purge(p_assignment_id uuid)
returns table (
  assignment_id uuid,
  state text,
  purging_started_at timestamptz,
  organization_ids jsonb,
  attachment_paths jsonb,
  avatar_paths jsonb
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.demo_assignments%rowtype;
  v_profile_ids uuid[];
  v_org_json jsonb;
  v_attachment_json jsonb;
  v_avatar_json jsonb;
begin
  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;
  if not found then
    raise exception 'demo_assignment_not_found' using errcode = 'P0002';
  end if;

  if v_row.state = 'purged' then
    return query
      select
        v_row.id,
        v_row.state,
        v_row.purging_started_at,
        v_row.purge_organizations,
        v_row.purge_attachment_paths,
        v_row.purge_avatar_paths;
    return;
  end if;

  if v_row.state in ('provisioning', 'active') then
    update private.demo_assignments a
       set state = 'purging',
           purging_started_at = coalesce(a.purging_started_at, now()),
           purge_preflight_passed_at = null,
           purge_preflight_failed_at = null,
           purge_preflight_result = '{}'::jsonb,
           updated_at = now()
     where a.id = v_row.id
     returning * into v_row;
  end if;

  if not v_row.snapshot_captured then
    v_profile_ids := array_remove(
      array[v_row.customer_user_id, v_row.agent_user_id, v_row.owner_user_id],
      null
    );

    v_org_json := case
      when v_row.organization_id is null then '[]'::jsonb
      else jsonb_build_array(v_row.organization_id::text)
    end;

    select coalesce(jsonb_agg(to_jsonb(p.path) order by p.path), '[]'::jsonb)
      into v_attachment_json
      from (
        select distinct a.storage_path as path
          from public.message_attachments a
         where v_row.organization_id is not null
           and a.organization_id = v_row.organization_id
      ) p;

    select coalesce(
             jsonb_agg(to_jsonb(pr.avatar_path) order by pr.avatar_path),
             '[]'::jsonb
           )
      into v_avatar_json
      from public.profiles pr
     where pr.id = any(v_profile_ids)
       and pr.avatar_path is not null;

    update private.demo_assignments a
       set snapshot_captured = true,
           purge_organizations = v_org_json,
           purge_attachment_paths = v_attachment_json,
           purge_avatar_paths = v_avatar_json,
           updated_at = now()
     where a.id = v_row.id
     returning * into v_row;
  end if;

  return query
    select
      v_row.id,
      v_row.state,
      v_row.purging_started_at,
      v_row.purge_organizations,
      v_row.purge_attachment_paths,
      v_row.purge_avatar_paths;
end;
$$;

revoke all on function private.demo_begin_purge(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_begin_purge(uuid) to tcktr_app;

-- Full ownership preflight. Returns structured checks, persists failures on the
-- assignment and never deletes Auth, domain rows or Storage objects.
create or replace function private.demo_purge_preflight(p_assignment_id uuid)
returns table (
  assignment_id uuid,
  ok boolean,
  state text,
  failed_checks jsonb,
  unexpected jsonb,
  personas jsonb,
  attachment_paths jsonb,
  avatar_paths jsonb,
  checked_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.demo_assignments%rowtype;
  v_now timestamptz := now();
  v_org_id uuid;
  v_profile_ids uuid[];
  v_failed jsonb := '[]'::jsonb;
  v_unexpected jsonb := '{}'::jsonb;
  v_arr jsonb;
  v_snapshot_orgs jsonb;
  v_exact_attach jsonb;
  v_exact_avatar jsonb;
  v_attach_json jsonb;
  v_avatar_json jsonb;
  v_persona record;
begin
  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;
  if not found then
    raise exception 'demo_assignment_not_found' using errcode = 'P0002';
  end if;

  if v_row.state in ('provisioning', 'active')
     or (v_row.state = 'purging' and not v_row.snapshot_captured) then
    perform 1 from private.demo_begin_purge(p_assignment_id);
    select *
      into v_row
      from private.demo_assignments a
     where a.id = p_assignment_id
     for update;
  end if;
  if v_row.state not in ('purging', 'purged') then
    raise exception 'demo_assignment_not_purgeable' using errcode = '23514';
  end if;

  v_org_id := v_row.organization_id;
  v_profile_ids := array_remove(
    array[v_row.customer_user_id, v_row.agent_user_id, v_row.owner_user_id],
    null
  );

  -- Snapshot organisation must name only the exact registered organisation.
  select coalesce(jsonb_agg(to_jsonb(x.v) order by x.v), '[]'::jsonb)
    into v_snapshot_orgs
    from jsonb_array_elements_text(v_row.purge_organizations) as x(v);
  if v_org_id is null then
    if jsonb_array_length(v_snapshot_orgs) <> 0 then
      v_failed := v_failed || jsonb_build_array('snapshot_organization_mismatch');
      v_unexpected := jsonb_set(
        v_unexpected,
        array['snapshot_organization_mismatch'],
        v_snapshot_orgs,
        true
      );
    end if;
  else
    if jsonb_array_length(v_snapshot_orgs) <> 1
       or v_snapshot_orgs ->> 0 is distinct from v_org_id::text then
      v_failed := v_failed || jsonb_build_array('snapshot_organization_mismatch');
      v_unexpected := jsonb_set(
        v_unexpected,
        array['snapshot_organization_mismatch'],
        jsonb_build_object('registered', v_org_id, 'snapshot', v_snapshot_orgs),
        true
      );
    end if;
    if v_row.domain_purged_at is null
       and not exists (
         select 1 from public.organizations o where o.id = v_org_id
       ) then
      v_failed := v_failed || jsonb_build_array('registered_organization_missing');
      v_unexpected := jsonb_set(
        v_unexpected,
        array['registered_organization_missing'],
        jsonb_build_array(v_org_id),
        true
      );
    end if;
  end if;

  -- Registered persona ids must be distinct.
  if cardinality(v_profile_ids) <> (
    select count(distinct x)::integer from unnest(v_profile_ids) x
  ) then
    v_failed := v_failed || jsonb_build_array('persona_identity_duplicate');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_identity_duplicate'],
      to_jsonb(v_profile_ids),
      true
    );
  end if;

  -- Registered identities present in Auth must carry the matching marker.
  for v_persona in
    select *
      from (values
        ('customer', v_row.customer_user_id),
        ('agent', v_row.agent_user_id),
        ('owner', v_row.owner_user_id)
      ) as t(name, uid)
  loop
    if v_persona.uid is not null
       and exists (select 1 from auth.users u where u.id = v_persona.uid) then
      if not private.demo_persona_marker_valid(
        v_persona.uid,
        p_assignment_id,
        v_persona.name
      ) then
        v_failed := v_failed || jsonb_build_array('persona_marker_mismatch');
        v_arr := coalesce(
          v_unexpected -> 'persona_marker_mismatch',
          '[]'::jsonb
        ) || jsonb_build_array(
          jsonb_build_object(
            'persona', v_persona.name,
            'userId', v_persona.uid
          )
        );
        v_unexpected := jsonb_set(
          v_unexpected,
          array['persona_marker_mismatch'],
          v_arr,
          true
        );
      end if;
    end if;
  end loop;

  -- Marker identities naming this assignment but not registered here.
  select coalesce(
           jsonb_agg(jsonb_build_object('userId', u.id) order by u.id),
           '[]'::jsonb
         )
    into v_arr
    from auth.users u
   where u.raw_app_meta_data is not null
     and jsonb_typeof(u.raw_app_meta_data) = 'object'
     and (
       (u.raw_app_meta_data ? 'tcktr_demo')
       or (u.raw_app_meta_data ? 'demo_assignment_id')
       or (u.raw_app_meta_data ? 'demo_persona')
     )
     and u.raw_app_meta_data ->> 'demo_assignment_id' = p_assignment_id::text
     and not (u.id = any(v_profile_ids));
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('orphan_marker_identity');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['orphan_marker_identity'],
      v_arr,
      true
    );
  end if;

  -- Unexpected memberships inside the registered demo organisation.
  if v_org_id is not null then
    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'membershipId', m.id,
                 'userId', m.user_id,
                 'role', m.role
               )
               order by m.id
             ),
             '[]'::jsonb
           )
      into v_arr
      from public.memberships m
     where m.organization_id = v_org_id
       and not (m.user_id = any(v_profile_ids));
    if jsonb_array_length(v_arr) > 0 then
      v_failed := v_failed || jsonb_build_array('unexpected_org_membership');
      v_unexpected := jsonb_set(
        v_unexpected,
        array['unexpected_org_membership'],
        v_arr,
        true
      );
    end if;
  end if;

  -- Registered personas must not belong to any other organisation.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'membershipId', m.id,
               'userId', m.user_id,
               'organizationId', m.organization_id
             )
             order by m.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.memberships m
   where m.user_id = any(v_profile_ids)
     and (v_org_id is null or m.organization_id <> v_org_id);
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('persona_foreign_membership');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_foreign_membership'],
      v_arr,
      true
    );
  end if;

  -- Persona-owned rows in any other organisation.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'ticketId', t.id,
               'organizationId', t.organization_id,
               'customerUserId', t.customer_user_id,
               'assigneeUserId', t.assignee_user_id
             )
             order by t.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.tickets t
   where (
       t.customer_user_id = any(v_profile_ids)
       or t.assignee_user_id = any(v_profile_ids)
     )
     and (v_org_id is null or t.organization_id <> v_org_id);
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('persona_foreign_ticket');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_foreign_ticket'],
      v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'messageId', m.id,
               'organizationId', m.organization_id,
               'authorUserId', m.author_user_id
             )
             order by m.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.messages m
   where m.author_user_id = any(v_profile_ids)
     and (v_org_id is null or m.organization_id <> v_org_id);
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('persona_foreign_message');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_foreign_message'],
      v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'attachmentId', a.id,
               'organizationId', a.organization_id,
               'uploadedBy', a.uploaded_by
             )
             order by a.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.message_attachments a
   where a.uploaded_by = any(v_profile_ids)
     and (v_org_id is null or a.organization_id <> v_org_id);
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('persona_foreign_attachment');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_foreign_attachment'],
      v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'auditEventId', e.id,
               'organizationId', e.organization_id,
               'actorUserId', e.actor_user_id
             )
             order by e.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.audit_events e
   where e.actor_user_id = any(v_profile_ids)
     and (v_org_id is null or e.organization_id <> v_org_id);
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('persona_foreign_audit');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_foreign_audit'],
      v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'notificationId', n.id,
               'organizationId', n.organization_id,
               'recipientUserId', n.recipient_user_id
             )
             order by n.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.notifications n
   where n.recipient_user_id = any(v_profile_ids)
     and (v_org_id is null or n.organization_id <> v_org_id);
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('persona_foreign_notification');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_foreign_notification'],
      v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'invitationId', i.id,
               'organizationId', i.organization_id,
               'invitedBy', i.invited_by
             )
             order by i.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.invitations i
   where i.invited_by = any(v_profile_ids)
     and (v_org_id is null or i.organization_id <> v_org_id);
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('persona_foreign_invitation');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['persona_foreign_invitation'],
      v_arr,
      true
    );
  end if;

  -- Unexpected non-persona references inside the demo organisation itself.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'ticketId', t.id,
               'customerUserId', t.customer_user_id,
               'assigneeUserId', t.assignee_user_id
             )
             order by t.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.tickets t
   where v_org_id is not null
     and t.organization_id = v_org_id
     and (
       not (t.customer_user_id = any(v_profile_ids))
       or (
         t.assignee_user_id is not null
         and not (t.assignee_user_id = any(v_profile_ids))
       )
     );
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('unexpected_org_reference');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['unexpected_org_reference'],
      coalesce(v_unexpected -> 'unexpected_org_reference', '[]'::jsonb) || v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'messageId', m.id,
               'authorUserId', m.author_user_id
             )
             order by m.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.messages m
   where v_org_id is not null
     and m.organization_id = v_org_id
     and not (m.author_user_id = any(v_profile_ids));
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('unexpected_org_reference');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['unexpected_org_reference'],
      coalesce(v_unexpected -> 'unexpected_org_reference', '[]'::jsonb) || v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'attachmentId', a.id,
               'uploadedBy', a.uploaded_by
             )
             order by a.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.message_attachments a
   where v_org_id is not null
     and a.organization_id = v_org_id
     and not (a.uploaded_by = any(v_profile_ids));
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('unexpected_org_reference');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['unexpected_org_reference'],
      coalesce(v_unexpected -> 'unexpected_org_reference', '[]'::jsonb) || v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'auditEventId', e.id,
               'actorUserId', e.actor_user_id
             )
             order by e.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.audit_events e
   where v_org_id is not null
     and e.organization_id = v_org_id
     and e.actor_user_id is not null
     and not (e.actor_user_id = any(v_profile_ids));
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('unexpected_org_reference');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['unexpected_org_reference'],
      coalesce(v_unexpected -> 'unexpected_org_reference', '[]'::jsonb) || v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'notificationId', n.id,
               'recipientUserId', n.recipient_user_id
             )
             order by n.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.notifications n
   where v_org_id is not null
     and n.organization_id = v_org_id
     and not (n.recipient_user_id = any(v_profile_ids));
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('unexpected_org_reference');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['unexpected_org_reference'],
      coalesce(v_unexpected -> 'unexpected_org_reference', '[]'::jsonb) || v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'invitationId', i.id,
               'invitedBy', i.invited_by
             )
             order by i.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.invitations i
   where v_org_id is not null
     and i.organization_id = v_org_id
     and i.invited_by is not null
     and not (i.invited_by = any(v_profile_ids));
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('unexpected_org_reference');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['unexpected_org_reference'],
      coalesce(v_unexpected -> 'unexpected_org_reference', '[]'::jsonb) || v_arr,
      true
    );
  end if;

  -- Refresh persisted snapshot paths with any new exact-org paths before the
  -- domain rows are deleted; union keeps previously verified paths retryable.
  if v_row.domain_purged_at is null then
    if v_org_id is null then
      v_exact_attach := '[]'::jsonb;
    else
      select coalesce(jsonb_agg(to_jsonb(p.path) order by p.path), '[]'::jsonb)
        into v_exact_attach
        from (
          select distinct a.storage_path as path
            from public.message_attachments a
           where a.organization_id = v_org_id
        ) p;
    end if;

    select coalesce(jsonb_agg(to_jsonb(p.path) order by p.path), '[]'::jsonb)
      into v_exact_avatar
      from (
        select distinct pr.avatar_path as path
          from public.profiles pr
         where pr.id = any(v_profile_ids)
           and pr.avatar_path is not null
      ) p;

    select coalesce(jsonb_agg(to_jsonb(u.path) order by u.path), '[]'::jsonb)
      into v_attach_json
      from (
        select distinct x.path
          from (
            select jsonb_array_elements_text(v_row.purge_attachment_paths) as path
            union
            select jsonb_array_elements_text(v_exact_attach) as path
          ) x
         where x.path is not null and x.path <> ''
      ) u;

    select coalesce(jsonb_agg(to_jsonb(u.path) order by u.path), '[]'::jsonb)
      into v_avatar_json
      from (
        select distinct x.path
          from (
            select jsonb_array_elements_text(v_row.purge_avatar_paths) as path
            union
            select jsonb_array_elements_text(v_exact_avatar) as path
          ) x
         where x.path is not null and x.path <> ''
      ) u;

    update private.demo_assignments a
       set purge_attachment_paths = v_attach_json,
           purge_avatar_paths = v_avatar_json,
           updated_at = v_now
     where a.id = p_assignment_id;
  else
    v_attach_json := v_row.purge_attachment_paths;
    v_avatar_json := v_row.purge_avatar_paths;
  end if;

  -- Snapshot attachment paths must be valid UUID object names and must not
  -- belong to another organisation.
  select coalesce(
           jsonb_agg(jsonb_build_object('path', x.v) order by x.v),
           '[]'::jsonb
         )
    into v_arr
    from jsonb_array_elements_text(v_attach_json) as x(v)
   where x.v !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('invalid_attachment_snapshot_path');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['invalid_attachment_snapshot_path'],
      v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'path', a.storage_path,
               'attachmentId', a.id,
               'organizationId', a.organization_id
             )
             order by a.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.message_attachments a
   where a.storage_path in (
       select jsonb_array_elements_text(v_attach_json)
     )
     and (
       v_org_id is null
       or a.organization_id is distinct from v_org_id
     );
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('snapshot_attachment_foreign');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['snapshot_attachment_foreign'],
      v_arr,
      true
    );
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'path', pr.avatar_path,
               'profileId', pr.id
             )
             order by pr.id
           ),
           '[]'::jsonb
         )
    into v_arr
    from public.profiles pr
   where pr.avatar_path in (
       select jsonb_array_elements_text(v_avatar_json)
     )
     and not (pr.id = any(v_profile_ids));
  if jsonb_array_length(v_arr) > 0 then
    v_failed := v_failed || jsonb_build_array('snapshot_avatar_foreign');
    v_unexpected := jsonb_set(
      v_unexpected,
      array['snapshot_avatar_foreign'],
      v_arr,
      true
    );
  end if;

  if jsonb_array_length(v_failed) = 0 then
    update private.demo_assignments a
       set purge_preflight_passed_at = v_now,
           purge_preflight_failed_at = null,
           purge_preflight_result = jsonb_build_object(
             'ok', true,
             'failedChecks', v_failed,
             'unexpected', v_unexpected,
             'checkedAt', v_now
           ),
           updated_at = v_now
     where a.id = p_assignment_id
     returning * into v_row;
  else
    update private.demo_assignments a
       set purge_preflight_passed_at = null,
           purge_preflight_failed_at = v_now,
           purge_preflight_result = jsonb_build_object(
             'ok', false,
             'failedChecks', v_failed,
             'unexpected', v_unexpected,
             'checkedAt', v_now
           ),
           updated_at = v_now
     where a.id = p_assignment_id
     returning * into v_row;
  end if;

  return query
    select
      p_assignment_id,
      jsonb_array_length(v_failed) = 0,
      v_row.state,
      v_failed,
      v_unexpected,
      jsonb_build_object(
        'customer', v_row.customer_user_id,
        'agent', v_row.agent_user_id,
        'owner', v_row.owner_user_id
      ),
      v_attach_json,
      v_avatar_json,
      v_now;
end;
$$;

revoke all on function private.demo_purge_preflight(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_purge_preflight(uuid) to tcktr_app;

-- Strict domain purge: requires a passed preflight, re-runs ownership
-- validation atomically, and deletes only exact registered org rows plus
-- identity-owned rows of registered verified personas.
create or replace function private.demo_purge_domain(p_assignment_id uuid)
returns table (
  assignment_id uuid,
  state text,
  domain_purged_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.demo_assignments%rowtype;
  v_pre record;
  v_org_id uuid;
  v_profile_ids uuid[];
begin
  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;
  if not found then
    raise exception 'demo_assignment_not_found' using errcode = 'P0002';
  end if;

  if v_row.state = 'purged' and v_row.domain_purged_at is not null then
    return query select v_row.id, v_row.state, v_row.domain_purged_at;
    return;
  end if;
  if v_row.state <> 'purging' or not v_row.snapshot_captured then
    raise exception 'demo_purge_not_started' using errcode = '23514';
  end if;
  if v_row.purge_preflight_passed_at is null then
    raise exception 'demo_purge_preflight_required' using errcode = '23514';
  end if;
  if v_row.domain_purged_at is not null then
    return query select v_row.id, v_row.state, v_row.domain_purged_at;
    return;
  end if;

  -- Re-run the complete ownership validation atomically before any delete.
  select * into v_pre from private.demo_purge_preflight(p_assignment_id);
  if not v_pre.ok then
    raise exception 'demo_purge_preflight_failed' using errcode = '42501';
  end if;
  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;

  v_org_id := v_row.organization_id;
  v_profile_ids := array_remove(
    array[v_row.customer_user_id, v_row.agent_user_id, v_row.owner_user_id],
    null
  );

  alter table public.audit_events disable trigger audit_events_append_only;

  delete from public.notifications n
   where v_org_id is not null
     and n.organization_id = v_org_id;

  delete from public.audit_events e
   where v_org_id is not null
     and e.organization_id = v_org_id;

  alter table public.audit_events enable trigger audit_events_append_only;

  delete from public.message_attachments a
   where v_org_id is not null
     and a.organization_id = v_org_id;

  delete from public.messages m
   where v_org_id is not null
     and m.organization_id = v_org_id;

  delete from public.invitations i
   where v_org_id is not null
     and i.organization_id = v_org_id;

  delete from public.tickets t
   where v_org_id is not null
     and t.organization_id = v_org_id;

  delete from public.memberships m
   where v_org_id is not null
     and m.organization_id = v_org_id;

  delete from public.organization_slugs s
   where v_org_id is not null
     and s.organization_id = v_org_id;

  delete from public.organizations o
   where v_org_id is not null
     and o.id = v_org_id;

  delete from private.ticket_revisions r
   where v_org_id is not null
     and r.organization_id = v_org_id;

  delete from private.rate_limit_counters c
   where c.user_id = any(v_profile_ids);

  delete from public.profiles p
   where p.id = any(v_profile_ids);

  update private.demo_assignments a
     set domain_purged_at = now(),
         updated_at = now()
   where a.id = p_assignment_id
   returning * into v_row;

  return query select v_row.id, v_row.state, v_row.domain_purged_at;
end;
$$;

revoke all on function private.demo_purge_domain(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_purge_domain(uuid) to tcktr_app;

-- Finalise purge after domain purge and storage deletion, retaining the mapping
-- and starting a bounded grace window for late in-flight storage objects.
create or replace function private.demo_complete_purge(p_assignment_id uuid)
returns table (
  assignment_id uuid,
  state text,
  purged_at timestamptz,
  organization_ids jsonb,
  attachment_paths jsonb,
  avatar_paths jsonb
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.demo_assignments%rowtype;
  v_now timestamptz := now();
begin
  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;
  if not found then
    raise exception 'demo_assignment_not_found' using errcode = 'P0002';
  end if;

  if v_row.state = 'purged' then
    return query
      select
        v_row.id,
        v_row.state,
        v_row.purged_at,
        v_row.purge_organizations,
        v_row.purge_attachment_paths,
        v_row.purge_avatar_paths;
    return;
  end if;

  if v_row.state <> 'purging'
     or not v_row.snapshot_captured
     or v_row.purge_preflight_passed_at is null
     or v_row.domain_purged_at is null then
    raise exception 'demo_purge_domain_required' using errcode = '23514';
  end if;

  update private.demo_assignments a
     set state = 'purged',
         purged_at = coalesce(a.purged_at, v_now),
         storage_reconcile_until = coalesce(
           a.storage_reconcile_until,
           v_now + interval '15 minutes'
         ),
         updated_at = v_now
   where a.id = p_assignment_id
   returning * into v_row;

  return query
    select
      v_row.id,
      v_row.state,
      v_row.purged_at,
      v_row.purge_organizations,
      v_row.purge_attachment_paths,
      v_row.purge_avatar_paths;
end;
$$;

revoke all on function private.demo_complete_purge(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_complete_purge(uuid) to tcktr_app;

create or replace function private.demo_finish_storage_reconciliation(
  p_assignment_id uuid
)
returns table (
  assignment_id uuid,
  state text,
  storage_reconciled_at timestamptz,
  storage_reconcile_until timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.demo_assignments%rowtype;
  v_now timestamptz := now();
begin
  select *
    into v_row
    from private.demo_assignments a
   where a.id = p_assignment_id
   for update;
  if not found then
    raise exception 'demo_assignment_not_found' using errcode = 'P0002';
  end if;
  if v_row.state <> 'purged' then
    raise exception 'demo_assignment_not_purged' using errcode = '23514';
  end if;
  if v_row.storage_reconciled_at is null
     and v_row.storage_reconcile_until is not null
     and v_now >= v_row.storage_reconcile_until then
    update private.demo_assignments a
       set storage_reconciled_at = v_now,
           updated_at = v_now
     where a.id = p_assignment_id
     returning * into v_row;
  end if;
  return query
    select
      v_row.id,
      v_row.state,
      v_row.storage_reconciled_at,
      v_row.storage_reconcile_until;
end;
$$;

revoke all on function private.demo_finish_storage_reconciliation(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_finish_storage_reconciliation(uuid)
  to tcktr_app;

create or replace function private.demo_list_due_assignments(
  p_limit integer default 25
)
returns table (
  assignment_id uuid,
  state text,
  reason text,
  idle_expires_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz,
  purging_started_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_limit integer := coalesce(p_limit, 25);
begin
  if v_limit < 1 or v_limit > 100 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;

  return query
    select
      a.id,
      a.state,
      case
        when a.state = 'purging' then 'purging'
        when a.state = 'purged' then 'storage_reconciliation'
        when a.state = 'provisioning' then 'stale_provisioning'
        else 'expired'
      end,
      a.idle_expires_at,
      a.expires_at,
      a.created_at,
      a.purging_started_at
    from private.demo_assignments a
    where a.state = 'purging'
       or (a.state = 'purged' and a.storage_reconciled_at is null)
       or (
         a.state = 'active'
         and (
           a.expires_at is null
           or a.expires_at <= now()
           or a.idle_expires_at is null
           or a.idle_expires_at <= now()
         )
       )
       or (
         a.state = 'provisioning'
         and a.created_at <= now() - interval '5 minutes'
       )
    order by coalesce(a.purging_started_at, a.created_at) asc, a.id asc
    limit v_limit;
end;
$$;

revoke all on function private.demo_list_due_assignments(integer)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_list_due_assignments(integer)
  to tcktr_app;

create or replace function private.demo_reap_stale_provisioning(
  p_limit integer default 25
)
returns table (
  assignment_id uuid,
  state text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_limit integer := coalesce(p_limit, 25);
  v_now timestamptz := now();
  v_id uuid;
  v_state text;
begin
  if v_limit < 1 or v_limit > 100 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;

  for v_id in
    select a.id
      from private.demo_assignments a
     where a.state = 'provisioning'
       and a.created_at <= v_now - interval '5 minutes'
     order by a.created_at asc, a.id asc
     limit v_limit
     for update skip locked
  loop
    update private.demo_assignments a
       set state = 'purging',
           purging_started_at = coalesce(a.purging_started_at, v_now),
           snapshot_captured = true,
           purge_organizations = '[]'::jsonb,
           purge_attachment_paths = '[]'::jsonb,
           purge_avatar_paths = '[]'::jsonb,
           purge_preflight_passed_at = null,
           purge_preflight_failed_at = null,
           purge_preflight_result = '{}'::jsonb,
           updated_at = v_now
     where a.id = v_id
     returning a.state into v_state;
    return query select v_id, v_state;
  end loop;
end;
$$;

revoke all on function private.demo_reap_stale_provisioning(integer)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_reap_stale_provisioning(integer)
  to tcktr_app;
