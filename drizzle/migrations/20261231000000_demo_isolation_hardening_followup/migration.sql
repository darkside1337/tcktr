-- Follow-up hardening for Showcase demo isolation:
--   1. backfill legacy purged assignments and make storage reconciliation
--      bounded/completable for null lifecycle columns;
--   2. scope-check own membership reads and own terminal attachment reads;
--   3. close null-claims trigger gaps for demo attachments/avatars;
--   4. fail closed demo identity metadata for non-active statuses;
--   5. reject a persona UID in another slot of the same assignment;
--   6. drop the unused my_real_admin_or_owner_org_ids helper.

-- H1: pre-hardening purged rows have null storage reconciliation columns and
-- would otherwise be listed as due forever, starving the sweep queue.
update private.demo_assignments a
   set storage_reconcile_until = coalesce(
         a.storage_reconcile_until,
         a.purged_at,
         a.updated_at,
         a.created_at,
         now()
       ),
       storage_reconciled_at = coalesce(
         a.storage_reconciled_at,
         a.purged_at,
         a.updated_at,
         a.created_at,
         now()
       ),
       updated_at = now()
 where a.state = 'purged'
   and (
     a.storage_reconcile_until is null
     or a.storage_reconciled_at is null
   );

-- M1: own-row visibility must still respect demo/real scope pairing.
drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships
  for select to tcktr_app
  using (
    (
      user_id = (select private.current_user_id())
      and private.current_user_can_read()
      and private.membership_scope_visible(user_id, organization_id)
    )
    or (
      organization_id in (select * from private.my_active_staff_org_ids())
      and private.membership_scope_visible(user_id, organization_id)
    )
  );

-- M2: own pending/expired/reclaimed attachment metadata is only visible to a
-- verified real identity in a non-demo organisation.
drop policy if exists message_attachments_select on public.message_attachments;
create policy message_attachments_select on public.message_attachments
  for select to tcktr_app
  using (
    (
      status in ('pending', 'expired', 'reclaimed')
      and uploaded_by = (select private.current_user_id())
      and private.current_user_is_real()
      and not private.is_demo_organization(organization_id)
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

-- L1: demo attachment writes are rejected unconditionally, including trusted
-- null-claims/service-role connections. Real-org maintenance is preserved.
create or replace function private.enforce_demo_attachment_upload()
returns trigger
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.is_demo_organization(new.organization_id) then
    raise exception 'demo_attachments_forbidden' using errcode = '42501';
  end if;
  if private.current_user_id() is not null
     and private.demo_identity_status(private.current_user_id()) <> 'real' then
    raise exception 'demo_attachments_forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- L1: avatar_path cannot be set or changed on a demo identity/profile even
-- through trusted null-claims service-role connections, and a non-real caller
-- cannot change any avatar_path. Real uploads/removals and purge deletes work.
create or replace function private.enforce_demo_profile_avatar()
returns trigger
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_changed boolean;
begin
  if tg_op = 'INSERT' then
    v_changed := new.avatar_path is not null;
  else
    v_changed := new.avatar_path is distinct from old.avatar_path;
  end if;

  if v_changed then
    if private.demo_identity_status(new.id) <> 'real' then
      raise exception 'demo_avatar_forbidden' using errcode = '42501';
    end if;
    if private.current_user_id() is not null
       and private.demo_identity_status(private.current_user_id()) <> 'real' then
      raise exception 'demo_avatar_forbidden' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- L2: assignment/organisation/persona metadata is returned only for valid
-- active or provisioning demo identities; every other status returns nulls.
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
begin
  v_subject := private.current_user_id();
  if v_subject is null then
    return;
  end if;
  v_status := private.demo_identity_status(v_subject);
  if v_status not in ('active_demo', 'provisioning_demo') then
    return query
      select v_status, null::uuid, null::uuid, null::text, null::text,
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
    return query
      select v_status, null::uuid, null::uuid, null::text, null::text,
             null::text, null::timestamptz, null::timestamptz;
    return;
  end if;

  if v_row.customer_user_id = v_subject then
    v_persona := 'customer';
  elsif v_row.agent_user_id = v_subject then
    v_persona := 'agent';
  else
    v_persona := 'owner';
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

-- L3: reject the same Auth UID occupying another persona slot of the same
-- assignment in addition to other assignments.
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

  if (p_persona <> 'customer' and v_row.customer_user_id = p_persona_uid)
     or (p_persona <> 'agent' and v_row.agent_user_id = p_persona_uid)
     or (p_persona <> 'owner' and v_row.owner_user_id = p_persona_uid) then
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

-- Drop dead helper not referenced by any policy, query or trigger.
drop function if exists private.my_real_admin_or_owner_org_ids();

-- H1: harden purge completion/reconciliation/list for null lifecycle columns.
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
    if v_row.purged_at is null or v_row.storage_reconcile_until is null then
      update private.demo_assignments a
         set purged_at = coalesce(a.purged_at, v_now),
             storage_reconcile_until = coalesce(
               a.storage_reconcile_until,
               a.purged_at,
               v_now
             ),
             updated_at = v_now
       where a.id = p_assignment_id
       returning * into v_row;
    end if;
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
  if v_row.storage_reconcile_until is null then
    update private.demo_assignments a
       set storage_reconcile_until = coalesce(a.purged_at, v_now),
           updated_at = v_now
     where a.id = p_assignment_id
     returning * into v_row;
  end if;
  if v_row.storage_reconciled_at is null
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
       or (
         a.state = 'purged'
         and a.storage_reconciled_at is null
         and a.storage_reconcile_until is not null
       )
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
    order by
      case
        when a.state = 'purging' then 0
        when a.state in ('active', 'provisioning') then 1
        else 2
      end asc,
      coalesce(a.purging_started_at, a.created_at) asc,
      a.id asc
    limit v_limit;
end;
$$;
