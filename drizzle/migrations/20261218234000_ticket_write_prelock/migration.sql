-- Audit Batch 3 #7 follow-up: ticket write pre-locking for P-23 and P-7.
--
-- The statement-level ticket revision counter takes an organisation's counter
-- row lock on the first ticket write of a transaction and holds it until
-- commit. A function that writes tickets one at a time can therefore hold the
-- counter while waiting for a later ticket row that a concurrent writer holds,
-- and that writer then waits on the counter: deadlock (40P01).
--
-- Both functions now take every row lock they will need, in one ordered
-- statement, before the first ticket write. P-23 keeps its per-ticket loop and
-- audit/notification behaviour; this migration only adds the pre-locks.
--
-- Lock order: memberships -> tickets -> counter.
-- private.delete_account() locks its affected memberships first (the same set
-- and order as its loop), then every ticket P-23 will unassign ordered by
-- (organization_id, id). P-23 locks one organisation's tickets ordered by id.
-- Locking tickets before memberships would invert that order against a
-- concurrent suspension of the same user.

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

  -- Lock every ticket the loop below will touch in one ordered statement,
  -- before the first update takes the counter lock.
  perform 1
    from public.tickets t
   where t.organization_id = new.organization_id
     and t.assignee_user_id = new.user_id
     and t.status <> 'closed'
   order by t.id
     for update;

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
