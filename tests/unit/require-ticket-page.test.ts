import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  getVerifiedClaims: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
}));

vi.mock("../../lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

vi.mock("../../lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));

import { requireTicketPage } from "../../app/o/[orgSlug]/tickets/require-ticket-page";

const canonicalOrganization = {
  organization: { id: "org-1", name: "Canonical", slug: "canonical" },
  membership: { role: "agent", status: "active" },
  requestedSlug: "old-slug",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.getVerifiedClaims.mockResolvedValue({ sub: "user-1" });
  mocks.resolveOrganizationForClaims.mockResolvedValue(canonicalOrganization);
});

describe("requireTicketPage canonical slug redirect", () => {
  it("keeps the incoming search so a queue filter survives the redirect", async () => {
    const from = "/o/canonical/tickets?status=open&priority=high";

    await expect(
      requireTicketPage("old-slug", "/12", { from }),
    ).rejects.toThrow(/^redirect:/);

    expect(mocks.redirect).toHaveBeenCalledTimes(1);
    const target = mocks.redirect.mock.calls[0]?.[0] as string;
    const address = new URL(target, "http://localhost");

    expect(address.pathname).toBe("/o/canonical/tickets/12");
    expect(address.searchParams.get("from")).toBe(from);
  });

  it("stays on the canonical ticket path even when from names another site", async () => {
    await expect(
      requireTicketPage("old-slug", "/12", {
        from: "https://example.test/off-site",
      }),
    ).rejects.toThrow(/^redirect:/);

    const target = mocks.redirect.mock.calls[0]?.[0] as string;
    expect(target.startsWith("/o/canonical/tickets/12?")).toBe(true);
    expect(new URL(target, "http://localhost").pathname).toBe(
      "/o/canonical/tickets/12",
    );
  });
});
