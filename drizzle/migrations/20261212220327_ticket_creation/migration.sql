-- Ticket creation: atomic per-organisation numbering and the persistent
-- per-user rate limiter (SPEC §6.5 P-12/P-13, ADR-0019).
--
-- Both helpers are SECURITY DEFINER, owned by postgres, pinned
-- search_path = '', take no user-id argument and grant EXECUTE only to
-- tcktr_app. The counter table lives in private and has no API grant.

-- P-13: private per-user rate-limit counter ----------------------------------
create table private.rate_limit_counters (
  user_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  count integer not null check (count > 0),
  primary key (user_id, bucket, window_start)
);

alter table private.rate_limit_counters enable row level security;
alter table private.rate_limit_counters force row level security;

revoke all on table private.rate_limit_counters
  from public, anon, authenticated, service_role, tcktr_app;

-- P-13: consume one slot for the current user and bucket ---------------------
create or replace function private.consume_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_window_start timestamptz;
  v_count integer;
  v_retry_after integer;
begin
  v_user_id := private.current_user_id();
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = '28000';
  end if;
  if p_limit is null or p_limit <= 0 then
    raise exception 'rate limit must be positive' using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds <= 0 then
    raise exception 'rate limit window must be positive' using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );

  -- Only the same user/bucket's older windows are pruned; the current window
  -- is never deleted.
  delete from private.rate_limit_counters
   where user_id = v_user_id
     and bucket = p_bucket
     and window_start < v_window_start;

  insert into private.rate_limit_counters (user_id, bucket, window_start, count)
  values (v_user_id, p_bucket, v_window_start, 1)
  on conflict (user_id, bucket, window_start)
  do update set count = private.rate_limit_counters.count + 1
  returning count into v_count;

  if v_count <= p_limit then
    return 0;
  end if;

  v_retry_after := ceil(
    extract(epoch from (
      v_window_start + make_interval(secs => p_window_seconds) - now()
    ))
  )::integer;

  if v_retry_after < 1 then
    v_retry_after := 1;
  end if;

  return v_retry_after;
end;
$$;

revoke all on function private.consume_rate_limit(text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function private.consume_rate_limit(text, integer, integer)
  to tcktr_app;

-- P-12: assign the next number inside the insert, or reconcile an explicit one.
create or replace function private.assign_ticket_number()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_number integer;
begin
  v_user_id := private.current_user_id();
  if v_user_id is not null then
    if new.customer_user_id is distinct from v_user_id
       or not private.is_active_customer(new.organization_id) then
      raise exception 'ticket customer must be the current active customer' using errcode = '42501';
    end if;
  end if;

  if new.number is null then
    update public.organizations
       set next_ticket_number = next_ticket_number + 1
     where id = new.organization_id
     returning next_ticket_number - 1 into v_number;

    if v_number is null then
      raise exception 'organisation not found' using errcode = '23503';
    end if;

    new.number := v_number;
  else
    update public.organizations
       set next_ticket_number = greatest(next_ticket_number, new.number + 1)
     where id = new.organization_id;
  end if;

  return new;
end;
$$;

revoke all on function private.assign_ticket_number()
  from public, anon, authenticated, service_role;
grant execute on function private.assign_ticket_number() to tcktr_app;

create trigger tickets_assign_number
  before insert on public.tickets
  for each row execute function private.assign_ticket_number();
