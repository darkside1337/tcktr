-- Security objects: roles, grants, RLS policies, SECURITY DEFINER helpers and
-- structural triggers. SPEC §6/§7/§8 own the contract; this migration is the
-- reviewed SQL half that Drizzle's declarative schema cannot express.
--
-- Default deny: every public table is ENABLE + FORCE RLS and its only grantee
-- is tcktr_app. tcktr_login (created by scripts/db/bootstrap-local.mjs) holds
-- no direct privileges, so an unwrapped query fails with 42501.

-- Roles -----------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'tcktr_app') then
    create role tcktr_app nologin noinherit;
  end if;
end
$$;
alter role tcktr_app nologin noinherit nobypassrls;

-- Private schema and helpers --------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;
grant usage on schema private to tcktr_app;

create or replace function private.current_user_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_value text;
  v_claims text;
begin
  v_value := nullif(current_setting('request.jwt.claim.sub', true), '');
  if v_value is not null and v_value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_value := null;
  end if;
  if v_value is null then
    v_claims := nullif(current_setting('request.jwt.claims', true), '');
    if v_claims is not null then
      begin
        v_value := nullif(v_claims::jsonb ->> 'sub', '');
      exception
        when others then
          v_value := null;
      end;
    end if;
  end if;
  if v_value is null or v_value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return v_value::uuid;
end;
$$;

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
  );
$$;

create or replace function private.can_view_ticket(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tickets t
    where t.id = p_ticket_id
      and (
        private.is_active_staff(t.organization_id)
        or (
          t.customer_user_id = private.current_user_id()
          and private.is_active_customer(t.organization_id)
        )
      )
  );
$$;

create or replace function private.ensure_profile(p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  insert into public.profiles (id, display_name)
  values (v_user_id, coalesce(nullif(btrim(p_display_name), ''), 'User'))
  on conflict (id) do nothing;
end;
$$;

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
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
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

-- Structural triggers ---------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function private.protect_single_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and old.status = 'active' then
    if new.role is distinct from old.role or new.status is distinct from old.status then
      raise exception 'the active owner membership cannot be changed' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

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

create or replace function private.reject_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'audit_events is append-only' using errcode = '42501';
end;
$$;

-- Grants ----------------------------------------------------------------------
revoke all on all functions in schema private from public, anon, authenticated, service_role;
grant execute on all functions in schema private to tcktr_app;

revoke all on table
  public.profiles,
  public.organizations,
  public.organization_slugs,
  public.memberships,
  public.invitations,
  public.tickets,
  public.messages,
  public.message_attachments,
  public.audit_events,
  public.notifications
from public, anon, authenticated, service_role;

grant usage on schema public to tcktr_app;

grant select on table
  public.profiles,
  public.organizations,
  public.organization_slugs,
  public.memberships,
  public.invitations,
  public.tickets,
  public.messages,
  public.message_attachments,
  public.audit_events,
  public.notifications
to tcktr_app;

grant insert on table
  public.invitations,
  public.tickets,
  public.messages,
  public.message_attachments,
  public.audit_events
to tcktr_app;

grant update on table
  public.profiles,
  public.organizations,
  public.memberships,
  public.invitations,
  public.tickets,
  public.message_attachments,
  public.notifications
to tcktr_app;

-- Future objects created by the migration role must not inherit the Supabase
-- Data API grants either.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema private
  revoke execute on functions from public;
alter default privileges for role postgres in schema private
  grant execute on functions to tcktr_app;

-- Row level security ----------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.organizations enable row level security;
alter table public.organizations force row level security;
alter table public.organization_slugs enable row level security;
alter table public.organization_slugs force row level security;
alter table public.memberships enable row level security;
alter table public.memberships force row level security;
alter table public.invitations enable row level security;
alter table public.invitations force row level security;
alter table public.tickets enable row level security;
alter table public.tickets force row level security;
alter table public.messages enable row level security;
alter table public.messages force row level security;
alter table public.message_attachments enable row level security;
alter table public.message_attachments force row level security;
alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;
alter table public.notifications enable row level security;
alter table public.notifications force row level security;

-- Policies --------------------------------------------------------------------
create policy profiles_select on public.profiles
  for select to tcktr_app
  using (
    id = (select private.current_user_id())
    or exists (
      select 1
      from public.memberships m
      where m.user_id = profiles.id
        and (select private.is_active_staff(m.organization_id))
    )
    or exists (
      select 1
      from public.tickets t
      join public.memberships viewer
        on viewer.organization_id = t.organization_id
       and viewer.user_id = t.customer_user_id
      where viewer.user_id = (select private.current_user_id())
        and viewer.role = 'customer'
        and viewer.status = 'active'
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
  );

create policy profiles_update on public.profiles
  for update to tcktr_app
  using (id = (select private.current_user_id()))
  with check (id = (select private.current_user_id()));

create policy organizations_select on public.organizations
  for select to tcktr_app
  using (
    (select private.is_active_staff(id))
    or (select private.is_active_customer(id))
  );

create policy organizations_update on public.organizations
  for update to tcktr_app
  using ((select private.is_active_admin_or_owner(id)))
  with check ((select private.is_active_admin_or_owner(id)));

create policy organization_slugs_select on public.organization_slugs
  for select to tcktr_app
  using (
    (select private.is_active_staff(organization_id))
    or (select private.is_active_customer(organization_id))
  );

create policy memberships_select on public.memberships
  for select to tcktr_app
  using (
    user_id = (select private.current_user_id())
    or (select private.is_active_staff(organization_id))
  );

create policy memberships_update on public.memberships
  for update to tcktr_app
  using ((select private.is_active_admin_or_owner(organization_id)))
  with check ((select private.is_active_admin_or_owner(organization_id)));

create policy invitations_select on public.invitations
  for select to tcktr_app
  using ((select private.is_active_admin_or_owner(organization_id)));

create policy invitations_insert on public.invitations
  for insert to tcktr_app
  with check (
    (select private.is_active_admin_or_owner(organization_id))
    and invited_by = (select private.current_user_id())
  );

create policy invitations_update on public.invitations
  for update to tcktr_app
  using ((select private.is_active_admin_or_owner(organization_id)))
  with check ((select private.is_active_admin_or_owner(organization_id)));

create policy tickets_select on public.tickets
  for select to tcktr_app
  using (
    (select private.is_active_staff(organization_id))
    or (
      customer_user_id = (select private.current_user_id())
      and (select private.is_active_customer(organization_id))
    )
  );

create policy tickets_insert on public.tickets
  for insert to tcktr_app
  with check (
    customer_user_id = (select private.current_user_id())
    and (select private.is_active_customer(organization_id))
  );

create policy tickets_update on public.tickets
  for update to tcktr_app
  using (
    (select private.is_active_staff(organization_id))
    or (
      customer_user_id = (select private.current_user_id())
      and (select private.is_active_customer(organization_id))
    )
  )
  with check (
    (select private.is_active_staff(organization_id))
    or (
      customer_user_id = (select private.current_user_id())
      and (select private.is_active_customer(organization_id))
    )
  );

create policy messages_select on public.messages
  for select to tcktr_app
  using (
    (visibility = 'public' and (select private.can_view_ticket(ticket_id)))
    or (
      visibility = 'internal'
      and (select private.is_active_staff(organization_id))
    )
  );

create policy messages_insert on public.messages
  for insert to tcktr_app
  with check (
    author_user_id = (select private.current_user_id())
    and (select private.can_view_ticket(ticket_id))
    and (
      visibility = 'public'
      or (select private.is_active_staff(organization_id))
    )
  );

create policy message_attachments_select on public.message_attachments
  for select to tcktr_app
  using (
    (
      status = 'pending'
      and uploaded_by = (select private.current_user_id())
    )
    or (
      status = 'available'
      and exists (
        select 1
        from public.messages m
        where m.organization_id = message_attachments.organization_id
          and m.id = message_attachments.message_id
          and (
            (m.visibility = 'public' and (select private.can_view_ticket(m.ticket_id)))
            or (m.visibility = 'internal' and (select private.is_active_staff(m.organization_id)))
          )
      )
    )
  );

create policy message_attachments_insert on public.message_attachments
  for insert to tcktr_app
  with check (
    uploaded_by = (select private.current_user_id())
    and status = 'pending'
    and message_id is null
    and (
      (select private.is_active_staff(organization_id))
      or (select private.is_active_customer(organization_id))
    )
  );

create policy message_attachments_update on public.message_attachments
  for update to tcktr_app
  using (
    uploaded_by = (select private.current_user_id())
    and status in ('pending', 'expired')
  )
  with check (
    uploaded_by = (select private.current_user_id())
    and status in ('pending', 'available', 'expired')
  );

create policy audit_events_select on public.audit_events
  for select to tcktr_app
  using (
    (
      ticket_id is not null
      and (select private.is_active_staff(organization_id))
    )
    or (
      ticket_id is not null
      and event_type in ('ticket.created', 'ticket.status_changed')
      and (select private.can_view_ticket(ticket_id))
    )
    or (
      ticket_id is null
      and (select private.is_active_admin_or_owner(organization_id))
    )
  );

create policy audit_events_insert on public.audit_events
  for insert to tcktr_app
  with check (
    (
      actor_type = 'user'
      and actor_user_id = (select private.current_user_id())
      and (
        (select private.is_active_staff(organization_id))
        or (
          event_type in ('ticket.created', 'ticket.status_changed')
          and (select private.can_view_ticket(entity_id))
        )
      )
    )
    or (
      actor_type = 'system'
      and actor_user_id is null
      and (select private.is_active_staff(organization_id))
    )
  );

create policy notifications_select on public.notifications
  for select to tcktr_app
  using (
    recipient_user_id = (select private.current_user_id())
    and (
      (select private.is_active_staff(organization_id))
      or (select private.is_active_customer(organization_id))
    )
    and (
      ticket_id is null
      or (select private.can_view_ticket(ticket_id))
    )
  );

create policy notifications_update on public.notifications
  for update to tcktr_app
  using (
    recipient_user_id = (select private.current_user_id())
    and (
      (select private.is_active_staff(organization_id))
      or (select private.is_active_customer(organization_id))
    )
    and (
      ticket_id is null
      or (select private.can_view_ticket(ticket_id))
    )
  )
  with check (
    recipient_user_id = (select private.current_user_id())
    and (
      (select private.is_active_staff(organization_id))
      or (select private.is_active_customer(organization_id))
    )
    and (
      ticket_id is null
      or (select private.can_view_ticket(ticket_id))
    )
  );

-- Structural triggers ---------------------------------------------------------
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

create trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function private.set_updated_at();

create trigger memberships_set_updated_at
  before update on public.memberships
  for each row execute function private.set_updated_at();

create trigger tickets_set_updated_at
  before update on public.tickets
  for each row execute function private.set_updated_at();

create trigger memberships_protect_single_owner
  before update on public.memberships
  for each row execute function private.protect_single_owner();

create trigger tickets_enforce_membership_roles
  before insert or update of organization_id, customer_user_id, assignee_user_id
  on public.tickets
  for each row execute function private.enforce_ticket_membership_roles();

create trigger audit_events_append_only
  before update or delete on public.audit_events
  for each row execute function private.reject_audit_mutation();
