import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  resolve: vi.fn(),
  retire: vi.fn(),
  purge: vi.fn(),
  logError: vi.fn(),
  getDemoSession: vi.fn(),
}));

vi.mock("react", () => ({
  cache: <T>(fn: T) => fn,
}));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("@/features/demo/server/assignments", () => ({
  resolveDemoAssignment: mocks.resolve,
  retireDemoAssignment: mocks.retire,
}));
vi.mock("@/features/demo/server/purge", () => ({
  purgeDemoTokenByHash: async (tokenHash: string) => {
    const retired = await mocks.retire(tokenHash);
    if (!retired) return null;
    await mocks.purge(retired.assignmentId);
    return retired.assignmentId;
  },
}));
vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));
vi.mock("@/lib/auth/server", () => ({
  getDemoSession: mocks.getDemoSession,
}));
vi.mock("@/lib/auth/identity", () => ({
  isActiveDemoIdentity: (
    identity: {
      status?: string;
      assignmentId?: string | null;
      organizationId?: string | null;
      organizationSlug?: string | null;
      persona?: string | null;
      assignmentState?: string | null;
    } | null,
  ) =>
    identity?.status === "active_demo" &&
    typeof identity.assignmentId === "string" &&
    typeof identity.organizationId === "string" &&
    typeof identity.organizationSlug === "string" &&
    typeof identity.persona === "string" &&
    identity.assignmentState === "active",
}));

import { getDemoRequestContext } from "@/features/demo/server/guard";
import { DEMO_ASSIGNMENT_COOKIE } from "@/features/demo/server/cookies";
import { hashDemoToken } from "@/features/demo/server/request";

const originalDemoEnabled = process.env.DEMO_ENABLED;

const assignment = {
  assignmentId: "8c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationId: "9c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationSlug: "harbour-supply",
  personaUserIds: {
    customer: "ac0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
    agent: "bc0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
    owner: "cc0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  },
  idleExpiresAt: "2026-12-25T22:00:00.000Z",
  expiresAt: "2026-12-25T23:00:00.000Z",
};

const activeIdentity = {
  status: "active_demo" as const,
  assignmentId: assignment.assignmentId,
  organizationId: assignment.organizationId,
  organizationSlug: assignment.organizationSlug,
  persona: "customer" as const,
  assignmentState: "active",
  idleExpiresAt: assignment.idleExpiresAt,
  expiresAt: assignment.expiresAt,
};

const claims = {
  sub: assignment.personaUserIds.customer,
  claims: { sub: assignment.personaUserIds.customer },
};

function stubCookie(value?: string) {
  const get = vi.fn(() =>
    value === undefined ? undefined : { name: DEMO_ASSIGNMENT_COOKIE, value },
  );
  mocks.cookies.mockResolvedValue({ get });
  return get;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.DEMO_ENABLED = "1";
  mocks.logError.mockResolvedValue(undefined);
  mocks.getDemoSession.mockResolvedValue({
    status: "active",
    claims,
    identity: activeIdentity,
  });
});

afterEach(() => {
  if (originalDemoEnabled === undefined) {
    delete process.env.DEMO_ENABLED;
  } else {
    process.env.DEMO_ENABLED = originalDemoEnabled;
  }
});

describe("getDemoRequestContext", () => {
  it("reports disabled without reading cookies when demo mode is off", async () => {
    delete process.env.DEMO_ENABLED;
    const get = stubCookie("token");
    await expect(getDemoRequestContext()).resolves.toEqual({
      status: "disabled",
    });
    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.getDemoSession).not.toHaveBeenCalled();
  });

  it("reports none when there is no assignment cookie even if a demo session exists", async () => {
    const get = stubCookie();
    await expect(getDemoRequestContext()).resolves.toEqual({ status: "none" });
    expect(get).toHaveBeenCalledWith(DEMO_ASSIGNMENT_COOKIE);
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.getDemoSession).not.toHaveBeenCalled();
  });

  it("resolves an active assignment only with a matching active_demo demo session", async () => {
    stubCookie("raw-token");
    mocks.resolve.mockResolvedValue(assignment);

    await expect(getDemoRequestContext()).resolves.toEqual({
      status: "active",
      assignment,
      claims,
      identity: activeIdentity,
      persona: "customer",
    });
    expect(mocks.resolve).toHaveBeenCalledWith({
      tokenHash: hashDemoToken("raw-token"),
      touch: true,
    });
    expect(mocks.getDemoSession).toHaveBeenCalledTimes(1);
    expect(mocks.retire).not.toHaveBeenCalled();
    expect(mocks.purge).not.toHaveBeenCalled();
  });

  it.each([
    ["missing session", { status: "unauthenticated" }],
    [
      "rejected session",
      {
        status: "rejected",
        identity: { ...activeIdentity, status: "revoked_demo" },
      },
    ],
  ])(
    "returns expired for a %s without purging the assignment",
    async (_label, session) => {
      stubCookie("raw-token");
      mocks.resolve.mockResolvedValue(assignment);
      mocks.getDemoSession.mockResolvedValue(session);

      await expect(getDemoRequestContext()).resolves.toEqual({
        status: "expired",
      });
      expect(mocks.retire).not.toHaveBeenCalled();
      expect(mocks.purge).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      "assignment mismatch",
      {
        identity: {
          ...activeIdentity,
          assignmentId: "11111111-1111-4111-8111-111111111111",
        },
      },
    ],
    [
      "organisation mismatch",
      {
        identity: {
          ...activeIdentity,
          organizationId: "11111111-1111-4111-8111-111111111111",
        },
      },
    ],
    [
      "slug mismatch",
      { identity: { ...activeIdentity, organizationSlug: "other-org" } },
    ],
    [
      "persona/user mismatch",
      { identity: { ...activeIdentity, persona: "owner" } },
    ],
    ["claims mismatch", { claims: { sub: "other-user", claims: {} } }],
  ])("fails closed on %s", async (_label, override) => {
    stubCookie("raw-token");
    mocks.resolve.mockResolvedValue(assignment);
    mocks.getDemoSession.mockResolvedValue({
      status: "active",
      claims,
      identity: activeIdentity,
      ...override,
    });

    await expect(getDemoRequestContext()).resolves.toEqual({
      status: "expired",
    });
  });

  it("lazily retires and purges an expired or unknown-but-stored assignment", async () => {
    stubCookie("raw-token");
    mocks.resolve.mockResolvedValue(null);
    mocks.retire.mockResolvedValue({
      assignmentId: assignment.assignmentId,
      state: "purging",
    });
    mocks.purge.mockResolvedValue({});

    await expect(getDemoRequestContext()).resolves.toEqual({
      status: "expired",
    });
    expect(mocks.retire).toHaveBeenCalledWith(hashDemoToken("raw-token"));
    expect(mocks.purge).toHaveBeenCalledWith(assignment.assignmentId);
    expect(mocks.getDemoSession).not.toHaveBeenCalled();
  });

  it("is expired and best-effort when the token is unknown or cleanup fails", async () => {
    stubCookie("raw-token");
    mocks.resolve.mockResolvedValue(null);
    mocks.retire.mockResolvedValue(null);
    await expect(getDemoRequestContext()).resolves.toEqual({
      status: "expired",
    });
    expect(mocks.purge).not.toHaveBeenCalled();

    mocks.retire.mockResolvedValue({
      assignmentId: assignment.assignmentId,
      state: "purging",
    });
    mocks.purge.mockRejectedValue(new Error("storage down"));
    await expect(getDemoRequestContext()).resolves.toEqual({
      status: "expired",
    });
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.guard.expire.failed",
      expect.any(Error),
      { route: "demo.guard" },
    );
    const loggedArgs = JSON.stringify(mocks.logError.mock.calls);
    expect(loggedArgs).not.toContain("raw-token");
  });
});
