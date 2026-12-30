-- Showcase owner persona rename: seed newly provisioned workspaces with the
-- owner display name Paul Novak while keeping initials PN and the existing
-- persona key. Existing rows are intentionally not rewritten.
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
    (p_owner_id, 'Paul Novak', v_now - interval '12 days', v_now);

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
