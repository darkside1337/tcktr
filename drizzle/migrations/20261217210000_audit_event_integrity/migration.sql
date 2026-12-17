-- Phase 7-2: remove the app-role system-event branch from audit_events_insert,
-- scope insertable audit events by actor role, and enforce event/entity
-- structural consistency with row-level CHECK constraints.

DROP POLICY IF EXISTS audit_events_insert ON public.audit_events;--> statement-breakpoint

CREATE POLICY audit_events_insert ON public.audit_events
  FOR INSERT TO tcktr_app
  WITH CHECK (
    actor_type = 'user'
    AND actor_user_id = (SELECT private.current_user_id())
    AND (
      (
        organization_id IN (SELECT * FROM private.my_active_staff_org_ids())
        AND ticket_id IS NOT NULL
        AND event_type IN (
          'ticket.assigned',
          'ticket.unassigned',
          'ticket.status_changed',
          'ticket.priority_changed'
        )
      )
      OR (
        event_type IN ('ticket.created', 'ticket.status_changed')
        AND ticket_id IN (SELECT * FROM private.my_customer_ticket_ids())
      )
      OR (
        organization_id IN (
          SELECT * FROM private.my_active_admin_or_owner_org_ids()
        )
        AND ticket_id IS NULL
        AND event_type IN ('invitation.created', 'invitation.regenerated')
      )
    )
  );--> statement-breakpoint

ALTER TABLE public.audit_events
  ADD CONSTRAINT audit_events_event_entity_type_check CHECK (
    (event_type = 'organization.created' AND entity_type = 'organization')
    OR (event_type LIKE 'ticket.%' AND entity_type = 'ticket')
    OR (event_type LIKE 'membership.%' AND entity_type = 'membership')
    OR (event_type LIKE 'invitation.%' AND entity_type = 'invitation')
  );--> statement-breakpoint

ALTER TABLE public.audit_events
  ADD CONSTRAINT audit_events_ticket_reference_check CHECK (
    (event_type LIKE 'ticket.%' AND ticket_id IS NOT NULL AND entity_id = ticket_id)
    OR (event_type NOT LIKE 'ticket.%' AND ticket_id IS NULL)
  );--> statement-breakpoint

ALTER TABLE public.audit_events
  ADD CONSTRAINT audit_events_organization_reference_check CHECK (
    event_type <> 'organization.created' OR entity_id = organization_id
  );
