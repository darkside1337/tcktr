-- Organisation slug history: a structural AFTER UPDATE OF slug trigger appends
-- the new slug to public.organization_slugs. The table stays SELECT-only for
-- tcktr_app (SPEC §6.5 P-10, §8.2 ORG-11, ADR-0017). Creation remains the
-- create_organization definer, which inserts the current slug itself.

create or replace function private.record_organization_slug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select s.organization_id
    into v_owner
    from public.organization_slugs s
   where s.slug = new.slug;

  if found then
    if v_owner <> new.id then
      raise exception 'slug belongs to another organisation' using errcode = '23505';
    end if;
    return new;
  end if;

  insert into public.organization_slugs (slug, organization_id)
  values (new.slug, new.id);

  return new;
end;
$$;

revoke all on function private.record_organization_slug()
  from public, anon, authenticated, service_role;
grant execute on function private.record_organization_slug() to tcktr_app;

create trigger organizations_record_slug
  after update of slug on public.organizations
  for each row
  when (new.slug is distinct from old.slug)
  execute function private.record_organization_slug();
