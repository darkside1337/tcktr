import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db/client";
import {
  withUserTransaction,
  type VerifiedClaims,
} from "@/lib/db/with-user-transaction";
import { createIntegrationRun } from "@/tests/support/integration-run";
import {
  ATTACHMENT_MESSAGE_ID_CHUNK_SIZE,
  getMessageAttachmentSummaries,
} from "@/features/attachments/queries";
import {
  decodeMessageCursor,
  encodeMessageCursor,
} from "@/features/conversations/cursor";
import type { MessageCursor } from "@/features/conversations/schemas";
import {
  listPublicMessages,
  listThreadMessages,
  THREAD_PAGE_SIZE,
  type ThreadPage,
  type ThreadPageOptions,
} from "@/features/conversations/queries";
import { claimsFor } from "@/tests/support/attachments";

const directDatabaseUrl = process.env.DIRECT_DATABASE_URL;

if (!directDatabaseUrl) {
  throw new Error(
    "integration tests need DIRECT_DATABASE_URL; run `pnpm db:start && pnpm db:reset && pnpm db:env`",
  );
}

const run = createIntegrationRun("thread-pagination");
let postgres: pg.Client;

const ids = {
  orgA: run.uuid(),
  orgB: run.uuid(),
  staffA: run.uuid(),
  customerA: run.uuid(),
  customerB: run.uuid(),
  deletedAuthor: run.uuid(),
  ticketEmpty: run.uuid(),
  ticketFifty: run.uuid(),
  ticketFiftyOne: run.uuid(),
  ticketTies: run.uuid(),
  ticketWalk: run.uuid(),
  ticketConcurrent: run.uuid(),
  ticketAttachments: run.uuid(),
};

const orgSlugA = run.slug("thread-pagination-a");
const orgSlugB = run.slug("thread-pagination-b");
const EMPTY_PAGE = { messages: [], hasMore: false, nextCursor: null };

type SeedMessage = {
  id: string;
  ticketId: string;
  authorId: string;
  visibility: "public" | "internal";
  body: string;
  createdAt: string;
};

const walkMessageIds: string[] = [];
const internalWalkIds = new Set<string>();
const tieMessages: { id: string; body: string }[] = [];
const attachmentFilenames = new Map<string, string>();
const attachmentMessageIds: string[] = [];

async function seedMessages(rows: SeedMessage[]): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  await postgres.query(
    `insert into public.messages
       (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
     select id, $1::uuid, ticket_id, author_id, visibility, body, created_at
       from unnest(
         $2::uuid[], $3::uuid[], $4::uuid[],
         $5::text[], $6::text[], $7::timestamptz[]
       ) as t(id, ticket_id, author_id, visibility, body, created_at)`,
    [
      ids.orgA,
      rows.map((row) => row.id),
      rows.map((row) => row.ticketId),
      rows.map((row) => row.authorId),
      rows.map((row) => row.visibility),
      rows.map((row) => row.body),
      rows.map((row) => row.createdAt),
    ],
  );
  for (const row of rows) {
    run.track("messages", row.id);
  }
}

function publicRow(
  index: number,
  ticketId: string,
  body: string,
  baseIso: string,
  authorId = ids.customerA,
): SeedMessage {
  return {
    id: run.uuid(),
    ticketId,
    authorId,
    visibility: "public",
    body,
    createdAt: new Date(Date.parse(baseIso) + index * 1000).toISOString(),
  };
}

async function walkPages<T extends { id: string; body: string }>(
  query: (
    claims: VerifiedClaims | null,
    organizationId: string,
    ticketId: string,
    options?: ThreadPageOptions,
  ) => Promise<ThreadPage<T>>,
  claims: VerifiedClaims,
  ticketId: string,
  limit?: number,
): Promise<ThreadPage<T>[]> {
  const pages: ThreadPage<T>[] = [];
  let before: MessageCursor | undefined;
  for (let count = 0; count < 20; count += 1) {
    const options: ThreadPageOptions = {};
    if (before) {
      options.before = before;
    }
    if (limit !== undefined) {
      options.limit = limit;
    }
    const page = await query(
      claims,
      ids.orgA,
      ticketId,
      before || limit !== undefined ? options : undefined,
    );
    pages.push(page);
    if (!page.hasMore) {
      return pages;
    }
    expect(page.nextCursor).not.toBeNull();
    const decoded = decodeMessageCursor(page.nextCursor ?? "");
    expect(decoded).not.toBeNull();
    before = decoded ?? undefined;
  }
  throw new Error("pagination did not terminate");
}

function cursorFor(page: ThreadPage<{ id: string }>): MessageCursor {
  expect(page.nextCursor).not.toBeNull();
  const decoded = decodeMessageCursor(page.nextCursor ?? "");
  if (!decoded) {
    throw new Error("expected a valid next cursor");
  }
  return decoded;
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();

  for (const id of [
    ids.orgA,
    ids.orgB,
    ids.staffA,
    ids.customerA,
    ids.customerB,
    ids.deletedAuthor,
  ]) {
    run.trackProfile(id);
  }
  run.trackOrganization(ids.orgA);
  run.trackOrganization(ids.orgB);
  for (const id of [
    ids.ticketEmpty,
    ids.ticketFifty,
    ids.ticketFiftyOne,
    ids.ticketTies,
    ids.ticketWalk,
    ids.ticketConcurrent,
    ids.ticketAttachments,
  ]) {
    run.track("tickets", id);
  }

  await postgres.query(
    `insert into public.profiles (id, display_name, is_deleted) values
       ($1, 'Pagination Staff A', false),
       ($2, 'Pagination Customer A', false),
       ($3, 'Pagination Customer B', false),
       ($4, 'Gone Author', true)`,
    [ids.staffA, ids.customerA, ids.customerB, ids.deletedAuthor],
  );
  await postgres.query(
    `insert into public.organizations (id, name, slug) values
       ($1, 'Pagination A', $3),
       ($2, 'Pagination B', $4)`,
    [ids.orgA, ids.orgB, orgSlugA, orgSlugB],
  );
  await postgres.query(
    `insert into public.organization_slugs (slug, organization_id) values
       ($1, $3),
       ($2, $4)`,
    [orgSlugA, orgSlugB, ids.orgA, ids.orgB],
  );
  await postgres.query(
    `insert into public.memberships (organization_id, user_id, role, status) values
       ($1, $3, 'owner', 'active'),
       ($1, $4, 'customer', 'active'),
       ($2, $5, 'customer', 'active')`,
    [ids.orgA, ids.orgB, ids.staffA, ids.customerA, ids.customerB],
  );
  await postgres.query(
    `insert into public.tickets
       (id, organization_id, number, customer_user_id, subject, status)
     values
       ($1, $8, 1, $9, 'Empty thread', 'open'),
       ($2, $8, 2, $9, 'Fifty thread', 'open'),
       ($3, $8, 3, $9, 'Fifty-one thread', 'open'),
       ($4, $8, 4, $9, 'Tie thread', 'open'),
       ($5, $8, 5, $9, 'Walk thread', 'open'),
       ($6, $8, 6, $9, 'Concurrent thread', 'open'),
       ($7, $8, 7, $9, 'Attachment thread', 'open')`,
    [
      ids.ticketEmpty,
      ids.ticketFifty,
      ids.ticketFiftyOne,
      ids.ticketTies,
      ids.ticketWalk,
      ids.ticketConcurrent,
      ids.ticketAttachments,
      ids.orgA,
      ids.customerA,
    ],
  );

  const seed: SeedMessage[] = [];

  const fiftyBase = "2026-12-10T09:00:00.000000Z";
  for (let i = 1; i <= 50; i += 1) {
    seed.push(publicRow(i, ids.ticketFifty, `Fifty ${i}`, fiftyBase));
  }

  const fiftyOneBase = "2026-12-10T09:30:00.000000Z";
  for (let i = 1; i <= 51; i += 1) {
    seed.push(
      publicRow(
        i,
        ids.ticketFiftyOne,
        `FiftyOne ${i}`,
        fiftyOneBase,
        i === 1 ? ids.deletedAuthor : ids.customerA,
      ),
    );
  }

  const tieTimestamp = "2026-12-10T12:00:00.123456Z";
  const tieRows: SeedMessage[] = [];
  for (let i = 0; i < 60; i += 1) {
    const id = run.uuid();
    tieMessages.push({ id, body: `Tie ${i}` });
    tieRows.push({
      id,
      ticketId: ids.ticketTies,
      authorId: ids.customerA,
      visibility: "public",
      body: `Tie ${i}`,
      createdAt: tieTimestamp,
    });
  }
  // Insert ties out of order so the query ordering, not insertion order, wins.
  seed.push(...tieRows.sort((a, b) => b.id.localeCompare(a.id)));

  const walkBase = "2026-12-10T11:00:00.000000Z";
  for (let i = 0; i < 120; i += 1) {
    const internal = i % 5 === 4;
    const row = publicRow(
      i,
      ids.ticketWalk,
      internal ? `Internal ${i}` : `Public ${i}`,
      walkBase,
      internal ? ids.staffA : ids.customerA,
    );
    row.visibility = internal ? "internal" : "public";
    walkMessageIds.push(row.id);
    if (internal) {
      internalWalkIds.add(row.id);
    }
    seed.push(row);
  }

  const concurrentBase = "2026-12-10T13:00:00.000000Z";
  for (let i = 1; i <= 60; i += 1) {
    const row = publicRow(
      i,
      ids.ticketConcurrent,
      `Concurrent ${i}`,
      concurrentBase,
    );
    seed.push(row);
  }

  const attachmentBase = "2026-12-10T14:00:00.000000Z";
  for (let i = 1; i <= 120; i += 1) {
    const row = publicRow(
      i,
      ids.ticketAttachments,
      `Attachment ${i}`,
      attachmentBase,
    );
    attachmentFilenames.set(row.id, `file-${i}.txt`);
    attachmentMessageIds.push(row.id);
    seed.push(row);
  }

  await seedMessages(seed);

  const attachmentIds = attachmentMessageIds.map(() => run.uuid());
  await postgres.query(
    `insert into public.message_attachments
       (id, organization_id, message_id, uploaded_by, storage_path,
        original_filename, content_type, size_bytes, status, verified_at)
     select id, $1::uuid, null, $2::uuid, id::text,
            original_filename, 'text/plain', 10, 'pending', null
       from unnest($3::uuid[], $4::text[]) as t(id, original_filename)`,
    [
      ids.orgA,
      ids.customerA,
      attachmentIds,
      attachmentMessageIds.map(
        (id) => attachmentFilenames.get(id) ?? "file.txt",
      ),
    ],
  );
  await postgres.query(
    `update public.message_attachments
        set verified_at = now()
      where organization_id = $1 and id = any($2::uuid[])`,
    [ids.orgA, attachmentIds],
  );
  await postgres.query(
    `update public.message_attachments a
        set status = 'available', message_id = t.message_id
       from unnest($2::uuid[], $3::uuid[]) as t(id, message_id)
      where a.organization_id = $1 and a.id = t.id`,
    [ids.orgA, attachmentIds, attachmentMessageIds],
  );
  const attachmentRows = await postgres.query<{ id: string }>(
    `select id from public.message_attachments
      where organization_id = $1 and id = any($2::uuid[])`,
    [ids.orgA, attachmentIds],
  );
  for (const row of attachmentRows.rows) {
    run.track("message_attachments", row.id);
  }
});

afterAll(async () => {
  await run.cleanup({ db: postgres });
  await postgres?.end();
  await getPool().end();
});

describe("thread pagination boundaries", () => {
  it("uses a 50-message page size", () => {
    expect(THREAD_PAGE_SIZE).toBe(50);
  });

  it("returns an empty final page for an empty thread and missing session", async () => {
    expect(
      await listPublicMessages(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketEmpty,
      ),
    ).toEqual(EMPTY_PAGE);
    expect(
      await listThreadMessages(
        claimsFor(ids.staffA),
        ids.orgA,
        ids.ticketEmpty,
      ),
    ).toEqual(EMPTY_PAGE);
    expect(await listPublicMessages(null, ids.orgA, ids.ticketEmpty)).toEqual(
      EMPTY_PAGE,
    );
    expect(await listThreadMessages(null, ids.orgA, ids.ticketEmpty)).toEqual(
      EMPTY_PAGE,
    );
  });

  it("returns exactly 50 as one page with no cursor", async () => {
    const page = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketFifty,
    );

    expect(page.messages).toHaveLength(50);
    expect(page.messages[0]?.body).toBe("Fifty 1");
    expect(page.messages[49]?.body).toBe("Fifty 50");
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });

  it("splits 51 into 50 plus 1 and keeps the deleted author mapped on the older page", async () => {
    const first = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketFiftyOne,
    );

    expect(first.messages).toHaveLength(50);
    expect(first.messages[0]?.body).toBe("FiftyOne 2");
    expect(first.messages[49]?.body).toBe("FiftyOne 51");
    expect(first.hasMore).toBe(true);
    const cursor = cursorFor(first);
    expect(cursor.createdAt).toBe("2026-12-10T09:30:02.000000Z");

    const older = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketFiftyOne,
      { before: cursor },
    );
    expect(older.messages).toHaveLength(1);
    expect(older.messages[0]).toMatchObject({
      body: "FiftyOne 1",
      author: { displayName: "Deleted User", isDeleted: true },
    });
    expect(older.hasMore).toBe(false);
    expect(older.nextCursor).toBeNull();
  });
});

describe("thread pagination ordering", () => {
  it("walks all pages with no duplicates or gaps", async () => {
    const staffPages = await walkPages(
      listThreadMessages,
      claimsFor(ids.staffA),
      ids.ticketWalk,
    );
    expect(staffPages.map((page) => page.messages.length)).toEqual([
      50, 50, 20,
    ]);
    expect(staffPages.map((page) => page.hasMore)).toEqual([true, true, false]);
    expect(staffPages.map((page) => page.nextCursor === null)).toEqual([
      false,
      false,
      true,
    ]);
    const staffWalk = staffPages.toReversed().flatMap((page) => page.messages);
    expect(staffWalk).toHaveLength(120);
    expect(staffWalk.map((message) => message.id)).toEqual(walkMessageIds);
    expect(staffWalk.map((message) => message.body)).toEqual(
      Array.from({ length: 120 }, (_, i) =>
        i % 5 === 4 ? `Internal ${i}` : `Public ${i}`,
      ),
    );
  });

  it("keeps equal-timestamp ties on both sides of the strict tuple cursor", async () => {
    const sorted = [...tieMessages].sort((a, b) => a.id.localeCompare(b.id));
    const firstPage = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketTies,
    );

    expect(firstPage.messages).toHaveLength(50);
    expect(firstPage.messages.map((message) => message.id)).toEqual(
      sorted.slice(10).map((message) => message.id),
    );
    expect(firstPage.hasMore).toBe(true);
    const cursor = cursorFor(firstPage);
    expect(cursor).toEqual({
      createdAt: "2026-12-10T12:00:00.123456Z",
      id: sorted[10]?.id,
    });
    expect(firstPage.nextCursor).toBe(encodeMessageCursor(cursor));

    const older = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketTies,
      { before: cursor },
    );
    expect(older.messages.map((message) => message.id)).toEqual(
      sorted.slice(0, 10).map((message) => message.id),
    );
    expect(older.hasMore).toBe(false);
    expect(older.nextCursor).toBeNull();

    const combined = [...older.messages, ...firstPage.messages].map(
      (message) => message.id,
    );
    expect(new Set(combined).size).toBe(60);
    expect(combined).toEqual(sorted.map((message) => message.id));

    const midCursor: MessageCursor = {
      createdAt: "2026-12-10T12:00:00.123456Z",
      id: sorted[30]?.id ?? "",
    };
    const midPage = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketTies,
      { before: midCursor },
    );
    expect(midPage.messages.map((message) => message.id)).toEqual(
      sorted.slice(0, 30).map((message) => message.id),
    );
    expect(midPage.hasMore).toBe(false);

    const belowAll: MessageCursor = {
      createdAt: "2026-12-10T12:00:00.123456Z",
      id: "00000000-0000-4000-8000-000000000000",
    };
    expect(
      await listPublicMessages(
        claimsFor(ids.customerA),
        ids.orgA,
        ids.ticketTies,
        { before: belowAll },
      ),
    ).toEqual(EMPTY_PAGE);
  });

  it("walks with a smaller limit for unit-sized boundaries", async () => {
    const pages = await walkPages(
      listPublicMessages,
      claimsFor(ids.customerA),
      ids.ticketFiftyOne,
      25,
    );
    expect(pages.map((page) => page.messages.length)).toEqual([25, 25, 1]);
    const all = pages.toReversed().flatMap((page) => page.messages);
    expect(all.map((message) => message.body)).toEqual(
      Array.from({ length: 51 }, (_, i) => `FiftyOne ${i + 1}`),
    );
  });
});

describe("thread pagination visibility", () => {
  it("never leaks internal notes to a customer on any page", async () => {
    const publicPages = await walkPages(
      listPublicMessages,
      claimsFor(ids.customerA),
      ids.ticketWalk,
    );
    expect(publicPages.map((page) => page.messages.length)).toEqual([50, 46]);
    const publicMessages = publicPages
      .toReversed()
      .flatMap((page) => page.messages);
    expect(publicMessages).toHaveLength(96);
    expect(
      publicMessages.some((message) => internalWalkIds.has(message.id)),
    ).toBe(false);
    expect(publicMessages.map((message) => message.body)).not.toContain(
      "Internal 119",
    );

    const rlsPages = await walkPages(
      listThreadMessages,
      claimsFor(ids.customerA),
      ids.ticketWalk,
    );
    expect(rlsPages.map((page) => page.messages.length)).toEqual([50, 46]);
    for (const page of rlsPages) {
      expect(
        page.messages.every((message) => message.visibility === "public"),
      ).toBe(true);
    }
  });

  it("includes internal notes for staff and exposes older ones after loading earlier", async () => {
    const staffPages = await walkPages(
      listThreadMessages,
      claimsFor(ids.staffA),
      ids.ticketWalk,
    );
    const firstPage = staffPages[0];
    expect(firstPage?.messages.at(-1)).toMatchObject({
      body: "Internal 119",
      visibility: "internal",
    });
    expect(
      firstPage?.messages.some((message) => message.body === "Internal 4"),
    ).toBe(false);
    const lastPage = staffPages.at(-1);
    expect(
      lastPage?.messages.find((message) => message.body === "Internal 4"),
    ).toMatchObject({ visibility: "internal" });
  });

  it("keeps another tenant and missing organisation access empty", async () => {
    expect(
      await listPublicMessages(
        claimsFor(ids.customerB),
        ids.orgA,
        ids.ticketWalk,
      ),
    ).toEqual(EMPTY_PAGE);
    expect(
      await listThreadMessages(
        claimsFor(ids.customerB),
        ids.orgA,
        ids.ticketWalk,
      ),
    ).toEqual(EMPTY_PAGE);
  });
});

describe("thread pagination concurrency and attachments", () => {
  it("does not duplicate or skip rows when a newer message arrives mid-walk", async () => {
    const firstPage = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketConcurrent,
    );
    expect(firstPage.messages).toHaveLength(50);
    expect(firstPage.messages[0]?.body).toBe("Concurrent 11");
    expect(firstPage.messages[49]?.body).toBe("Concurrent 60");

    const newerId = run.uuid();
    await postgres.query(
      `insert into public.messages
         (id, organization_id, ticket_id, author_user_id, visibility, body, created_at)
       values ($1, $2, $3, $4, 'public', 'Concurrent 61', '2026-12-10T13:01:01.000000Z')`,
      [newerId, ids.orgA, ids.ticketConcurrent, ids.customerA],
    );
    run.track("messages", newerId);

    const older = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketConcurrent,
      { before: cursorFor(firstPage) },
    );
    const olderIds = older.messages.map((message) => message.id);
    expect(older.messages.map((message) => message.body)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Concurrent ${i + 1}`),
    );
    expect(older.hasMore).toBe(false);
    expect(olderIds).not.toContain(newerId);
    expect(
      new Set([...firstPage.messages.map((message) => message.id), ...olderIds])
        .size,
    ).toBe(60);

    const freshPages = await walkPages(
      listPublicMessages,
      claimsFor(ids.customerA),
      ids.ticketConcurrent,
    );
    const fresh = freshPages.toReversed().flatMap((page) => page.messages);
    expect(fresh).toHaveLength(61);
    expect(fresh.at(-1)).toMatchObject({
      id: newerId,
      body: "Concurrent 61",
    });
  });

  it("returns attachments only for each loaded page and chunks large id lists", async () => {
    expect(ATTACHMENT_MESSAGE_ID_CHUNK_SIZE).toBe(50);

    const firstPage = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketAttachments,
    );
    const secondPage = await listPublicMessages(
      claimsFor(ids.customerA),
      ids.orgA,
      ids.ticketAttachments,
      { before: cursorFor(firstPage) },
    );

    for (const page of [firstPage, secondPage]) {
      expect(page.messages).toHaveLength(50);
      for (const message of page.messages) {
        expect(message.attachments).toEqual([
          {
            id: expect.any(String),
            originalFilename: attachmentFilenames.get(message.id),
            contentType: "text/plain",
            sizeBytes: 10,
          },
        ]);
        expect(message.attachments[0]).not.toHaveProperty("storagePath");
      }
    }
    const firstIds = new Set(firstPage.messages.map((message) => message.id));
    expect(
      secondPage.messages.some((message) => firstIds.has(message.id)),
    ).toBe(false);

    const grouped = await withUserTransaction(claimsFor(ids.staffA), (tx) =>
      getMessageAttachmentSummaries(tx, ids.orgA, attachmentMessageIds),
    );
    expect(grouped.size).toBe(120);
    for (const messageId of attachmentMessageIds) {
      expect(grouped.get(messageId)?.[0]?.originalFilename).toBe(
        attachmentFilenames.get(messageId),
      );
      expect(grouped.get(messageId)?.[0]).not.toHaveProperty("storagePath");
    }
  });
});
