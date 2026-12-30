import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRealSession: vi.fn(),
  getDemoSession: vi.fn(),
  isDemoEnabled: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({
  getRealSession: mocks.getRealSession,
  getDemoSession: mocks.getDemoSession,
}));
vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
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

import {
  assertDemoOrganizationId,
  assertDemoOrganizationSlug,
  requireDemoActionSession,
  requireRealActionSession,
} from "@/lib/auth/action-session";
import {
  ForbiddenError,
  UnauthenticatedError,
} from "@/lib/observability/errors";

const REAL_CLAIMS = { sub: "real-user", claims: { sub: "real-user" } };
const DEMO_CLAIMS = { sub: "demo-user", claims: { sub: "demo-user" } };
const DEMO_IDENTITY = {
  status: "active_demo",
  assignmentId: "assignment-1",
  organizationId: "org-demo",
  organizationSlug: "harbour-supply",
  persona: "owner",
  assignmentState: "active",
  idleExpiresAt: null,
  expiresAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isDemoEnabled.mockReturnValue(true);
  mocks.getRealSession.mockResolvedValue({
    status: "real",
    claims: REAL_CLAIMS,
    identity: { status: "real" },
    source: "real",
  });
  mocks.getDemoSession.mockResolvedValue({
    status: "active",
    claims: DEMO_CLAIMS,
    identity: DEMO_IDENTITY,
  });
});

describe("requireRealActionSession", () => {
  it("returns the trusted real session claims for a real identity", async () => {
    const session = await requireRealActionSession();
    expect(session).toEqual({ mode: "real", claims: REAL_CLAIMS });
    expect(mocks.getRealSession).toHaveBeenCalledTimes(1);
    expect(mocks.getDemoSession).not.toHaveBeenCalled();
  });

  it("rejects a missing session as unauthenticated", async () => {
    mocks.getRealSession.mockResolvedValue({ status: "unauthenticated" });
    await expect(requireRealActionSession()).rejects.toBeInstanceOf(
      UnauthenticatedError,
    );
    expect(mocks.getDemoSession).not.toHaveBeenCalled();
  });

  it.each([
    "active_demo",
    "legacy_demo",
    "provisioning_demo",
    "revoked_demo",
    "orphan_demo",
    "mismatch_demo",
  ])("rejects a %s identity as forbidden", async (status) => {
    mocks.getRealSession.mockResolvedValue({
      status: "rejected",
      identity: { ...DEMO_IDENTITY, status },
      source: "real",
    });
    await expect(requireRealActionSession()).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("requireDemoActionSession", () => {
  it("returns the active demo assignment context and never consults the real cookie", async () => {
    const session = await requireDemoActionSession();
    expect(session).toEqual({
      mode: "demo",
      claims: DEMO_CLAIMS,
      assignmentId: "assignment-1",
      organizationId: "org-demo",
      organizationSlug: "harbour-supply",
      persona: "owner",
    });
    expect(mocks.getDemoSession).toHaveBeenCalledTimes(1);
    expect(mocks.getRealSession).not.toHaveBeenCalled();
  });

  it("rejects when demo is disabled, missing, or not active_demo", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);
    await expect(requireDemoActionSession()).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(mocks.getDemoSession).not.toHaveBeenCalled();

    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.getDemoSession.mockResolvedValue({ status: "unauthenticated" });
    await expect(requireDemoActionSession()).rejects.toBeInstanceOf(
      UnauthenticatedError,
    );

    for (const status of [
      "real",
      "legacy_demo",
      "provisioning_demo",
      "revoked_demo",
      "orphan_demo",
      "mismatch_demo",
    ]) {
      mocks.getDemoSession.mockResolvedValue({
        status: "rejected",
        identity: { ...DEMO_IDENTITY, status },
      });
      await expect(requireDemoActionSession()).rejects.toBeInstanceOf(
        ForbiddenError,
      );
    }
    mocks.getDemoSession.mockResolvedValue({
      status: "active",
      claims: DEMO_CLAIMS,
      identity: { ...DEMO_IDENTITY, assignmentState: "purging" },
    });
    await expect(requireDemoActionSession()).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("demo target assertions", () => {
  const session = {
    mode: "demo" as const,
    claims: DEMO_CLAIMS,
    assignmentId: "assignment-1",
    organizationId: "org-demo",
    organizationSlug: "harbour-supply",
    persona: "owner" as const,
  };

  it("accepts only the active assignment's registered slug and id", () => {
    expect(() =>
      assertDemoOrganizationSlug(session, "harbour-supply"),
    ).not.toThrow();
    expect(() => assertDemoOrganizationId(session, "org-demo")).not.toThrow();
  });

  it("rejects a real organisation slug/id or another assignment's target", () => {
    for (const slug of ["real-org", "harbour-supply-other", ""]) {
      expect(() => assertDemoOrganizationSlug(session, slug)).toThrow(
        ForbiddenError,
      );
    }
    for (const id of ["org-real", "org-other", ""]) {
      expect(() => assertDemoOrganizationId(session, id)).toThrow(
        ForbiddenError,
      );
    }
  });
});
