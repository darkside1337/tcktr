import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const storageMock = vi.hoisted(() => ({
  failAvatarDelete: false,
  calls: [] as string[],
}));

vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...actual,
    deleteStoredObjects: vi.fn(async (paths: readonly string[]) => {
      for (const path of paths) storageMock.calls.push(`attachment:${path}`);
      return actual.deleteStoredObjects(paths);
    }),
    removeAvatarObjects: vi.fn(async (paths: readonly string[]) => {
      for (const path of paths) storageMock.calls.push(`avatar:${path}`);
      if (storageMock.failAvatarDelete) {
        throw new Error("storage temporarily unavailable");
      }
      return actual.removeAvatarObjects(paths);
    }),
  };
});

import { GET as cronGet } from "@/app/api/cron/demo/route";
import { POST as startRoute } from "@/app/demo/api/start/route";
import { DEMO_ASSIGNMENT_COOKIE } from "@/features/demo/server/cookies";
import { hashDemoToken } from "@/features/demo/server/request";
import { claimDemoSlot } from "@/features/demo/server/assignments";
import {
  purgeDemoAssignment,
  runDemoSweep,
} from "@/features/demo/server/purge";
import { createIntegrationAdminClient } from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";
import {
  createMarkedDemoPersona,
  withDemoFixtureTriggersDisabled,
} from "./demo-fixtures";
import {
  activeDemoCount,
  assignmentByTokenHash,
  baselineAssignmentIds,
  countDemoAuthUsers,
  demoAuthUsersForAssignment,
  postRequest,
  purgeAndDeleteNewAssignments,
} from "./service-helpers";

const admin = createIntegrationAdminClient();
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

let postgres: pg.Client;
let baseline: Set<string>;
const originalDemoEnabled = process.env.DEMO_ENABLED;
const originalCronSecret = process.env.CRON_SECRET;

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function objectBytes(bucket: string, path: string) {
  const result = await admin.storage.from(bucket).download(path);
  if (result.error || !result.data) return null;
  return new Uint8Array(await result.data.arrayBuffer());
}

async function startViaRoute(ip: string) {
  const response = await startRoute(
    postRequest("/demo/api/start", { headers: { "x-forwarded-for": ip } }),
  );
  const jar = new Map<string, string>();
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const index = pair.indexOf("=");
    if (index > 0) {
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (value !== "") jar.set(name, value);
    }
  }
  const token = jar.get(DEMO_ASSIGNMENT_COOKIE) ?? "";
  return { response, jar, token };
}

beforeAll(async () => {
  postgres = new pg.Client({
    connectionString: requiredEnv("DIRECT_DATABASE_URL"),
  });
  await postgres.connect();
  baseline = await baselineAssignmentIds(postgres);
});

afterEach(async () => {
  storageMock.failAvatarDelete = false;
  storageMock.calls.length = 0;
  if (originalDemoEnabled === undefined) {
    delete process.env.DEMO_ENABLED;
  } else {
    process.env.DEMO_ENABLED = originalDemoEnabled;
  }
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }
  await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
    purgeDemoAssignment(id),
  );
});

afterAll(async () => {
  try {
    await purgeAndDeleteNewAssignments(postgres, baseline, (id) =>
      purgeDemoAssignment(id),
    );
  } finally {
    await postgres?.end();
  }
});

describe("demo purge orchestration and sweep", () => {
  it("resumes a purge after a partial storage failure and removes Auth users, domain rows and storage", async () => {
    process.env.DEMO_ENABLED = "1";
    const started = await startViaRoute("203.0.113.51");
    expect(started.response.status).toBe(303);
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();

    const avatarPath = `${row!.customerId}/${randomUUID()}`;
    const avatarUpload = await admin.storage
      .from("avatars")
      .upload(avatarPath, PNG, { contentType: "image/png", upsert: false });
    expect(avatarUpload.error).toBeNull();
    const attachmentPath = randomUUID();
    const upload = await admin.storage
      .from("attachments")
      .upload(attachmentPath, PNG, { contentType: "image/png", upsert: false });
    expect(upload.error).toBeNull();
    await withDemoFixtureTriggersDisabled(postgres, async () => {
      await postgres.query(
        "update public.profiles set avatar_path = $1 where id = $2",
        [avatarPath, row!.customerId],
      );
      await postgres.query(
        `insert into public.message_attachments
           (id, organization_id, uploaded_by, storage_path, original_filename,
            content_type, size_bytes, status)
         values ($1, $2, $3, $4, 'receipt.png', 'image/png', 10, 'pending')`,
        [attachmentPath, row!.organizationId, row!.customerId, attachmentPath],
      );
    });
    expect(await objectBytes("attachments", attachmentPath)).not.toBeNull();
    expect(await objectBytes("avatars", avatarPath)).not.toBeNull();

    storageMock.failAvatarDelete = true;
    await expect(purgeDemoAssignment(row!.id)).rejects.toThrow(
      "storage temporarily unavailable",
    );

    const partial = await postgres.query<{
      state: string;
      snapshot_captured: boolean;
      domain_purged_at: Date | null;
      purged_at: Date | null;
    }>(
      `select state, snapshot_captured, domain_purged_at, purged_at
         from private.demo_assignments where id = $1`,
      [row!.id],
    );
    expect(partial.rows[0]).toMatchObject({
      state: "purging",
      snapshot_captured: true,
      purged_at: null,
    });
    expect(partial.rows[0]?.domain_purged_at).not.toBeNull();
    expect(await demoAuthUsersForAssignment(postgres, row!.id)).toEqual([]);
    expect(await countDemoAuthUsers(postgres, row!.id)).toBe(0);
    const orgCount = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [row!.organizationId],
    );
    expect(orgCount.rows[0]?.total).toBe(0);
    expect(await objectBytes("attachments", attachmentPath)).toBeNull();
    expect(await objectBytes("avatars", avatarPath)).not.toBeNull();
    expect(storageMock.calls).toContain(`attachment:${attachmentPath}`);
    expect(storageMock.calls).toContain(`avatar:${avatarPath}`);

    storageMock.failAvatarDelete = false;
    const sweep = await runDemoSweep({ limit: 25 });
    expect(Object.keys(sweep).sort()).toEqual([
      "due",
      "failed",
      "purged",
      "reaped",
    ]);
    expect(sweep.failed).toBe(0);
    expect(sweep.purged).toBeGreaterThanOrEqual(1);
    const completed = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(completed?.state).toBe("purged");
    expect(completed?.purgedAt).not.toBeNull();
    expect(await objectBytes("avatars", avatarPath)).toBeNull();
    expect(await objectBytes("attachments", attachmentPath)).toBeNull();
    expect(await countDemoAuthUsers(postgres, row!.id)).toBe(0);

    // Completed assignments stay due for bounded storage reconciliation.
    const duringGrace = await runDemoSweep({ limit: 25 });
    expect(duringGrace.failed).toBe(0);
    expect(duringGrace.due).toBeGreaterThanOrEqual(1);
    expect(duringGrace.purged).toBeGreaterThanOrEqual(1);

    await postgres.query(
      "update private.demo_assignments set storage_reconcile_until = now() - interval '1 minute' where id = $1",
      [row!.id],
    );
    const finalPass = await runDemoSweep({ limit: 25 });
    expect(finalPass.failed).toBe(0);
    expect(finalPass.purged).toBeGreaterThanOrEqual(1);
    const reconciled = await postgres.query<{
      storage_reconciled_at: Date | null;
    }>(
      "select storage_reconciled_at from private.demo_assignments where id = $1",
      [row!.id],
    );
    expect(reconciled.rows[0]?.storage_reconciled_at).not.toBeNull();

    const again = await runDemoSweep({ limit: 25 });
    expect(again).toEqual({ reaped: 0, due: 0, purged: 0, failed: 0 });
    const completion = await purgeDemoAssignment(row!.id);
    expect(completion.status).toBe("purged");
    if (completion.status !== "preflight_failed") {
      expect(completion.state).toBe("purged");
    }
  });

  it("reaps stale provisioning with registered persona identities and purges them without email discovery", async () => {
    process.env.DEMO_ENABLED = "1";
    const claimed = await claimDemoSlot({
      tokenHash: sha256(`token:${randomUUID()}`),
      ipHash: sha256(`ip:${randomUUID()}`),
    });
    for (const persona of ["customer", "agent", "owner"] as const) {
      await createMarkedDemoPersona({
        run: { trackAuthUser: () => undefined },
        assignmentId: claimed.assignmentId,
        persona,
      });
    }
    await postgres.query(
      "update private.demo_assignments set created_at = now() - interval '6 minutes' where id = $1",
      [claimed.assignmentId],
    );
    const before = await demoAuthUsersForAssignment(
      postgres,
      claimed.assignmentId,
    );
    expect(before).toHaveLength(3);

    const sweep = await runDemoSweep({ limit: 25 });
    expect(sweep.reaped).toBeGreaterThanOrEqual(1);
    expect(sweep.purged).toBeGreaterThanOrEqual(1);
    expect(sweep.failed).toBe(0);
    const row = await postgres.query<{ state: string; purged_at: Date | null }>(
      "select state, purged_at from private.demo_assignments where id = $1",
      [claimed.assignmentId],
    );
    expect(row.rows[0]?.state).toBe("purged");
    expect(row.rows[0]?.purged_at).not.toBeNull();
    expect(
      await demoAuthUsersForAssignment(postgres, claimed.assignmentId),
    ).toEqual([]);
    expect(await countDemoAuthUsers(postgres, claimed.assignmentId)).toBe(0);
  });

  it("drains an expired active assignment through the authenticated cron route", async () => {
    process.env.DEMO_ENABLED = "1";
    process.env.CRON_SECRET = "purge-test-cron";
    const started = await startViaRoute("203.0.113.52");
    const row = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(row).not.toBeNull();
    await postgres.query(
      `update private.demo_assignments
          set idle_expires_at = now() - interval '1 minute',
              expires_at = now() - interval '1 minute'
        where id = $1`,
      [row!.id],
    );

    const response = await cronGet(
      new Request("http://localhost:3000/api/cron/demo", {
        headers: { authorization: "Bearer purge-test-cron" },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const summary = (await response.json()) as Record<string, number>;
    expect(Object.keys(summary).sort()).toEqual([
      "due",
      "failed",
      "purged",
      "reaped",
    ]);
    expect(summary.failed).toBe(0);
    expect(summary.purged).toBeGreaterThanOrEqual(1);
    const after = await assignmentByTokenHash(
      postgres,
      hashDemoToken(started.token),
    );
    expect(after?.state).toBe("purged");
    expect(await demoAuthUsersForAssignment(postgres, row!.id)).toEqual([]);
    expect(await countDemoAuthUsers(postgres, row!.id)).toBe(0);
    const orgs = await postgres.query<{ total: number }>(
      "select count(*)::int as total from public.organizations where id = $1",
      [row!.organizationId],
    );
    expect(orgs.rows[0]?.total).toBe(0);

    await postgres.query(
      "update private.demo_assignments set storage_reconcile_until = now() - interval '1 minute' where id = $1",
      [row!.id],
    );
    const reconcile = await cronGet(
      new Request("http://localhost:3000/api/cron/demo", {
        headers: { authorization: "Bearer purge-test-cron" },
      }),
    );
    expect(reconcile.status).toBe(200);
    const reconcileSummary = (await reconcile.json()) as Record<string, number>;
    expect(reconcileSummary.failed).toBe(0);

    const repeat = await cronGet(
      new Request("http://localhost:3000/api/cron/demo", {
        headers: { authorization: "Bearer purge-test-cron" },
      }),
    );
    expect(repeat.status).toBe(200);
    await expect(repeat.json()).resolves.toEqual({
      reaped: 0,
      due: 0,
      purged: 0,
      failed: 0,
    });
  });
});
