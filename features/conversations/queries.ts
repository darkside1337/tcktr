import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "../../lib/db/with-user-transaction";

export type PublicMessage = {
  id: string;
  body: string;
  createdAt: string;
  author: { displayName: string; isDeleted: boolean };
};

type PublicMessageRow = {
  id: string;
  body: string;
  created_at: Date | string;
  display_name: string;
  is_deleted: boolean;
};

const DELETED_AUTHOR = "Deleted User";

// P-11's public thread. Visibility and tenant are explicit as well as enforced
// by RLS; internal notes and attachment fields are never selected. S-05 extends
// this module with replies.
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

    return rows.map((row) => ({
      id: row.id,
      body: row.body,
      createdAt: new Date(row.created_at).toISOString(),
      author: {
        displayName: row.is_deleted ? DELETED_AUTHOR : row.display_name,
        isDeleted: row.is_deleted,
      },
    }));
  });
}

export type ThreadMessage = {
  id: string;
  body: string;
  createdAt: string;
  visibility: "public" | "internal";
  author: { displayName: string; isDeleted: boolean };
};

export async function listThreadMessages(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
): Promise<ThreadMessage[]> {
  return [];
}
