import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrganizationRole } from "@/lib/permissions/roles";

const mocks = vi.hoisted(() => ({
  requireRealActionSession: vi.fn(),
  requireDemoActionSession: vi.fn(),
  assertDemoOrganizationSlug: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  getTicketCountsRevisionForClaims: vi.fn(),
}));

vi.mock("@/lib/auth/action-session", () => ({
  requireRealActionSession: mocks.requireRealActionSession,
  requireDemoActionSession: mocks.requireDemoActionSession,
  requireActionSession: (mode: "real" | "demo") =>
    mode === "demo"
      ? mocks.requireDemoActionSession()
      : mocks.requireRealActionSession(),
  assertDemoOrganizationSlug: mocks.assertDemoOrganizationSlug,
  assertDemoOrganizationId: () => {},
}));
vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));
vi.mock("@/features/dashboard/queries", () => ({
  getTicketCountsRevisionForClaims: mocks.getTicketCountsRevisionForClaims,
}));

import { checkTicketCountsRevisionAction } from "@/features/dashboard/actions";

const SLUG = "northwind";
const ORGANIZATION_ID = "d1000000-0000-4000-8000-000000000001";
const VIEWER_ID = "d2000000-0000-4000-8000-000000000001";
const claims = { sub: VIEWER_ID, claims: { sub: VIEWER_ID } };
const REVISION = { revision: "rev-1", updatedAt: "2026-12-18T09:41:00.000Z" };

function resolvedOrganization(role: OrganizationRole = "agent") {
  return {
    organization: { id: ORGANIZATION_ID, name: "Northwind", slug: SLUG },
    membership: { role, status: "active" as const },
    requestedSlug: SLUG,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireRealActionSession.mockResolvedValue({ mode: "real", claims });
  mocks.resolveOrganizationForClaims.mockResolvedValue(resolvedOrganization());
  mocks.getTicketCountsRevisionForClaims.mockResolvedValue(REVISION);
});

describe("checkTicketCountsRevisionAction", () => {
  it.each(["owner", "admin", "agent"] as const)(
    "returns the revision for an active %s",
    async (role) => {
      mocks.resolveOrganizationForClaims.mockResolvedValue(
        resolvedOrganization(role),
      );

      await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toEqual({
        revision: REVISION.revision,
      });
      expect(mocks.getTicketCountsRevisionForClaims).toHaveBeenCalledWith(
        claims,
        ORGANIZATION_ID,
      );
    },
  );

  it.each([
    "",
    "   ",
    "Northwind",
    "north wind",
    "northwind!",
    "login",
    "a".repeat(65),
  ])(
    "returns null for the invalid slug %j without a session lookup",
    async (slug) => {
      await expect(checkTicketCountsRevisionAction(slug)).resolves.toBeNull();
      expect(mocks.requireRealActionSession).not.toHaveBeenCalled();
      expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
      expect(mocks.getTicketCountsRevisionForClaims).not.toHaveBeenCalled();
    },
  );

  it("returns null without a verified session", async () => {
    mocks.requireRealActionSession.mockRejectedValue(
      new Error("unauthenticated"),
    );

    await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toBeNull();
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
    expect(mocks.getTicketCountsRevisionForClaims).not.toHaveBeenCalled();
  });

  it("returns null when the session lookup rejects", async () => {
    mocks.requireRealActionSession.mockRejectedValue(
      new Error("session failed"),
    );

    await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toBeNull();
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
    expect(mocks.getTicketCountsRevisionForClaims).not.toHaveBeenCalled();
  });

  it("returns null for an unresolved organisation", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(null);

    await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toBeNull();
    expect(mocks.getTicketCountsRevisionForClaims).not.toHaveBeenCalled();
  });

  it("returns null when organisation resolution rejects", async () => {
    mocks.resolveOrganizationForClaims.mockRejectedValue(new Error("resolve"));

    await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toBeNull();
    expect(mocks.getTicketCountsRevisionForClaims).not.toHaveBeenCalled();
  });

  it("returns null for a non-staff member", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("customer"),
    );

    await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toBeNull();
    expect(mocks.getTicketCountsRevisionForClaims).not.toHaveBeenCalled();
  });

  it("returns null when the revision query finds nothing", async () => {
    mocks.getTicketCountsRevisionForClaims.mockResolvedValue(null);

    await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toBeNull();
  });

  it("returns null when the revision query rejects", async () => {
    mocks.getTicketCountsRevisionForClaims.mockRejectedValue(
      new Error("query failed"),
    );

    await expect(checkTicketCountsRevisionAction(SLUG)).resolves.toBeNull();
  });
});
