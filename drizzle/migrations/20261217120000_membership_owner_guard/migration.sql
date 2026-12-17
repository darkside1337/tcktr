-- Ponytail audit finding 1: an active owner membership cannot be moved to
-- another user, organisation or id, and tcktr_app may only change role/status.

create or replace function private.protect_single_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and old.status = 'active' then
    if new.id is distinct from old.id
       or new.user_id is distinct from old.user_id
       or new.organization_id is distinct from old.organization_id
       or new.role is distinct from old.role
       or new.status is distinct from old.status then
      raise exception 'the active owner membership cannot be changed' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke update on table public.memberships from tcktr_app;
grant update (role, status) on table public.memberships to tcktr_app;
