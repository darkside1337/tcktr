-- Phase 5-2 Finding 6: replace per-row SECURITY DEFINER boolean policy helpers
-- with uncorrelated STABLE SECURITY DEFINER set-returning membership/ticket
-- predicates. Policy names, roles and commands stay unchanged. Existing
-- boolean helpers remain for triggers, application RPCs, P-6/P-8/P-20 storage/
-- authenticated paths and tests.
--
-- All new helpers: owner postgres, STABLE SECURITY DEFINER, search_path = '',
-- no user-id argument, EXECUTE only to tcktr_app.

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
    and m.role in ('owner', 'admin', 'agent');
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
    and m.role in ('owner', 'admin');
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
    and m.role = 'customer';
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

-- profiles_select -------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to tcktr_app
  using (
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
  );

-- organizations ---------------------------------------------------------------
drop policy if exists organizations_select on public.organizations;
create policy organizations_select on public.organizations
  for select to tcktr_app
  using (
    id in (select * from private.my_active_staff_org_ids())
    or id in (select * from private.my_active_customer_org_ids())
  );

drop policy if exists organizations_update on public.organizations;
create policy organizations_update on public.organizations
  for update to tcktr_app
  using (id in (select * from private.my_active_admin_or_owner_org_ids()))
  with check (id in (select * from private.my_active_admin_or_owner_org_ids()));

-- organization_slugs ----------------------------------------------------------
drop policy if exists organization_slugs_select on public.organization_slugs;
create policy organization_slugs_select on public.organization_slugs
  for select to tcktr_app
  using (
    organization_id in (select * from private.my_active_staff_org_ids())
    or organization_id in (select * from private.my_active_customer_org_ids())
  );

-- memberships -----------------------------------------------------------------
drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships
  for select to tcktr_app
  using (
    user_id = (select private.current_user_id())
    or organization_id in (select * from private.my_active_staff_org_ids())
  );

drop policy if exists memberships_update on public.memberships;
create policy memberships_update on public.memberships
  for update to tcktr_app
  using (organization_id in (select * from private.my_active_admin_or_owner_org_ids()))
  with check (organization_id in (select * from private.my_active_admin_or_owner_org_ids()));

-- invitations -----------------------------------------------------------------
drop policy if exists invitations_select on public.invitations;
create policy invitations_select on public.invitations
  for select to tcktr_app
  using (organization_id in (select * from private.my_active_admin_or_owner_org_ids()));

drop policy if exists invitations_insert on public.invitations;
create policy invitations_insert on public.invitations
  for insert to tcktr_app
  with check (
    organization_id in (select * from private.my_active_admin_or_owner_org_ids())
    and invited_by = (select private.current_user_id())
  );

drop policy if exists invitations_update on public.invitations;
create policy invitations_update on public.invitations
  for update to tcktr_app
  using (organization_id in (select * from private.my_active_admin_or_owner_org_ids()))
  with check (organization_id in (select * from private.my_active_admin_or_owner_org_ids()));

-- tickets ---------------------------------------------------------------------
drop policy if exists tickets_select on public.tickets;
create policy tickets_select on public.tickets
  for select to tcktr_app
  using (
    organization_id in (select * from private.my_active_staff_org_ids())
    or (
      customer_user_id = (select private.current_user_id())
      and organization_id in (select * from private.my_active_customer_org_ids())
    )
  );

drop policy if exists tickets_insert on public.tickets;
create policy tickets_insert on public.tickets
  for insert to tcktr_app
  with check (
    customer_user_id = (select private.current_user_id())
    and organization_id in (select * from private.my_active_customer_org_ids())
  );

drop policy if exists tickets_update on public.tickets;
create policy tickets_update on public.tickets
  for update to tcktr_app
  using (
    organization_id in (select * from private.my_active_staff_org_ids())
    or (
      customer_user_id = (select private.current_user_id())
      and organization_id in (select * from private.my_active_customer_org_ids())
    )
  )
  with check (
    organization_id in (select * from private.my_active_staff_org_ids())
    or (
      customer_user_id = (select private.current_user_id())
      and organization_id in (select * from private.my_active_customer_org_ids())
    )
  );

-- messages --------------------------------------------------------------------
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to tcktr_app
  using (
    (
      visibility = 'public'
      and (
        organization_id in (select * from private.my_active_staff_org_ids())
        or ticket_id in (select * from private.my_customer_ticket_ids())
      )
    )
    or (
      visibility = 'internal'
      and organization_id in (select * from private.my_active_staff_org_ids())
    )
  );

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to tcktr_app
  with check (
    author_user_id = (select private.current_user_id())
    and (
      organization_id in (select * from private.my_active_staff_org_ids())
      or ticket_id in (select * from private.my_customer_ticket_ids())
    )
    and (
      visibility = 'public'
      or organization_id in (select * from private.my_active_staff_org_ids())
    )
  );

-- message_attachments ---------------------------------------------------------
drop policy if exists message_attachments_select on public.message_attachments;
create policy message_attachments_select on public.message_attachments
  for select to tcktr_app
  using (
    (
      status in ('pending', 'expired', 'reclaimed')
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
            (
              m.visibility = 'public'
              and (
                m.organization_id in (select * from private.my_active_staff_org_ids())
                or m.ticket_id in (select * from private.my_customer_ticket_ids())
              )
            )
            or (
              m.visibility = 'internal'
              and m.organization_id in (select * from private.my_active_staff_org_ids())
            )
          )
      )
    )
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
  );

-- audit_events_select (audit_events_insert intentionally unchanged) -----------
drop policy if exists audit_events_select on public.audit_events;
create policy audit_events_select on public.audit_events
  for select to tcktr_app
  using (
    (
      ticket_id is not null
      and organization_id in (select * from private.my_active_staff_org_ids())
    )
    or (
      ticket_id is not null
      and event_type in ('ticket.created', 'ticket.status_changed')
      and (
        organization_id in (select * from private.my_active_staff_org_ids())
        or ticket_id in (select * from private.my_customer_ticket_ids())
      )
    )
    or (
      ticket_id is null
      and organization_id in (select * from private.my_active_admin_or_owner_org_ids())
    )
  );

-- notifications (notifications_select_authenticated intentionally unchanged) --
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select to tcktr_app
  using (
    recipient_user_id = (select private.current_user_id())
    and (
      organization_id in (select * from private.my_active_staff_org_ids())
      or organization_id in (select * from private.my_active_customer_org_ids())
    )
    and (
      ticket_id is null
      or organization_id in (select * from private.my_active_staff_org_ids())
      or ticket_id in (select * from private.my_customer_ticket_ids())
    )
  );

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to tcktr_app
  using (
    recipient_user_id = (select private.current_user_id())
    and (
      organization_id in (select * from private.my_active_staff_org_ids())
      or organization_id in (select * from private.my_active_customer_org_ids())
    )
    and (
      ticket_id is null
      or organization_id in (select * from private.my_active_staff_org_ids())
      or ticket_id in (select * from private.my_customer_ticket_ids())
    )
  )
  with check (
    recipient_user_id = (select private.current_user_id())
    and (
      organization_id in (select * from private.my_active_staff_org_ids())
      or organization_id in (select * from private.my_active_customer_org_ids())
    )
    and (
      ticket_id is null
      or organization_id in (select * from private.my_active_staff_org_ids())
      or ticket_id in (select * from private.my_customer_ticket_ids())
    )
  );
