import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  getVerifiedClaims: vi.fn(),
  getVerifiedUser: vi.fn(),
  resolveOrganization: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  getUnreadCount: vi.fn(),
  getDemoRequestContext: vi.fn(),
  headersGet: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
  usePathname: () => "/o/harbour-supply",
}));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
  getVerifiedUser: mocks.getVerifiedUser,
}));

vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganization: mocks.resolveOrganization,
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: mocks.headersGet }),
}));

vi.mock("@/app/organisations/sign-out-action", async () => {
  const { createElement: element } = await import("react");
  return {
    SignOutAction: (props: { label: string }) =>
      element("button", { type: "button" }, props.label),
  };
});

vi.mock("@/features/notifications/queries", () => ({
  getUnreadCount: mocks.getUnreadCount,
}));

vi.mock("@/features/demo/server/guard", () => ({
  getDemoRequestContext: mocks.getDemoRequestContext,
}));

vi.mock("@/features/notifications/components/notification-bell", async () => {
  const { createElement: element } = await import("react");
  return {
    NotificationBell: (props: { countTone?: string }) =>
      element("span", {
        "data-bell-tone": props.countTone ?? "unset",
      }),
  };
});

vi.mock("@/features/demo/components/demo-bar-host", async () => {
  const { createElement: element } = await import("react");
  return {
    DemoBarHost: (props: {
      assignment: { organizationSlug: string };
      currentUserId: string;
      initialRemainingSeconds: number;
    }) =>
      element("div", {
        "data-demo-bar": props.assignment.organizationSlug,
        "data-demo-user": props.currentUserId,
        "data-demo-remaining": String(props.initialRemainingSeconds),
      }),
  };
});

import OrganizationLayout from "@/app/o/[orgSlug]/layout";
import OrgNotFound from "@/app/o/[orgSlug]/not-found";
import { isOrgChromeHidden } from "@/features/demo/components/org-p21-chrome";

const ASSIGNMENT = {
  assignmentId: "assignment-1",
  organizationId: "org-1",
  organizationSlug: "harbour-supply",
  personaUserIds: {
    customer: "maya-id",
    agent: "jordan-id",
    owner: "priya-id",
  },
  idleExpiresAt: "2099-01-01T09:00:00.000Z",
  expiresAt: "2099-01-01T10:00:00.000Z",
};

function layout(
  orgSlug = "harbour-supply",
  role = "customer",
  resolved = true,
) {
  mocks.resolveOrganization.mockResolvedValue(
    resolved
      ? {
          organization: {
            id: "org-1",
            name: "Harbour Supply",
            slug: "harbour-supply",
          },
          membership: { role, status: "active" },
          requestedSlug: "harbour-supply",
        }
      : null,
  );
  return OrganizationLayout({
    children: createElement("div", { "data-child": "" }, "child"),
    params: Promise.resolve({ orgSlug }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.notFound.mockImplementation(() => {
    throw new Error("notFound");
  });
  mocks.getVerifiedClaims.mockResolvedValue({ sub: "maya-id" });
  mocks.getVerifiedUser.mockResolvedValue({
    email: "maya@harbour-supply.invalid",
    user_metadata: { full_name: "Maya Chen" },
  });
  mocks.getUnreadCount.mockResolvedValue(2);
  mocks.getDemoRequestContext.mockReset();
  mocks.getDemoRequestContext.mockResolvedValue({ status: "none" });
  mocks.headersGet.mockReturnValue("/o/harbour-supply");
  mocks.resolveOrganizationForClaims.mockResolvedValue(null);
});

describe("organization layout demo wiring", () => {
  it("keeps the default bell tone and no DemoBar when no demo is active", async () => {
    const customer = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );

    expect(customer).toContain('data-bell-tone="unset"');
    expect(customer).not.toContain("data-demo-bar");
    expect(customer).toContain('data-child=""');
    expect(mocks.notFound).not.toHaveBeenCalled();

    mocks.resolveOrganization.mockResolvedValue({
      organization: {
        id: "org-1",
        name: "Harbour Supply",
        slug: "harbour-supply",
      },
      membership: { role: "agent", status: "active" },
      requestedSlug: "harbour-supply",
    });
    const staff = renderToStaticMarkup(await layout("harbour-supply", "agent"));
    expect(staff).toContain('data-bell-tone="unset"');
    expect(staff).not.toContain("data-demo-bar");
  });

  it("mounts the DemoBar above the header and passes the neutral bell tone to both shells", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({
      status: "active",
      assignment: ASSIGNMENT,
    });

    const customer = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );
    expect(customer).toContain('data-bell-tone="neutral"');
    expect(customer).toContain('data-demo-bar="harbour-supply"');
    expect(customer).toContain('data-demo-user="maya-id"');
    expect(customer.indexOf("data-demo-bar")).toBeLessThan(
      customer.indexOf("<header"),
    );
    expect(mocks.getDemoRequestContext).toHaveBeenCalledTimes(1);

    mocks.getDemoRequestContext.mockClear();
    const staff = renderToStaticMarkup(await layout("harbour-supply", "owner"));
    expect(staff).toContain('data-bell-tone="neutral"');
    expect(staff).toContain('data-demo-bar="harbour-supply"');
    expect(staff.indexOf("data-demo-bar")).toBeLessThan(
      staff.indexOf("<header"),
    );
    expect(mocks.getDemoRequestContext).toHaveBeenCalledTimes(1);
  });

  it("keeps the bar off when the assignment belongs to another organisation slug", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({
      status: "active",
      assignment: { ...ASSIGNMENT, organizationSlug: "harbour-supply-other" },
    });

    const html = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );
    expect(html).not.toContain("data-demo-bar");
    expect(html).toContain('data-bell-tone="unset"');
  });

  it("redirects an expired assignment to the lobby expired state", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({ status: "expired" });

    await expect(layout("harbour-supply", "customer")).rejects.toThrow(
      "redirect:/?demo=expired",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/?demo=expired");
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("keeps a minimal DemoBar shell when the active persona membership no longer resolves", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({
      status: "active",
      assignment: ASSIGNMENT,
    });

    const html = renderToStaticMarkup(
      await layout("harbour-supply", "agent", false),
    );
    expect(html).toContain('data-demo-bar="harbour-supply"');
    expect(html).toContain('data-child=""');
    expect(html).not.toContain("data-bell-tone");
    expect(html).not.toContain('data-shell="staff"');
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("still calls notFound for a missing membership when no demo assignment is active", async () => {
    await expect(layout("harbour-supply", "agent", false)).rejects.toThrow(
      "notFound",
    );
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });

  it("renders DemoBar together with the segment P-21 surface for the removed-member recovery shell", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({
      status: "active",
      assignment: ASSIGNMENT,
    });
    const notFoundView = await OrgNotFound();
    mocks.resolveOrganization.mockResolvedValue(null);

    const html = renderToStaticMarkup(
      await OrganizationLayout({
        children: notFoundView,
        params: Promise.resolve({ orgSlug: "harbour-supply" }),
      }),
    );

    expect(html).toContain('data-demo-bar="harbour-supply"');
    expect(html).toContain('data-shell="demo-recovery"');
    expect(html).toContain("This page does not exist");
    expect(html).toContain(
      "The link may be out of date or mistyped. Nothing has changed in your account.",
    );
    expect(html).toContain("Go to organisations");
    expect(html).toContain("Sign in with another account");
    expect(html).toMatch(
      /<main[^>]*id="main-content"[^>]*data-shell="demo-recovery"/,
    );
    expect(html.match(/<main\b/g)).toHaveLength(1);
    expect(html).not.toContain("<header");
    expect(html).not.toContain("<aside");
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("scopes P-21 chrome suppression to the not-found pathname and restores it on navigation", () => {
    expect(isOrgChromeHidden(null, "/o/harbour-supply")).toBe(false);
    expect(
      isOrgChromeHidden("/o/harbour-supply/tickets/1", "/o/harbour-supply"),
    ).toBe(false);
    expect(
      isOrgChromeHidden(
        "/o/harbour-supply/tickets/1",
        "/o/harbour-supply/tickets/1",
      ),
    ).toBe(true);
  });
});
