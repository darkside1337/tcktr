-- Ponytail audit finding 5: serve the unread count with a partial index on
-- unread notifications instead of scanning a recipient's full history.

create index notifications_recipient_user_id_unread_idx
  on public.notifications (recipient_user_id)
  where read_at is null;
