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

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));

import { requireCustomerPage } from "@/app/o/[orgSlug]/tickets/require-customer";
import { requireTicketPage } from "@/app/o/[orgSlug]/tickets/require-ticket-page";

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
  mocks.notFound.mockImplementation(() => {
    throw new Error("notFound");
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

describe("requireTicketPage guards", () => {
  it("redirects to login with an encoded next and never resolves when unauthenticated", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    await expect(requireTicketPage("my-org", "/12")).rejects.toThrow(
      /^redirect:/,
    );

    expect(mocks.redirect).toHaveBeenCalledWith(
      "/login?next=%2Fo%2Fmy-org%2Ftickets",
    );
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("calls notFound without redirecting when unresolved", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue(null);

    await expect(requireTicketPage("missing-org")).rejects.toThrow(/^notFound/);

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns claims, organization and role on the canonical slug", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      ...canonicalOrganization,
      requestedSlug: "canonical",
    });

    const result = await requireTicketPage("canonical", "/12");

    expect(result).toEqual({
      claims: { sub: "user-1" },
      organization: canonicalOrganization.organization,
      role: "agent",
    });
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      { sub: "user-1" },
      "canonical",
    );
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("lets a customer through on the canonical slug", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "customer", status: "active" },
      requestedSlug: "canonical",
    });

    const result = await requireTicketPage("canonical");

    expect(result.role).toBe("customer");
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("calls notFound for a non-staff, non-customer role", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "viewer", status: "active" },
      requestedSlug: "canonical",
    });

    await expect(requireTicketPage("canonical")).rejects.toThrow(/^notFound/);

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("redirects an old slug before the role check runs", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "viewer", status: "active" },
      requestedSlug: "old-slug",
    });

    await expect(requireTicketPage("old-slug", "/12")).rejects.toThrow(
      /^redirect:/,
    );

    expect(mocks.redirect).toHaveBeenCalledWith("/o/canonical/tickets/12");
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("forwards array search params and drops undefined entries", async () => {
    await expect(
      requireTicketPage("old-slug", "/12", {
        tag: ["a", "b"],
        status: "open",
        query: undefined,
        empty: [],
      }),
    ).rejects.toThrow(/^redirect:/);

    const target = mocks.redirect.mock.calls[0]?.[0] as string;
    const address = new URL(target, "http://localhost");

    expect(address.pathname).toBe("/o/canonical/tickets/12");
    expect(address.searchParams.getAll("tag")).toEqual(["a", "b"]);
    expect(address.searchParams.get("status")).toBe("open");
    expect(address.searchParams.has("query")).toBe(false);
    expect(address.searchParams.has("empty")).toBe(false);
  });
});

describe("requireCustomerPage wrapper", () => {
  it("keeps the incoming search through the canonical redirect", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "customer", status: "active" },
      requestedSlug: "old-slug",
    });

    await expect(
      requireCustomerPage("old-slug", "/new", { foo: "bar" }),
    ).rejects.toThrow(/^redirect:/);

    const target = mocks.redirect.mock.calls[0]?.[0] as string;
    expect(target).toBe("/o/canonical/tickets/new?foo=bar");
  });

  it("redirects an old slug before the customer role check runs", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "agent", status: "active" },
      requestedSlug: "old-slug",
    });

    await expect(requireCustomerPage("old-slug", "/new")).rejects.toThrow(
      /^redirect:/,
    );

    expect(mocks.redirect).toHaveBeenCalledWith("/o/canonical/tickets/new");
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("returns claims and organization for a customer on the canonical slug", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "customer", status: "active" },
      requestedSlug: "canonical",
    });

    const result = await requireCustomerPage("canonical", "/new");

    expect(result).toEqual({
      claims: { sub: "user-1" },
      organization: canonicalOrganization.organization,
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("calls notFound for a staff role on the canonical slug", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "agent", status: "active" },
      requestedSlug: "canonical",
    });

    await expect(requireCustomerPage("canonical", "/new")).rejects.toThrow(
      /^notFound/,
    );

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe.each([
  {
    name: "requireTicketPage",
    guard: requireTicketPage,
    subPath: "/12",
    allowedRoles: ["owner", "admin", "agent", "customer"],
    returnsRole: true,
  },
  {
    name: "requireCustomerPage",
    guard: requireCustomerPage,
    subPath: "/new",
    allowedRoles: ["customer"],
    returnsRole: false,
  },
])("$name role outcomes", ({ guard, subPath, allowedRoles, returnsRole }) => {
  it.each(["owner", "admin", "agent", "customer", "viewer"])(
    "pins the %s role outcome and return shape",
    async (role) => {
      mocks.resolveOrganizationForClaims.mockResolvedValue({
        organization: canonicalOrganization.organization,
        membership: { role, status: "active" },
        requestedSlug: "canonical",
      });

      if (allowedRoles.includes(role)) {
        const result = await guard("canonical", subPath);

        expect(result).toEqual({
          claims: { sub: "user-1" },
          organization: canonicalOrganization.organization,
          ...(returnsRole ? { role } : {}),
        });
        expect(mocks.notFound).not.toHaveBeenCalled();
        expect(mocks.redirect).not.toHaveBeenCalled();
      } else {
        await expect(guard("canonical", subPath)).rejects.toThrow(/^notFound/);

        expect(mocks.notFound).toHaveBeenCalledTimes(1);
        expect(mocks.redirect).not.toHaveBeenCalled();
      }
    },
  );

  it("redirects to the canonical path before checking role for a disallowed role", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "viewer", status: "active" },
      requestedSlug: "old-slug",
    });

    await expect(guard("old-slug", subPath, { q: "1" })).rejects.toThrow(
      /^redirect:/,
    );

    expect(mocks.redirect).toHaveBeenCalledWith(
      `/o/canonical/tickets${subPath}?q=1`,
    );
    expect(mocks.notFound).not.toHaveBeenCalled();
  });
});
