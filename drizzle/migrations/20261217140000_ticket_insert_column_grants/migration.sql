-- Ponytail audit finding 2: the ticket number is allocated by
-- tickets_assign_number, so tcktr_app must not be able to insert an explicit
-- number and move organizations.next_ticket_number. Keep INSERT column-level
-- and exclude number; the trusted fixture path keeps table ownership.
revoke insert on table public.tickets from tcktr_app;
grant insert (id, organization_id, customer_user_id, subject, status, priority, version, idempotency_key)
  on table public.tickets to tcktr_app;
