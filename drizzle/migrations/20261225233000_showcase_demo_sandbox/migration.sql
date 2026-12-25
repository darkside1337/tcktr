-- Portfolio showcase sandbox registry, fixture baseline and lifecycle
-- operations.
--
-- Everything new lives in the private schema: two RLS/FORCE RLS tables with
-- no policies and no direct grants to any API or app role, plus SECURITY
-- DEFINER operations owned by postgres with pinned search_path = '' and
-- EXECUTE granted only to tcktr_app. Public tables, policies and grants are
-- not changed by this migration; the purge operations only delete rows.

-- Registry --------------------------------------------------------------------
create table private.demo_assignments (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  organization_id uuid,
  customer_user_id uuid,
  agent_user_id uuid,
  owner_user_id uuid,
  state text not null default 'provisioning'
    check (state in ('provisioning', 'active', 'purging', 'purged')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  activated_at timestamptz,
  idle_expires_at timestamptz,
  expires_at timestamptz,
  purging_started_at timestamptz,
  domain_purged_at timestamptz,
  purged_at timestamptz,
  snapshot_captured boolean not null default false,
  purge_organizations jsonb not null default '[]'::jsonb,
  purge_attachment_paths jsonb not null default '[]'::jsonb,
  purge_avatar_paths jsonb not null default '[]'::jsonb,
  check (
    idle_expires_at is null
    or expires_at is null
    or idle_expires_at <= expires_at
  )
);

create table private.demo_issuance (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  assignment_id uuid not null
    references private.demo_assignments(id) on delete cascade,
  issued_at timestamptz not null default now()
);

create index demo_assignments_state_idx
  on private.demo_assignments (state, created_at);
create index demo_issuance_ip_issued_idx
  on private.demo_issuance (ip_hash, issued_at desc);

alter table private.demo_assignments enable row level security;
alter table private.demo_assignments force row level security;
alter table private.demo_issuance enable row level security;
alter table private.demo_issuance force row level security;

revoke all on table private.demo_assignments
  from public, anon, authenticated, service_role, tcktr_app, tcktr_login;
revoke all on table private.demo_issuance
  from public, anon, authenticated, service_role, tcktr_app, tcktr_login;

-- Claim a provisioning slot atomically (global active cap 8, per-IP 10/hour).
create or replace function private.demo_claim_slot(
  p_token_hash text,
  p_ip_hash text
)
returns table (
  assignment_id uuid,
  token_hash text,
  created_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_assignment_id uuid;
  v_created_at timestamptz;
  v_active_count integer;
  v_ip_count integer;
  v_existing integer;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token_hash' using errcode = '22023';
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_ip_hash' using errcode = '22023';
  end if;

  -- One transaction-scoped lock serialises the global cap and per-IP
  -- decisions, so two concurrent claims cannot both observe spare capacity.
  perform pg_advisory_xact_lock(73310025);

  select count(*)::integer
    into v_existing
    from private.demo_assignments a
   where a.token_hash = p_token_hash;
  if v_existing > 0 then
    raise exception 'demo_token_already_claimed' using errcode = '23505';
  end if;

  select count(*)::integer
    into v_active_count
    from private.demo_assignments a
   where a.state in ('provisioning', 'active');
  if v_active_count >= 8 then
    raise exception 'demo_capacity_reached' using errcode = '53000';
  end if;

  select count(*)::integer
    into v_ip_count
    from private.demo_issuance i
   where i.ip_hash = p_ip_hash
     and i.issued_at > v_now - interval '1 hour';
  if v_ip_count >= 10 then
    raise exception 'demo_ip_limit_reached' using errcode = '53000';
  end if;

  insert into private.demo_assignments (
    token_hash,
    ip_hash,
    state,
    created_at,
    updated_at
  )
  values (
    p_token_hash,
    p_ip_hash,
    'provisioning',
    v_now,
    v_now
  )
  returning id into v_assignment_id;
  v_created_at := v_now;

  insert into private.demo_issuance (ip_hash, assignment_id, issued_at)
  values (p_ip_hash, v_assignment_id, v_created_at);

  return query
    select v_assignment_id, p_token_hash, v_created_at;
end;
$$;

revoke all on function private.demo_claim_slot(text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_claim_slot(text, text)
  to tcktr_app;

-- Bind the three provisioned personas, seed Harbour Supply and activate.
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

  insert into public.organization_slugs (slug, organization_id, created_at)
  values (v_slug, v_org_id, v_now - interval '12 days');

  insert into public.profiles (id, display_name, created_at, updated_at)
  values
    (p_customer_id, 'Maya Chen', v_now - interval '12 days', v_now),
    (p_agent_id, 'Jordan Blake', v_now - interval '12 days', v_now),
    (p_owner_id, 'Priya Nair', v_now - interval '12 days', v_now);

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

-- Resolve an active assignment by token hash, optionally extending idle TTL.
create or replace function private.demo_resolve_assignment(
  p_token_hash text,
  p_touch boolean default false
)
returns table (
  assignment_id uuid,
  organization_id uuid,
  organization_slug text,
  customer_user_id uuid,
  agent_user_id uuid,
  owner_user_id uuid,
  idle_expires_at timestamptz,
  expires_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_row private.demo_assignments%rowtype;
  v_slug text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select *
    into v_row
    from private.demo_assignments a
   where a.token_hash = p_token_hash
   for update;
  if not found
     or v_row.state <> 'active'
     or v_row.organization_id is null
     or v_row.idle_expires_at is null
     or v_row.expires_at is null
     or v_row.idle_expires_at <= v_now
     or v_row.expires_at <= v_now then
    return;
  end if;

  select o.slug
    into v_slug
    from public.organizations o
   where o.id = v_row.organization_id;
  if v_slug is null then
    return;
  end if;

  if coalesce(p_touch, false) then
    update private.demo_assignments a
       set idle_expires_at = least(v_now + interval '900 seconds', v_row.expires_at),
           updated_at = v_now
     where a.id = v_row.id
     returning a.idle_expires_at into v_row.idle_expires_at;
  end if;

  return query
    select
      v_row.id,
      v_row.organization_id,
      v_slug,
      v_row.customer_user_id,
      v_row.agent_user_id,
      v_row.owner_user_id,
      v_row.idle_expires_at,
      v_row.expires_at;
end;
$$;

revoke all on function private.demo_resolve_assignment(text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_resolve_assignment(text, boolean)
  to tcktr_app;

-- Retire a live/provisioning assignment to purging by token hash.
create or replace function private.demo_retire_assignment(p_token_hash text)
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
  v_row private.demo_assignments%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select *
    into v_row
    from private.demo_assignments a
   where a.token_hash = p_token_hash
   for update;
  if not found or v_row.state = 'purged' then
    return;
  end if;

  if v_row.state in ('provisioning', 'active') then
    update private.demo_assignments a
       set state = 'purging',
           purging_started_at = coalesce(a.purging_started_at, now()),
           updated_at = now()
     where a.id = v_row.id
     returning * into v_row;
  end if;

  return query select v_row.id, v_row.state;
end;
$$;

revoke all on function private.demo_retire_assignment(text)
  from public, anon, authenticated, service_role;
grant execute on function private.demo_retire_assignment(text)
  to tcktr_app;

-- Freeze to purging and capture the orgs/storage paths touching the personas.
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
           updated_at = now()
     where a.id = v_row.id
     returning * into v_row;
  end if;

  if not v_row.snapshot_captured then
    v_profile_ids := array_remove(
      array[v_row.customer_user_id, v_row.agent_user_id, v_row.owner_user_id],
      null
    );

    select coalesce(jsonb_agg(to_jsonb(t.id) order by t.id), '[]'::jsonb)
      into v_org_json
      from (
        select distinct o.id::text as id
          from public.organizations o
         where (v_row.organization_id is not null and o.id = v_row.organization_id)
            or (
              cardinality(v_profile_ids) > 0
              and exists (
                select 1
                  from public.memberships m
                 where m.organization_id = o.id
                   and m.user_id = any(v_profile_ids)
              )
            )
      ) t;

    select coalesce(jsonb_agg(to_jsonb(p.path) order by p.path), '[]'::jsonb)
      into v_attachment_json
      from (
        select distinct a.storage_path as path
          from public.message_attachments a
         where a.organization_id in (
           select (x.v)::uuid
             from jsonb_array_elements_text(v_org_json) as x(v)
         )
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
grant execute on function private.demo_begin_purge(uuid)
  to tcktr_app;

-- Delete every domain row belonging to the snapshotted organisations and the
-- three persona profiles. Idempotent; leaves the state purging for storage
-- deletion and finalisation.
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
  v_org_ids uuid[];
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

  if v_row.state <> 'purging' or not v_row.snapshot_captured then
    if v_row.state in ('provisioning', 'active')
       or (v_row.state = 'purging' and not v_row.snapshot_captured) then
      perform 1 from private.demo_begin_purge(p_assignment_id);
      select *
        into v_row
        from private.demo_assignments a
       where a.id = p_assignment_id
       for update;
    end if;
  end if;

  if v_row.state = 'purged' and v_row.domain_purged_at is not null then
    return query select v_row.id, v_row.state, v_row.domain_purged_at;
    return;
  end if;
  if v_row.state <> 'purging' or not v_row.snapshot_captured then
    raise exception 'demo_purge_not_started' using errcode = '23514';
  end if;

  if v_row.domain_purged_at is not null then
    return query select v_row.id, v_row.state, v_row.domain_purged_at;
    return;
  end if;

  select coalesce(array_agg(x.v::uuid), '{}'::uuid[])
    into v_org_ids
    from jsonb_array_elements_text(v_row.purge_organizations) as x(v);
  v_profile_ids := array_remove(
    array[v_row.customer_user_id, v_row.agent_user_id, v_row.owner_user_id],
    null
  );

  -- audit_events is append-only for every ordinary delete; this registry
  -- operation disables that guard only for the duration of its transaction
  -- and re-enables it before returning (an error rolls both back).
  alter table public.audit_events disable trigger audit_events_append_only;

  delete from public.notifications n
   where n.organization_id = any(v_org_ids)
      or n.recipient_user_id = any(v_profile_ids)
      or n.ticket_id in (
        select t.id
          from public.tickets t
         where t.organization_id = any(v_org_ids)
            or t.customer_user_id = any(v_profile_ids)
            or t.assignee_user_id = any(v_profile_ids)
      );

  delete from public.audit_events e
   where e.organization_id = any(v_org_ids)
      or e.actor_user_id = any(v_profile_ids)
      or e.ticket_id in (
        select t.id
          from public.tickets t
         where t.organization_id = any(v_org_ids)
            or t.customer_user_id = any(v_profile_ids)
            or t.assignee_user_id = any(v_profile_ids)
      );

  alter table public.audit_events enable trigger audit_events_append_only;

  delete from public.message_attachments a
   where a.organization_id = any(v_org_ids)
      or a.uploaded_by = any(v_profile_ids)
      or a.message_id in (
        select m.id
          from public.messages m
         where m.organization_id = any(v_org_ids)
            or m.author_user_id = any(v_profile_ids)
            or m.ticket_id in (
              select t.id
                from public.tickets t
               where t.organization_id = any(v_org_ids)
                  or t.customer_user_id = any(v_profile_ids)
                  or t.assignee_user_id = any(v_profile_ids)
            )
      );

  delete from public.messages m
   where m.organization_id = any(v_org_ids)
      or m.author_user_id = any(v_profile_ids)
      or m.ticket_id in (
        select t.id
          from public.tickets t
         where t.organization_id = any(v_org_ids)
            or t.customer_user_id = any(v_profile_ids)
            or t.assignee_user_id = any(v_profile_ids)
      );

  delete from public.invitations i
   where i.organization_id = any(v_org_ids)
      or i.invited_by = any(v_profile_ids);

  delete from public.tickets t
   where t.organization_id = any(v_org_ids)
      or t.customer_user_id = any(v_profile_ids)
      or t.assignee_user_id = any(v_profile_ids);

  delete from public.memberships m
   where m.organization_id = any(v_org_ids)
      or m.user_id = any(v_profile_ids);

  delete from public.organization_slugs s
   where s.organization_id = any(v_org_ids);

  delete from public.organizations o
   where o.id = any(v_org_ids);

  delete from private.ticket_revisions r
   where r.organization_id = any(v_org_ids);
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
grant execute on function private.demo_purge_domain(uuid)
  to tcktr_app;

-- Finalise purge after storage deletion; idempotent.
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

  if v_row.state <> 'purging' or not v_row.snapshot_captured then
    perform 1 from private.demo_begin_purge(p_assignment_id);
    select *
      into v_row
      from private.demo_assignments a
     where a.id = p_assignment_id
     for update;
  end if;

  if v_row.domain_purged_at is null then
    perform 1 from private.demo_purge_domain(p_assignment_id);
    select *
      into v_row
      from private.demo_assignments a
     where a.id = p_assignment_id
     for update;
  end if;

  update private.demo_assignments a
     set state = 'purged',
         purged_at = coalesce(a.purged_at, now()),
         updated_at = now()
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
grant execute on function private.demo_complete_purge(uuid)
  to tcktr_app;

-- Due assignments for the lazy/cron sweep.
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

-- Move stale provisioning rows to purging with an empty snapshot.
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
