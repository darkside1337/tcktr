import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  withUserTransaction,
  type DbTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import { mintDownloadUrl } from "../../lib/storage";
import { toAttachmentSummary, type AttachmentSummary } from "./schemas";

export type AttachmentDownload = {
  signedUrl: string;
  filename: string;
  contentType: string;
};

export async function getAttachmentDownload(
  verifiedClaims: VerifiedClaims | null,
  attachmentId: string,
): Promise<AttachmentDownload | null> {
  if (!verifiedClaims) {
    return null;
  }
  const parsed = z.uuid().safeParse(attachmentId);
  if (!parsed.success) {
    return null;
  }

  const row = await withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<{
      storage_path: string;
      original_filename: string;
      content_type: string;
    }>(
      sql`select a.storage_path, a.original_filename, a.content_type
            from public.message_attachments a
            join public.messages m
              on m.organization_id = a.organization_id
             and m.id = a.message_id
           where a.id = ${parsed.data}::uuid
             and a.status = 'available'
             and (
               (m.visibility = 'public' and private.can_view_ticket(m.ticket_id))
               or (
                 m.visibility = 'internal'
                 and private.is_active_staff(m.organization_id)
               )
             )
           limit 1`,
      "objects",
    );
    return rows[0] ?? null;
  });
  if (!row) {
    return null;
  }

  const signedUrl = await mintDownloadUrl(
    row.storage_path,
    row.original_filename,
  );
  return {
    signedUrl,
    filename: row.original_filename,
    contentType: row.content_type,
  };
}

export function uuidList(ids: readonly string[]) {
  return sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
}

type MessageAttachmentRow = {
  id: string;
  message_id: string;
  original_filename: string;
  content_type: string;
  size_bytes: string | number;
};

export const ATTACHMENT_MESSAGE_ID_CHUNK_SIZE = 50;

// Bounded chunks keep the placeholder list and per-statement work small.
// Available rows only, ordered created_at then id, with no storage_path ever
// selected.
export async function getMessageAttachmentSummaries(
  tx: DbTransaction,
  organizationId: string,
  messageIds: readonly string[],
): Promise<Map<string, AttachmentSummary[]>> {
  const grouped = new Map<string, AttachmentSummary[]>();
  const uniqueIds = [...new Set(messageIds)];
  for (
    let start = 0;
    start < uniqueIds.length;
    start += ATTACHMENT_MESSAGE_ID_CHUNK_SIZE
  ) {
    const chunk = uniqueIds.slice(
      start,
      start + ATTACHMENT_MESSAGE_ID_CHUNK_SIZE,
    );
    const ids = uuidList(chunk);
    const rows = await tx.execute<MessageAttachmentRow>(
      sql`select id, message_id, original_filename, content_type, size_bytes
            from public.message_attachments
           where organization_id = ${organizationId}::uuid
             and message_id in (${ids})
             and status = 'available'
           order by created_at asc, id asc`,
      "objects",
    );
    for (const row of rows) {
      const list = grouped.get(row.message_id) ?? [];
      list.push(toAttachmentSummary(row));
      grouped.set(row.message_id, list);
    }
  }
  return grouped;
}
