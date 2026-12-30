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

import {
  canonicalOrganizationHref,
  requireOrganizationPage,
} from "@/app/o/[orgSlug]/require-organization-page";

const canonicalOrganization = {
  organization: { id: "org-1", name: "Canonical", slug: "canonical" },
  membership: { role: "admin", status: "active" },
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

describe("canonicalOrganizationHref", () => {
  it("builds the canonical path with raw query, arrays and encoding", () => {
    const href = canonicalOrganizationHref("canonical", "/settings", {
      saved: "1",
      tag: ["a", "b"],
      q: "a b&c",
      missing: undefined,
      empty: [],
    });

    const address = new URL(href, "http://localhost");
    expect(address.pathname).toBe("/o/canonical/settings");
    expect(address.searchParams.get("saved")).toBe("1");
    expect(address.searchParams.getAll("tag")).toEqual(["a", "b"]);
    expect(address.searchParams.get("q")).toBe("a b&c");
    expect(address.searchParams.has("missing")).toBe(false);
    expect(address.searchParams.has("empty")).toBe(false);
    expect(href).toContain("q=a+b%26c");
  });

  it("omits the query entirely when there is nothing to forward", () => {
    expect(canonicalOrganizationHref("canonical", "/invitations")).toBe(
      "/o/canonical/invitations",
    );
  });
});

describe("requireOrganizationPage guards", () => {
  it("redirects to login with an encoded next and never resolves when unauthenticated", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    await expect(
      requireOrganizationPage("my-org", { path: "/settings" }),
    ).rejects.toThrow(/^redirect:/);

    expect(mocks.redirect).toHaveBeenCalledWith(
      "/login?next=%2Fo%2Fmy-org%2Fsettings",
    );
    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("denies a removed or suspended member without redirecting", async () => {
    // The resolver filters on an active membership, so a removed or suspended
    // member resolves to null and the page must be a 404 (P-21).
    mocks.resolveOrganizationForClaims.mockResolvedValue(null);

    await expect(
      requireOrganizationPage("missing-org", { path: "/settings" }),
    ).rejects.toThrow(/^notFound/);

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("reuses the request-cached tenant resolution for the requested slug", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      ...canonicalOrganization,
      requestedSlug: "canonical",
    });

    const result = await requireOrganizationPage("canonical", {
      path: "/settings",
    });

    expect(result).toEqual({
      claims: { sub: "user-1" },
      organization: canonicalOrganization.organization,
      role: "admin",
    });
    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      { sub: "user-1" },
      "canonical",
    );
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("redirects an old slug to the canonical path with the whole raw query", async () => {
    await expect(
      requireOrganizationPage("old-slug", {
        path: "/settings",
        searchParams: {
          saved: "1",
          foo: "bar",
          tag: ["a", "b"],
          encoded: "a b&c",
          missing: undefined,
        },
      }),
    ).rejects.toThrow(/^redirect:/);

    expect(mocks.redirect).toHaveBeenCalledTimes(1);
    const target = mocks.redirect.mock.calls[0]?.[0] as string;
    const address = new URL(target, "http://localhost");

    expect(address.pathname).toBe("/o/canonical/settings");
    expect(address.searchParams.get("saved")).toBe("1");
    expect(address.searchParams.get("foo")).toBe("bar");
    expect(address.searchParams.getAll("tag")).toEqual(["a", "b"]);
    expect(address.searchParams.get("encoded")).toBe("a b&c");
    expect(address.searchParams.has("missing")).toBe(false);
  });

  it("keeps the canonical path when the query looks off-site", async () => {
    await expect(
      requireOrganizationPage("old-slug", {
        path: "/invitations",
        searchParams: { from: "https://example.test/off-site" },
      }),
    ).rejects.toThrow(/^redirect:/);

    const target = mocks.redirect.mock.calls[0]?.[0] as string;
    expect(target.startsWith("/o/canonical/invitations?")).toBe(true);
    const address = new URL(target, "http://localhost");
    expect(address.pathname).toBe("/o/canonical/invitations");
    expect(address.searchParams.get("from")).toBe(
      "https://example.test/off-site",
    );
  });

  it("does not role-check inside the helper so callers own P-23 or notFound", async () => {
    mocks.resolveOrganizationForClaims.mockResolvedValue({
      organization: canonicalOrganization.organization,
      membership: { role: "customer", status: "active" },
      requestedSlug: "canonical",
    });

    const result = await requireOrganizationPage("canonical", {
      path: "/settings",
    });

    expect(result.role).toBe("customer");
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
