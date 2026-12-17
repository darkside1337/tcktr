-- Ponytail audit finding 13: exact keyset pagination on (created_at, id).

create index messages_organization_id_ticket_id_created_at_id_idx
  on public.messages (organization_id, ticket_id, created_at, id);
