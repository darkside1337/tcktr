import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logError: vi.fn(),
  claimDemoSlot: vi.fn(),
  registerDemoPersonaIdentity: vi.fn(),
  resolveDemoAssignment: vi.fn(),
  retireDemoAssignment: vi.fn(),
  seedAndActivateDemoAssignment: vi.fn(),
  createDemoAuthUser: vi.fn(),
  deleteVerifiedDemoAuthUsers: vi.fn(),
  revokeDemoAuthSession: vi.fn(),
  extractDemoAccessTokenFromCookies: vi.fn(),
  verifyActiveDemoPersona: vi.fn(),
  runLazyDemoSweep: vi.fn(),
  purgeDemoAssignment: vi.fn(),
  mintDemoPersonaSession: vi.fn(),
  getStaffTicketDetail: vi.fn(),
  getTicketDetail: vi.fn(),
}));

vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));
vi.mock("@/features/tickets/queries", () => ({
  getStaffTicketDetail: mocks.getStaffTicketDetail,
  getTicketDetail: mocks.getTicketDetail,
}));
vi.mock("@/features/demo/server/assignments", () => ({
  claimDemoSlot: mocks.claimDemoSlot,
  registerDemoPersonaIdentity: mocks.registerDemoPersonaIdentity,
  resolveDemoAssignment: mocks.resolveDemoAssignment,
  retireDemoAssignment: mocks.retireDemoAssignment,
  seedAndActivateDemoAssignment: mocks.seedAndActivateDemoAssignment,
  verifyActiveDemoPersona: mocks.verifyActiveDemoPersona,
}));
vi.mock("@/features/demo/server/auth-users", () => ({
  createDemoAuthUser: mocks.createDemoAuthUser,
  deleteVerifiedDemoAuthUsers: mocks.deleteVerifiedDemoAuthUsers,
  revokeDemoAuthSession: mocks.revokeDemoAuthSession,
}));
vi.mock("@/features/demo/server/purge", () => ({
  runLazyDemoSweep: mocks.runLazyDemoSweep,
  purgeDemoAssignment: mocks.purgeDemoAssignment,
  purgeDemoTokenByHash: async (tokenHash: string) => {
    const retired = await mocks.retireDemoAssignment(tokenHash);
    if (!retired) return null;
    await mocks.purgeDemoAssignment(retired.assignmentId);
    return retired.assignmentId;
  },
}));
vi.mock("@/features/demo/server/session", () => ({
  extractDemoAccessTokenFromCookies: mocks.extractDemoAccessTokenFromCookies,
  mintDemoPersonaSession: mocks.mintDemoPersonaSession,
}));

import {
  exitDemoAssignment,
  resetDemoAssignment,
  switchDemoPersona,
} from "@/features/demo/server/service";
import {
  DEMO_ASSIGNMENT_COOKIE,
  DEMO_TOUR_COOKIE,
} from "@/features/demo/server/cookies";

const ASSIGNMENT_ID = "8c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10";
const REAL_AUTH_COOKIE = "tcktr-real-auth-token";
const DEMO_AUTH_COOKIE = "tcktr-demo-auth-token";
const EXISTING_COOKIES = [
  { name: DEMO_ASSIGNMENT_COOKIE, value: "raw-assignment-token" },
  { name: DEMO_TOUR_COOKIE, value: `free:${ASSIGNMENT_ID}` },
  { name: DEMO_AUTH_COOKIE, value: "demo-session" },
  { name: `${DEMO_AUTH_COOKIE}.0`, value: "demo-chunk" },
  { name: `${DEMO_AUTH_COOKIE}-code-verifier`, value: "demo-verifier" },
  { name: REAL_AUTH_COOKIE, value: "real-session" },
  { name: "sb-127-auth-token", value: "legacy-real-session" },
];

const RESOLVED = {
  assignmentId: ASSIGNMENT_ID,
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

function expectDemoCookieClears(
  cookies: ReadonlyArray<{ name: string; value: string }>,
) {
  const byName = new Map(cookies.map((cookie) => [cookie.name, cookie.value]));
  expect(byName.get(DEMO_ASSIGNMENT_COOKIE)).toBe("");
  expect(byName.get(DEMO_TOUR_COOKIE)).toBe("");
  expect(byName.get(DEMO_AUTH_COOKIE)).toBe("");
  expect(byName.get(`${DEMO_AUTH_COOKIE}.0`)).toBe("");
  expect(byName.get(`${DEMO_AUTH_COOKIE}-code-verifier`)).toBe("");
  expect(byName.has(REAL_AUTH_COOKIE)).toBe(false);
  expect(byName.has("sb-127-auth-token")).toBe(false);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.logError.mockResolvedValue(undefined);
  mocks.extractDemoAccessTokenFromCookies.mockReturnValue(null);
  mocks.verifyActiveDemoPersona.mockResolvedValue(true);
  mocks.revokeDemoAuthSession.mockResolvedValue(undefined);
  mocks.runLazyDemoSweep.mockResolvedValue({
    reaped: 0,
    due: 0,
    purged: 0,
    failed: 0,
  });
  mocks.resolveDemoAssignment.mockResolvedValue(RESOLVED);
  mocks.retireDemoAssignment.mockResolvedValue({
    assignmentId: ASSIGNMENT_ID,
    state: "purging",
  });
  mocks.purgeDemoAssignment.mockResolvedValue({
    status: "purged",
    assignmentId: ASSIGNMENT_ID,
    state: "purged",
    purgedAt: "2026-12-25T23:00:00.000Z",
    organizationIds: [],
    attachmentPaths: [],
    avatarPaths: [],
  });
});

describe("demo exit cleanup cookies", () => {
  it("clears demo cookies and logs safely when purge throws", async () => {
    const failure = new Error("purge failed raw-token-secret");
    mocks.purgeDemoAssignment.mockRejectedValue(failure);

    const result = await exitDemoAssignment({
      token: "raw-assignment-token",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("exited");
    expect(result.location).toBe("/");
    expectDemoCookieClears(result.cookies);
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.exit.cleanup.failed",
      failure,
      { route: "demo.service", assignmentId: ASSIGNMENT_ID },
    );
  });

  it("clears demo cookies when purge preflight fails", async () => {
    mocks.purgeDemoAssignment.mockResolvedValue({
      status: "preflight_failed",
      assignmentId: ASSIGNMENT_ID,
      state: "purging",
      failedChecks: ["orphan_marker_identity"],
      unexpected: {},
      personaUserIds: { customer: null, agent: null, owner: null },
      checkedAt: "2026-12-25T23:00:00.000Z",
    });

    const result = await exitDemoAssignment({
      token: "raw-assignment-token",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("exited");
    expectDemoCookieClears(result.cookies);
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.exit.purge.preflight_failed",
      expect.any(Error),
      { route: "demo.service", assignmentId: ASSIGNMENT_ID },
    );
  });

  it("clears demo cookies when resolution throws", async () => {
    mocks.resolveDemoAssignment.mockRejectedValue(new Error("db down"));

    const result = await exitDemoAssignment({
      token: "raw-assignment-token",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("exited");
    expectDemoCookieClears(result.cookies);
    expect(mocks.retireDemoAssignment).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.exit.cleanup.failed",
      expect.any(Error),
      { route: "demo.service" },
    );
  });
});

describe("demo reset cleanup cookies", () => {
  it("returns expired with demo cookie clears and no provisioning when purge throws", async () => {
    const failure = new Error("purge failed");
    mocks.purgeDemoAssignment.mockRejectedValue(failure);

    const result = await resetDemoAssignment({
      token: "raw-assignment-token",
      ip: "203.0.113.9",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("expired");
    if (result.status === "expired") {
      expect(result.location).toBe("/demo?demo=expired");
      expectDemoCookieClears(result.cookies);
    }
    expect(mocks.retireDemoAssignment).toHaveBeenCalledOnce();
    expect(mocks.claimDemoSlot).not.toHaveBeenCalled();
    expect(mocks.createDemoAuthUser).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.reset.purge.failed",
      failure,
      { route: "demo.service", assignmentId: ASSIGNMENT_ID },
    );
  });

  it("returns expired with demo cookie clears and no provisioning when purge preflight fails", async () => {
    mocks.purgeDemoAssignment.mockResolvedValue({
      status: "preflight_failed",
      assignmentId: ASSIGNMENT_ID,
      state: "purging",
      failedChecks: ["foreign_attachment"],
      unexpected: {},
      personaUserIds: { customer: null, agent: null, owner: null },
      checkedAt: "2026-12-25T23:00:00.000Z",
    });

    const result = await resetDemoAssignment({
      token: "raw-assignment-token",
      ip: "203.0.113.9",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("expired");
    if (result.status === "expired") {
      expectDemoCookieClears(result.cookies);
    }
    expect(mocks.claimDemoSlot).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.reset.purge.preflight_failed",
      expect.any(Error),
      { route: "demo.service", assignmentId: ASSIGNMENT_ID },
    );
  });

  it("returns expired with demo cookie clears when retire throws", async () => {
    mocks.retireDemoAssignment.mockRejectedValue(new Error("retire failed"));

    const result = await resetDemoAssignment({
      token: "raw-assignment-token",
      ip: "203.0.113.9",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("expired");
    if (result.status === "expired") {
      expectDemoCookieClears(result.cookies);
    }
    expect(mocks.purgeDemoAssignment).not.toHaveBeenCalled();
    expect(mocks.claimDemoSlot).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.reset.retire.failed",
      expect.any(Error),
      { route: "demo.service", assignmentId: ASSIGNMENT_ID },
    );
  });

  it("returns expired with demo cookie clears when the token is missing", async () => {
    const result = await resetDemoAssignment({
      token: null,
      ip: "203.0.113.9",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("expired");
    if (result.status === "expired") {
      expectDemoCookieClears(result.cookies);
    }
    expect(mocks.resolveDemoAssignment).not.toHaveBeenCalled();
    expect(mocks.claimDemoSlot).not.toHaveBeenCalled();
  });
});

describe("demo switch expired cookie cleanup", () => {
  it("clears demo cookies when the token is missing", async () => {
    const result = await switchDemoPersona({
      token: null,
      persona: "agent",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("expired");
    if (result.status === "expired") {
      expectDemoCookieClears(result.cookies);
    }
    expect(mocks.resolveDemoAssignment).not.toHaveBeenCalled();
  });

  it("clears demo cookies when resolution returns null", async () => {
    mocks.resolveDemoAssignment.mockResolvedValue(null);
    mocks.retireDemoAssignment.mockResolvedValue(null);

    const result = await switchDemoPersona({
      token: "raw-assignment-token",
      persona: "agent",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("expired");
    if (result.status === "expired") {
      expectDemoCookieClears(result.cookies);
    }
    expect(mocks.mintDemoPersonaSession).not.toHaveBeenCalled();
  });

  it("clears demo cookies and returns expired when resolution throws", async () => {
    const failure = new Error("resolve failed");
    mocks.resolveDemoAssignment.mockRejectedValue(failure);

    const result = await switchDemoPersona({
      token: "raw-assignment-token",
      persona: "agent",
      existingCookies: EXISTING_COOKIES,
    });

    expect(result.status).toBe("expired");
    if (result.status === "expired") {
      expectDemoCookieClears(result.cookies);
    }
    expect(mocks.logError).toHaveBeenCalledWith(
      "demo.switch.resolve.failed",
      failure,
      { route: "demo.service" },
    );
  });
});
