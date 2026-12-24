import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  QuotaExceededError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mocks.headers,
}));

import { logError } from "@/lib/observability/logger";

function parseLogged(errorSpy: { mock: { calls: unknown[][] } }): {
  raw: string;
  record: Record<string, unknown>;
} {
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const call = errorSpy.mock.calls[0];
  expect(call).toHaveLength(1);
  const raw = call[0];
  expect(typeof raw).toBe("string");
  expect(raw).not.toContain("\n");
  return { raw: raw as string, record: JSON.parse(raw as string) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.headers.mockResolvedValue(
    new Headers({
      "x-request-id": "req-123",
      cookie: "sb-access-token=super-secret-cookie",
      authorization: "Bearer super-secret-token",
    }),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logError", () => {
  it("emits one-line JSON with request correlation and limited context", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await logError("api.notifications.failed", new Error("raw failure"), {
      route: "/api/notifications",
      action: "list",
    });

    const { raw, record } = parseLogged(errorSpy);
    expect(record).toEqual({
      timestamp: expect.any(String),
      level: "error",
      event: "api.notifications.failed",
      requestId: "req-123",
      errorName: "Error",
      route: "/api/notifications",
      action: "list",
    });
    expect(Number.isNaN(Date.parse(record.timestamp as string))).toBe(false);
    expect(raw).not.toContain("super-secret");
    expect(raw).not.toContain("raw failure");
    expect(record).not.toHaveProperty("message");
    expect(record).not.toHaveProperty("stack");
  });

  it("never logs error messages, bodies, emails, tokens, cookies or headers", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const sensitive = {
      email: "person@example.test",
      body: "internal note body",
      token: "raw-invitation-token",
      cookie: "sb-access-token=cookie-value",
      headers: { authorization: "Bearer header-token" },
      accessToken: "jwt-access-token-value",
      claims: { sub: "secret-user-id", email: "claim@example.test" },
    };
    const error = Object.assign(
      new Error(
        "internal note body for person@example.test token=raw-invitation-token",
      ),
      sensitive,
    );
    error.cause = Object.assign(
      new Error("driver detail person@example.test"),
      {
        code: "23505",
        constraint: "memberships_user_id_organization_id_key",
        detail: "Key (email)=(person@example.test)",
        headers: sensitive.headers,
      },
    );

    await logError("action.test.failed", error, {
      ...sensitive,
      route: "/o/acme/tickets",
      action: "createTicketAction",
      requestId: "attacker-supplied-id",
    } as unknown as { route?: string; action?: string });

    const { raw, record } = parseLogged(errorSpy);
    expect(record).toEqual({
      timestamp: expect.any(String),
      level: "error",
      event: "action.test.failed",
      requestId: "req-123",
      errorName: "Error",
      sqlState: "23505",
      constraint: "memberships_user_id_organization_id_key",
      route: "/o/acme/tickets",
      action: "createTicketAction",
    });
    for (const secret of [
      "person@example.test",
      "internal note body",
      "raw-invitation-token",
      "cookie-value",
      "header-token",
      "super-secret",
      "attacker-supplied-id",
      "driver detail",
      "Key (email)",
      "jwt-access-token-value",
      "secret-user-id",
      "claim@example.test",
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("traverses nested Drizzle-style cause chains for SQLSTATE and constraint", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const postgresError = Object.assign(
      new Error("duplicate key value violates unique constraint"),
      {
        code: "23505",
        constraint: "organization_invitations_token_hash_key",
      },
    );
    const queryError = new Error("Failed query: insert into invitations", {
      cause: new Error("pg wrapper", { cause: postgresError }),
    });

    await logError("action.invitations.create_failed", queryError, {
      action: "createInvitationAction",
    });

    const { record } = parseLogged(errorSpy);
    expect(record).toMatchObject({
      errorName: "Error",
      sqlState: "23505",
      constraint: "organization_invitations_token_hash_key",
      action: "createInvitationAction",
    });
    expect(record).not.toHaveProperty("code");
  });

  it("logs a taxonomy coded error alongside an underlying PostgreSQL SQLSTATE", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const error = new QuotaExceededError({ code: "quota_exceeded" });
    error.cause = Object.assign(new Error("quota exceeded"), {
      code: "53000",
      constraint: "organizations_storage_used_bytes_check",
    });

    await logError("action.attachments.upload_failed", error, {
      action: "requestAttachmentUploadAction",
    });

    const { record } = parseLogged(errorSpy);
    expect(record).toMatchObject({
      errorName: "QuotaExceededError",
      code: "quota_exceeded",
      sqlState: "53000",
      constraint: "organizations_storage_used_bytes_check",
    });
  });

  it("logs taxonomy coded codes without treating them as SQLSTATE", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await logError(
      "action.tickets.update_failed",
      new ConflictError({ code: "version_conflict" }),
      { action: "updateTicketAction" },
    );

    const { record } = parseLogged(errorSpy);
    expect(record).toMatchObject({
      errorName: "ConflictError",
      code: "version_conflict",
    });
    expect(record).not.toHaveProperty("sqlState");
    expect(record).not.toHaveProperty("constraint");

    errorSpy.mockClear();
    await logError(
      "action.members.change_failed",
      new ForbiddenError({ code: "admin_only" }),
      { action: "changeMemberRoleAction" },
    );
    expect(parseLogged(errorSpy).record).toMatchObject({
      errorName: "ForbiddenError",
      code: "admin_only",
    });
  });

  it("survives cycles and throwing getters in a hostile cause chain", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const hostile: Record<string, unknown> = {};
    Object.defineProperty(hostile, "code", {
      get() {
        throw new Error("getter exploded");
      },
    });
    hostile.cause = hostile;

    await expect(
      logError("action.test.failed", hostile, { action: "hostileAction" }),
    ).resolves.toBeUndefined();

    const { record } = parseLogged(errorSpy);
    expect(record).toMatchObject({
      level: "error",
      event: "action.test.failed",
      action: "hostileAction",
    });
    expect(JSON.stringify(record)).not.toContain("getter exploded");
  });

  it("handles a non-Error thrown value gracefully", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await logError("action.test.failed", "raw string with secret", {
      action: "testAction",
    });

    const { raw, record } = parseLogged(errorSpy);
    expect(record).toMatchObject({
      errorName: "UnknownError",
      action: "testAction",
    });
    expect(raw).not.toContain("raw string with secret");
  });

  it("handles a missing request context without throwing", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mocks.headers.mockRejectedValue(new Error("outside a request scope"));

    await expect(
      logError("action.test.failed", new Error("boom"), {
        action: "testAction",
      }),
    ).resolves.toBeUndefined();

    const { record } = parseLogged(errorSpy);
    expect(record).toMatchObject({
      requestId: null,
      event: "action.test.failed",
      action: "testAction",
    });

    errorSpy.mockClear();
    mocks.headers.mockResolvedValue(new Headers());
    await logError("action.test.failed", new Error("boom"));
    expect(parseLogged(errorSpy).record.requestId).toBeNull();
  });
});
