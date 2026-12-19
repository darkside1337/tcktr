-- Audit Batch 3 #7: an organisation-wide ticket revision counter so the
-- dashboard and queue freshness probes read one row instead of re-running the
-- full-organisation counts aggregate every 30 seconds.
--
-- The counter is a private one-row-per-organisation table, never a column on
-- public.organizations (customers can read that table). It follows the
-- private.rate_limit_counters style: owned by postgres, FORCE RLS with no
-- policies, and no privilege for any API or app role. Reads go through the
-- SECURITY DEFINER helper below, which keeps the active-staff check.
--
-- Statement-level transition-table triggers bump each affected organisation
-- exactly once per statement (never per row). The conditional upsert makes
-- concurrent writers serialise on the counter row instead of losing updates.
-- If hot-organisation lock waits ever appear, the documented fallback is an
-- append-only revision log, not a wider lock.

create table private.ticket_revisions (
  organization_id uuid primary key
    references public.organizations (id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0)
);

alter table private.ticket_revisions enable row level security;
alter table private.ticket_revisions force row level security;

revoke all on table private.ticket_revisions
  from public, anon, authenticated, service_role, tcktr_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'tcktr_login') then
    revoke all on table private.ticket_revisions from tcktr_login;
  end if;
end
$$;

-- Existing organisations start at 0; the trigger's upsert creates a row for a
-- new organisation on its first ticket write, and the reader treats a missing
-- row as 0.
insert into private.ticket_revisions (organization_id, revision)
select o.id, 0
  from public.organizations o
on conflict (organization_id) do nothing;

-- Bump once per statement for every organisation that had affected rows.
-- UPDATE unions old and new organisation ids so a moved ticket bumps both.
--
-- Lock-order rule: any function that writes public.tickets in more than one
-- statement must first lock all affected tickets in one complete statement
-- ordered by (organization_id, id). This trigger takes the organisation
-- counter lock on the first ticket write and holds it to commit, so a
-- statement-at-a-time writer that also waits on a later ticket row can close a
-- wait cycle with a concurrent writer. P-23
-- (private.enforce_membership_status_side_effects) and P-7
-- (private.delete_account) are the current examples.
create or replace function private.bump_ticket_revision()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into private.ticket_revisions (organization_id, revision)
    select organization_id, 1
      from (select distinct organization_id from new_rows) as affected
    on conflict (organization_id)
    do update set revision = private.ticket_revisions.revision + 1;
  elsif tg_op = 'UPDATE' then
    insert into private.ticket_revisions (organization_id, revision)
    select organization_id, 1
      from (
        select organization_id from old_rows
        union
        select organization_id from new_rows
      ) as affected
    on conflict (organization_id)
    do update set revision = private.ticket_revisions.revision + 1;
  else
    insert into private.ticket_revisions (organization_id, revision)
    select organization_id, 1
      from (select distinct organization_id from old_rows) as affected
    on conflict (organization_id)
    do update set revision = private.ticket_revisions.revision + 1;
  end if;

  return null;
end;
$$;

revoke all on function private.bump_ticket_revision()
  from public, anon, authenticated, service_role;
grant execute on function private.bump_ticket_revision() to tcktr_app;

-- One trigger per event: Postgres allows a transition table only in a trigger
-- for a single event, so three triggers share the one function.
create trigger tickets_bump_revision_insert
  after insert on public.tickets
  referencing new table as new_rows
  for each statement execute function private.bump_ticket_revision();

create trigger tickets_bump_revision_update
  after update on public.tickets
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.bump_ticket_revision();

create trigger tickets_bump_revision_delete
  after delete on public.tickets
  referencing old table as old_rows
  for each statement execute function private.bump_ticket_revision();

-- Reader: no user-id argument, active staff only, missing row reads as 0.
create or replace function private.ticket_revision(p_organization_id uuid)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_revision bigint;
begin
  if not private.is_active_staff(p_organization_id) then
    return null;
  end if;

  select r.revision
    into v_revision
    from private.ticket_revisions r
   where r.organization_id = p_organization_id;

  return coalesce(v_revision, 0);
end;
$$;

revoke all on function private.ticket_revision(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.ticket_revision(uuid) to tcktr_app;
