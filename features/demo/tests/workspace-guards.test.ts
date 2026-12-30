import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getVerifiedClaims: vi.fn(),
  getDemoRequestContext: vi.fn(),
  resolveOrganization: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));
vi.mock("@/features/demo/server/guard", () => ({
  getDemoRequestContext: mocks.getDemoRequestContext,
}));
vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganization: mocks.resolveOrganization,
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
}));

import { requireWorkspaceOrganizationPage } from "@/app/_workspace/guards";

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
const claims = { sub: assignment.personaUserIds.customer, claims: {} };
const resolved = {
  organization: {
    id: assignment.organizationId,
    name: "Harbour Supply",
    slug: "harbour-supply",
  },
  membership: { role: "customer", status: "active" },
  requestedSlug: "harbour-supply",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
  mocks.notFound.mockImplementation(() => {
    throw new Error("NOT_FOUND");
  });
});

describe("real workspace guard rejects demo identities", () => {
  it("redirects to login when the real session resolves to a demo/legacy identity", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);
    await expect(
      requireWorkspaceOrganizationPage("real", "harbour-supply", {
        path: "/tickets",
      }),
    ).rejects.toThrow("REDIRECT:/login?next=%2Fo%2Fharbour-supply%2Ftickets");
    expect(mocks.resolveOrganization).not.toHaveBeenCalled();
    expect(mocks.getDemoRequestContext).not.toHaveBeenCalled();
  });

  it("uses only the real session and never falls back to demo context", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(claims);
    mocks.resolveOrganization.mockResolvedValue(resolved);
    const result = await requireWorkspaceOrganizationPage(
      "real",
      "harbour-supply",
      { path: "/tickets" },
    );
    expect(result).toMatchObject({ claims, role: "customer" });
    expect(mocks.getDemoRequestContext).not.toHaveBeenCalled();
  });
});

describe("demo workspace guard", () => {
  it("uses only the demo context and never the real session", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({
      status: "active",
      assignment,
      claims,
      identity: {
        status: "active_demo",
        assignmentId: assignment.assignmentId,
        organizationId: assignment.organizationId,
        organizationSlug: assignment.organizationSlug,
        persona: "customer",
        assignmentState: "active",
      },
      persona: "customer",
    });
    mocks.resolveOrganizationForClaims.mockResolvedValue(resolved);

    const result = await requireWorkspaceOrganizationPage(
      "demo",
      "harbour-supply",
      { path: "/tickets" },
    );
    expect(result).toMatchObject({ claims, role: "customer" });
    expect(mocks.getVerifiedClaims).not.toHaveBeenCalled();
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      claims,
      "harbour-supply",
    );
  });

  it("rejects a real-only cookie on a demo route without reading real claims", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({ status: "none" });
    await expect(
      requireWorkspaceOrganizationPage("demo", "harbour-supply", {
        path: "/tickets",
      }),
    ).rejects.toThrow("REDIRECT:/demo");
    expect(mocks.getVerifiedClaims).not.toHaveBeenCalled();
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
  });

  it("rejects expired/revoked demo sessions to the safe expired lobby", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({ status: "expired" });
    await expect(
      requireWorkspaceOrganizationPage("demo", "harbour-supply", {
        path: "/tickets",
      }),
    ).rejects.toThrow("REDIRECT:/demo?demo=expired");
    expect(mocks.getVerifiedClaims).not.toHaveBeenCalled();
  });

  it("rejects a route slug that does not match the active assignment organisation", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({
      status: "active",
      assignment,
      claims,
      identity: {},
      persona: "customer",
    });
    await expect(
      requireWorkspaceOrganizationPage("demo", "real-org", { path: "" }),
    ).rejects.toThrow("NOT_FOUND");
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
  });
});
