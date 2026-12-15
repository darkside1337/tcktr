import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";
import type { AttachmentSummary } from "../attachments/schemas";
import { getMessageAttachmentSummaries } from "../attachments/queries";

export type PublicMessage = {
  id: string;
  body: string;
  createdAt: string;
  author: { displayName: string; isDeleted: boolean };
  attachments: AttachmentSummary[];
};

type PublicMessageRow = {
  id: string;
  body: string;
  created_at: Date | string;
  display_name: string | null;
  is_deleted: boolean | null;
};

const DELETED_AUTHOR = "Deleted User";

// The staff profile policy exposes only members, so a left join can miss the
// author of a retained message. A missing or anonymised profile is the same
// person to the reader.
function mapAuthor(
  displayName: string | null,
  isDeleted: boolean | null,
): { displayName: string; isDeleted: boolean } {
  if (isDeleted === true || displayName === null) {
    return { displayName: DELETED_AUTHOR, isDeleted: true };
  }
  return { displayName, isDeleted: false };
}

// P-11's public thread. Visibility and tenant are explicit as well as enforced
// by RLS; internal notes and storage paths are never selected, while available
// attachment summaries are joined per message. S-05 extends this module with
// replies.
export async function listPublicMessages(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
): Promise<PublicMessage[]> {
  if (!verifiedClaims) {
    return [];
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<PublicMessageRow>(
      sql`select m.id, m.body, m.created_at, p.display_name, p.is_deleted
            from public.messages m
            join public.profiles p on p.id = m.author_user_id
           where m.organization_id = ${organizationId}
             and m.ticket_id = ${ticketId}
             and m.visibility = 'public'
           order by m.created_at asc, m.id asc`,
      "objects",
    );

    const attachmentsByMessage = await getMessageAttachmentSummaries(
      tx,
      organizationId,
      rows.map((row) => row.id),
    );

    return rows.map((row) => ({
      id: row.id,
      body: row.body,
      createdAt: new Date(row.created_at).toISOString(),
      author: mapAuthor(row.display_name, row.is_deleted),
      attachments: attachmentsByMessage.get(row.id) ?? [],
    }));
  });
}

export type ThreadMessage = {
  id: string;
  body: string;
  createdAt: string;
  visibility: "public" | "internal";
  author: { displayName: string; isDeleted: boolean };
  attachments: AttachmentSummary[];
};

type ThreadMessageRow = PublicMessageRow & { visibility: string };

// P-10's thread. Visibility is RLS's boundary: a customer's transaction sees
// only public rows, while staff see public replies and internal notes in one
// stream. The left join is required because a deleted author without a
// membership row is invisible to the staff profile policy but the message is
// retained.
export async function listThreadMessages(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
): Promise<ThreadMessage[]> {
  if (!verifiedClaims) {
    return [];
  }

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<ThreadMessageRow>(
      sql`select m.id, m.body, m.created_at, m.visibility,
                 p.display_name, p.is_deleted
            from public.messages m
            left join public.profiles p on p.id = m.author_user_id
           where m.organization_id = ${organizationId}
             and m.ticket_id = ${ticketId}
           order by m.created_at asc, m.id asc`,
      "objects",
    );

    const attachmentsByMessage = await getMessageAttachmentSummaries(
      tx,
      organizationId,
      rows.map((row) => row.id),
    );

    return rows.map((row) => ({
      id: row.id,
      body: row.body,
      createdAt: new Date(row.created_at).toISOString(),
      visibility: row.visibility as ThreadMessage["visibility"],
      author: mapAuthor(row.display_name, row.is_deleted),
      attachments: attachmentsByMessage.get(row.id) ?? [],
    }));
  });
}
