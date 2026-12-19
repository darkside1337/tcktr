"use client";

import { useEffect } from "react";
import {
  clearDraft,
  clearPendingSend,
  type DraftVisibility,
} from "./session-drafts";

const VISIBILITIES: readonly DraftVisibility[] = ["public", "internal"];

// Mounted only while a ticket is closed. Closing discards composer state, so
// persisted drafts and pending sends for this viewer/ticket must go with it
// instead of resurfacing on a later reopen.
export function ClearTicketDrafts({
  viewerId,
  orgSlug,
  ticketId,
}: {
  viewerId: string;
  orgSlug: string;
  ticketId: string;
}) {
  useEffect(() => {
    for (const visibility of VISIBILITIES) {
      const scope = { viewerId, orgSlug, ticketId, visibility };
      clearDraft(scope);
      clearPendingSend(scope);
    }
  }, [viewerId, orgSlug, ticketId]);

  return null;
}
