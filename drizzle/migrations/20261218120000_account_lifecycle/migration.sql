-- S-11 account lifecycle: P-23 membership status side effects, P-7 account
-- deletion/anonymisation, the private avatars bucket and the policy
-- replacements for membership admin events and deleted-profile updates.
--
-- P-23 and P-7 are SECURITY DEFINER, owned by postgres, pinned
-- search_path = '', take no user-id argument, revoke all from
-- PUBLIC/anon/authenticated/service_role and grant EXECUTE only to tcktr_app.

-- P-23: structural side effects of an active membership leaving active status.
create or replace function private.enforce_membership_status_side_effects()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ticket record;
begin
  if old.status <> 'active'
     or new.status not in ('suspended', 'removed', 'deleted_user') then
    return new;
  end if;

  -- The membership row is still active while this BEFORE UPDATE trigger runs,
  -- so the ticket trigger's active-staff actor check still succeeds for
  -- self-suspend and P-7 self-deletion.
  for v_ticket in
    select t.id, t.organization_id, t.assignee_user_id
      from public.tickets t
     where t.organization_id = new.organization_id
       and t.assignee_user_id = new.user_id
       and t.status <> 'closed'
     order by t.id
     for update
  loop
    update public.tickets
       set assignee_user_id = null,
           version = version + 1,
           updated_at = now()
     where id = v_ticket.id;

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
      v_ticket.organization_id,
      v_ticket.id,
      null,
      'system',
      'ticket',
      v_ticket.id,
      'ticket.unassigned',
      jsonb_build_object(
        'from_assignee_user_id', v_ticket.assignee_user_id,
        'to_assignee_user_id', null
      )
    );
  end loop;

  return new;
end;
$$;

revoke all on function private.enforce_membership_status_side_effects()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_membership_status_side_effects()
  to tcktr_app;

create trigger memberships_apply_status_side_effects
  before update of status on public.memberships
  for each row
  when (old.status = 'active' and new.status in ('suspended', 'removed', 'deleted_user'))
  execute function private.enforce_membership_status_side_effects();

-- P-7: account deletion and anonymisation (OD-10).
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
  v_membership record;
  v_invitation record;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;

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

  select p.avatar_path
    into v_avatar_path
    from public.profiles p
   where p.id = v_user_id;
  if not found then
    raise exception 'profile_not_found' using errcode = 'P0002';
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

  update public.profiles
     set is_deleted = true,
         display_name = 'Deleted User',
         avatar_path = null,
         updated_at = now()
   where id = v_user_id;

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

-- Private avatars bucket (no storage.objects policy is added for it).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- audit_events_insert adds the admin/owner org-level membership action events
-- and invitation.revoked; system events and membership.account_deleted stay
-- definer-only.
drop policy if exists audit_events_insert on public.audit_events;
create policy audit_events_insert on public.audit_events
  for insert to tcktr_app
  with check (
    actor_type = 'user'
    and actor_user_id = (select private.current_user_id())
    and (
      (
        organization_id in (select * from private.my_active_staff_org_ids())
        and ticket_id is not null
        and event_type in (
          'ticket.assigned',
          'ticket.unassigned',
          'ticket.status_changed',
          'ticket.priority_changed'
        )
      )
      or (
        event_type in ('ticket.created', 'ticket.status_changed')
        and ticket_id in (select * from private.my_customer_ticket_ids())
      )
      or (
        organization_id in (
          select * from private.my_active_admin_or_owner_org_ids()
        )
        and ticket_id is null
        and event_type in (
          'invitation.created',
          'invitation.regenerated',
          'invitation.revoked',
          'membership.role_changed',
          'membership.suspended',
          'membership.removed',
          'membership.reactivated'
        )
      )
    )
  );

-- Deleted profiles can no longer be updated.
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to tcktr_app
  using (
    id = (select private.current_user_id())
    and is_deleted = false
  )
  with check (
    id = (select private.current_user_id())
    and is_deleted = false
  );
