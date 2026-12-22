import "server-only";
import { sql } from "drizzle-orm";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import type { AttachmentSummary } from "@/features/attachments/schemas";
import { getMessageAttachmentSummaries } from "@/features/attachments/queries";
import { DELETED_DISPLAY_NAME } from "@/features/account/domain";
import { encodeMessageCursor } from "./cursor";
import type { MessageCursor } from "./schemas";

export const THREAD_PAGE_SIZE = 50;

export type ThreadPage<T> = {
  messages: T[];
  hasMore: boolean;
  nextCursor: string | null;
};

export type ThreadPageOptions = {
  before?: MessageCursor;
  limit?: number;
};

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
  created_at_exact: string;
  display_name: string | null;
  is_deleted: boolean | null;
};

function emptyPage<T>(): ThreadPage<T> {
  return { messages: [], hasMore: false, nextCursor: null };
}

// The staff profile policy exposes only members, so a left join can miss the
// author of a retained message. A missing or anonymised profile is the same
// person to the reader.
function mapAuthor(
  displayName: string | null,
  isDeleted: boolean | null,
): { displayName: string; isDeleted: boolean } {
  if (isDeleted === true || displayName === null) {
    return { displayName: DELETED_DISPLAY_NAME, isDeleted: true };
  }
  return { displayName, isDeleted: false };
}

function pageSize(options: ThreadPageOptions | undefined): number {
  const requested = options?.limit ?? THREAD_PAGE_SIZE;
  return Number.isFinite(requested)
    ? Math.max(1, Math.floor(requested))
    : THREAD_PAGE_SIZE;
}

function mapPublicRow(
  row: PublicMessageRow,
  attachments: AttachmentSummary[],
): PublicMessage {
  return {
    id: row.id,
    body: row.body,
    createdAt: new Date(row.created_at).toISOString(),
    author: mapAuthor(row.display_name, row.is_deleted),
    attachments,
  };
}

// P-11's public thread. Visibility and tenant are explicit as well as enforced
// by RLS; internal notes and storage paths are never selected, while available
// attachment summaries are joined per page message.
export async function listPublicMessages(
  verifiedClaims: VerifiedClaims | null,
  organizationId: string,
  ticketId: string,
  options?: ThreadPageOptions,
): Promise<ThreadPage<PublicMessage>> {
  if (!verifiedClaims) {
    return emptyPage<PublicMessage>();
  }
  const limit = pageSize(options);
  const before = options?.before ?? null;

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<PublicMessageRow>(
      sql`select m.id, m.body, m.created_at,
                 to_char(m.created_at at time zone 'UTC',
                         'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at_exact,
                 p.display_name, p.is_deleted
            from public.messages m
            join public.profiles p on p.id = m.author_user_id
           where m.organization_id = ${organizationId}
             and m.ticket_id = ${ticketId}
             and m.visibility = 'public'
             ${
               before === null
                 ? sql``
                 : sql`and (m.created_at, m.id) < (${before.createdAt}::timestamptz, ${before.id}::uuid)`
             }
           order by m.created_at desc, m.id desc
           limit ${limit + 1}`,
      "objects",
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const oldest = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && oldest
        ? encodeMessageCursor({
            createdAt: oldest.created_at_exact,
            id: oldest.id,
          })
        : null;
    const orderedRows = [...pageRows].reverse();
    const attachmentsByMessage = await getMessageAttachmentSummaries(
      tx,
      organizationId,
      orderedRows.map((row) => row.id),
    );

    return {
      messages: orderedRows.map((row) =>
        mapPublicRow(row, attachmentsByMessage.get(row.id) ?? []),
      ),
      hasMore,
      nextCursor,
    };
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
  options?: ThreadPageOptions,
): Promise<ThreadPage<ThreadMessage>> {
  if (!verifiedClaims) {
    return emptyPage<ThreadMessage>();
  }
  const limit = pageSize(options);
  const before = options?.before ?? null;

  return withUserTransaction(verifiedClaims, async (tx) => {
    const rows = await tx.execute<ThreadMessageRow>(
      sql`select m.id, m.body, m.created_at, m.visibility,
                 to_char(m.created_at at time zone 'UTC',
                         'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at_exact,
                 p.display_name, p.is_deleted
            from public.messages m
            left join public.profiles p on p.id = m.author_user_id
           where m.organization_id = ${organizationId}
             and m.ticket_id = ${ticketId}
             ${
               before === null
                 ? sql``
                 : sql`and (m.created_at, m.id) < (${before.createdAt}::timestamptz, ${before.id}::uuid)`
             }
           order by m.created_at desc, m.id desc
           limit ${limit + 1}`,
      "objects",
    );

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const oldest = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && oldest
        ? encodeMessageCursor({
            createdAt: oldest.created_at_exact,
            id: oldest.id,
          })
        : null;
    const orderedRows = [...pageRows].reverse();
    const attachmentsByMessage = await getMessageAttachmentSummaries(
      tx,
      organizationId,
      orderedRows.map((row) => row.id),
    );

    return {
      messages: orderedRows.map((row) => ({
        id: row.id,
        body: row.body,
        createdAt: new Date(row.created_at).toISOString(),
        visibility: row.visibility as ThreadMessage["visibility"],
        author: mapAuthor(row.display_name, row.is_deleted),
        attachments: attachmentsByMessage.get(row.id) ?? [],
      })),
      hasMore,
      nextCursor,
    };
  });
}
