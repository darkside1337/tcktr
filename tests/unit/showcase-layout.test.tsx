import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  getVerifiedClaims: vi.fn(),
  getVerifiedUser: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  getUnreadCountForClaims: vi.fn(),
  getDemoRequestContext: vi.fn(),
  getDemoTourContext: vi.fn(),
  headersGet: vi.fn(),
  setDemoTourModeAction: vi.fn(),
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
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: mocks.headersGet }),
}));

vi.mock("@/components/shared/sign-out-action", async () => {
  const { createElement: element } = await import("react");
  return {
    SignOutAction: (props: { label: string }) =>
      element("button", { type: "button" }, props.label),
  };
});

vi.mock("@/features/notifications/queries", () => ({
  getUnreadCountForClaims: mocks.getUnreadCountForClaims,
}));

vi.mock("@/features/demo/server/guard", () => ({
  getDemoRequestContext: mocks.getDemoRequestContext,
}));

vi.mock("@/features/demo/server/tour-snapshot", () => ({
  getDemoTourContext: mocks.getDemoTourContext,
}));

vi.mock("@/features/demo/server/tour-actions", () => ({
  setDemoTourModeAction: mocks.setDemoTourModeAction,
}));

vi.mock("@/features/demo/components/demo-session", async () => {
  const { createElement: element } = await import("react");
  return {
    DemoSessionProvider: (props: {
      initialRemainingSeconds: number;
      children?: ReactNode;
    }) =>
      element(
        "div",
        { "data-demo-session": String(props.initialRemainingSeconds) },
        props.children,
      ),
    useDemoSession: () => ({ remainingSeconds: 0, expired: false }),
  };
});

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
      canResume?: boolean;
      tourResume?: {
        cookieFree: boolean;
        resumeStep: string | null;
      };
    }) =>
      element("div", {
        "data-demo-bar": props.assignment.organizationSlug,
        "data-demo-user": props.currentUserId,
        "data-demo-can-resume": String(props.canResume ?? false),
        "data-demo-tour-free": String(props.tourResume?.cookieFree ?? false),
        "data-demo-resume-step": props.tourResume
          ? String(props.tourResume.resumeStep)
          : "omitted",
      }),
  };
});

import OrganizationLayout from "@/app/o/[orgSlug]/layout";
import DemoOrganizationLayout from "@/app/demo/o/[orgSlug]/layout";
import OrgNotFound from "@/app/demo/o/[orgSlug]/not-found";
import { isOrgChromeHidden } from "@/features/demo/components/org-p21-chrome";
import {
  buildTourSnapshot,
  type GuideThreadMessage,
  type TourRoute,
  type TourSnapshot,
} from "@/features/demo/components/guide-state";
import type { DemoPersonaKey } from "@/features/demo/domain";
import type { DemoTourContext } from "@/features/demo/server/tour-snapshot";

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

const MAYA_SEED: GuideThreadMessage = {
  id: "m1",
  createdAt: "2026-12-23T10:15:00.000Z",
  visibility: "public",
  author: { displayName: "Maya Chen", isDeleted: false },
};
const JORDAN_SEED: GuideThreadMessage = {
  id: "m2",
  createdAt: "2026-12-24T14:40:00.000Z",
  visibility: "public",
  author: { displayName: "Jordan Blake", isDeleted: false },
};

function layoutSnapshot(input: {
  persona: DemoPersonaKey;
  access?: "ok" | "membership_lost" | "role_lost";
  route?: TourRoute;
  tourFree?: boolean;
  messages?: readonly GuideThreadMessage[] | null;
}): TourSnapshot {
  return buildTourSnapshot({
    persona: input.persona,
    assignmentStatus: "active",
    tourFree: input.tourFree ?? false,
    access: input.access ?? "ok",
    route: input.route ?? { kind: "dashboard" },
    missionTicket: null,
    messages: input.messages ?? null,
    events: null,
  });
}

function inactiveTour(
  demo: DemoTourContext["demo"] = { status: "none" },
): DemoTourContext {
  return {
    demo,
    assignment: null,
    persona: null,
    snapshot: null,
    tourCookieFree: false,
    canResume: false,
    resumeStep: null,
    remainingSeconds: 0,
  };
}

function activeTour(
  input: {
    persona?: DemoPersonaKey;
    snapshot?: TourSnapshot;
    canResume?: boolean;
    tourCookieFree?: boolean;
    resumeStep?: DemoTourContext["resumeStep"];
    remainingSeconds?: number;
    assignment?: typeof ASSIGNMENT;
  } = {},
): DemoTourContext {
  const assignment = input.assignment ?? ASSIGNMENT;
  const persona = input.persona ?? "customer";
  return {
    demo: { status: "active", assignment },
    assignment,
    persona,
    snapshot: input.snapshot ?? layoutSnapshot({ persona }),
    tourCookieFree: input.tourCookieFree ?? input.canResume ?? false,
    canResume: input.canResume ?? false,
    resumeStep: input.resumeStep ?? null,
    remainingSeconds: input.remainingSeconds ?? 321,
  };
}

function resolvedOrganization(role = "customer", resolved = true) {
  return resolved
    ? {
        organization: {
          id: "org-1",
          name: "Harbour Supply",
          slug: "harbour-supply",
        },
        membership: { role, status: "active" },
        requestedSlug: "harbour-supply",
      }
    : null;
}

function layout(
  orgSlug = "harbour-supply",
  role = "customer",
  resolved = true,
) {
  mocks.resolveOrganizationForClaims.mockResolvedValue(
    resolvedOrganization(role, resolved),
  );
  return DemoOrganizationLayout({
    children: createElement("div", { "data-child": "" }, "child"),
    params: Promise.resolve({ orgSlug }),
  });
}

function realLayout(
  orgSlug = "harbour-supply",
  role = "customer",
  resolved = true,
) {
  mocks.resolveOrganizationForClaims.mockResolvedValue(
    resolvedOrganization(role, resolved),
  );
  return OrganizationLayout({
    children: createElement("div", { "data-child": "" }, "child"),
    params: Promise.resolve({ orgSlug }),
  });
}

function activeDemoContext(assignment = ASSIGNMENT) {
  return {
    status: "active",
    assignment,
    claims: { sub: "maya-id", claims: { sub: "maya-id" } },
    persona: "customer",
    identity: {
      status: "active_demo",
      assignmentId: assignment.assignmentId,
      organizationId: assignment.organizationId,
      organizationSlug: assignment.organizationSlug,
      persona: "customer",
      assignmentState: "active",
    },
  };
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
  mocks.getUnreadCountForClaims.mockResolvedValue(2);
  mocks.getDemoRequestContext.mockReset();
  mocks.getDemoRequestContext.mockResolvedValue({ status: "none" });
  mocks.getDemoTourContext.mockReset();
  mocks.getDemoTourContext.mockResolvedValue(inactiveTour());
  mocks.headersGet.mockReturnValue("/o/harbour-supply");
  mocks.resolveOrganizationForClaims.mockResolvedValue(null);
});

describe("organization layout demo wiring", () => {
  it("keeps the default bell tone and no DemoBar on the real layout", async () => {
    const customer = renderToStaticMarkup(
      await realLayout("harbour-supply", "customer"),
    );

    expect(customer).toContain('data-bell-tone="unset"');
    expect(customer).not.toContain("data-demo-bar");
    expect(customer).not.toContain("data-demo-session");
    expect(customer).toContain('data-child=""');
    expect(mocks.notFound).not.toHaveBeenCalled();

    const staff = renderToStaticMarkup(
      await realLayout("harbour-supply", "agent"),
    );
    expect(staff).toContain('data-bell-tone="unset"');
    expect(staff).not.toContain("data-demo-bar");
    expect(staff).not.toContain("data-demo-session");
  });

  it("mounts the DemoBar above the header and passes the neutral bell tone to both shells", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(activeTour());

    const customer = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );
    expect(customer).toContain('data-bell-tone="neutral"');
    expect(customer).toContain('data-demo-bar="harbour-supply"');
    expect(customer).toContain('data-demo-user="maya-id"');
    expect(customer).toContain('data-demo-session="321"');
    expect(customer.indexOf("data-demo-bar")).toBeLessThan(
      customer.indexOf("<header"),
    );
    expect(mocks.getDemoRequestContext).toHaveBeenCalledTimes(1);
    expect(mocks.getDemoTourContext).toHaveBeenCalledWith("harbour-supply");

    mocks.getDemoRequestContext.mockClear();
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({ persona: "owner", remainingSeconds: 120 }),
    );
    const staff = renderToStaticMarkup(await layout("harbour-supply", "owner"));
    expect(staff).toContain('data-bell-tone="neutral"');
    expect(staff).toContain('data-demo-bar="harbour-supply"');
    expect(staff).toContain('data-demo-session="120"');
    expect(staff.indexOf("data-demo-bar")).toBeLessThan(
      staff.indexOf("<header"),
    );
    expect(mocks.getDemoRequestContext).toHaveBeenCalledTimes(1);
  });

  it("passes canResume and remaining time to DemoBarHost and DemoSessionProvider", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({
        canResume: true,
        resumeStep: "step1",
        remainingSeconds: 45,
        snapshot: layoutSnapshot({
          persona: "customer",
          tourFree: true,
          route: { kind: "ticket", ticketNumber: 1046 },
          messages: [MAYA_SEED, JORDAN_SEED],
        }),
      }),
    );

    const html = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );
    expect(html).toContain('data-demo-can-resume="true"');
    expect(html).toContain('data-demo-tour-free="true"');
    expect(html).toContain('data-demo-resume-step="step1"');
    expect(html).toContain('data-demo-session="45"');
  });

  it("passes canonical tourResume on a FREE non-guide route instead of relying on canResume", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({
        canResume: false,
        tourCookieFree: true,
        resumeStep: "step1",
        snapshot: layoutSnapshot({
          persona: "customer",
          tourFree: true,
          route: { kind: "other" },
        }),
      }),
    );

    const html = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );
    expect(html).toContain('data-demo-can-resume="false"');
    expect(html).toContain('data-demo-tour-free="true"');
    expect(html).toContain('data-demo-resume-step="step1"');
  });

  it("passes a null resumeStep when the mission ticket is closed or missing", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({
        tourCookieFree: true,
        resumeStep: null,
        snapshot: layoutSnapshot({
          persona: "agent",
          tourFree: true,
          route: { kind: "ticket", ticketNumber: 1046 },
        }),
      }),
    );

    const html = renderToStaticMarkup(await layout("harbour-supply", "agent"));
    expect(html).toContain('data-demo-tour-free="true"');
    expect(html).toContain('data-demo-resume-step="null"');
  });

  it("passes a non-FREE tourResume when the tour cookie is not set", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({
        canResume: false,
        tourCookieFree: false,
        resumeStep: null,
      }),
    );

    const html = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );
    expect(html).toContain('data-demo-tour-free="false"');
    expect(html).toContain('data-demo-resume-step="null"');
  });

  it("rejects a demo route whose slug does not match the active assignment organisation", async () => {
    const otherAssignment = {
      ...ASSIGNMENT,
      organizationSlug: "harbour-supply-other",
    };
    mocks.getDemoRequestContext.mockResolvedValue(
      activeDemoContext(otherAssignment),
    );

    await expect(layout("harbour-supply", "customer")).rejects.toThrow(
      "notFound",
    );
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });

  it("redirects an expired assignment to the lobby expired state", async () => {
    mocks.getDemoRequestContext.mockResolvedValue({ status: "expired" });

    await expect(layout("harbour-supply", "customer")).rejects.toThrow(
      "redirect:/demo?demo=expired",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/demo?demo=expired");
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.getDemoTourContext).not.toHaveBeenCalled();
  });

  it("keeps a minimal DemoBar shell with membership recovery when the active persona membership no longer resolves", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({
        persona: "agent",
        snapshot: layoutSnapshot({
          persona: "agent",
          access: "membership_lost",
        }),
      }),
    );

    const html = renderToStaticMarkup(
      await layout("harbour-supply", "agent", false),
    );
    expect(html).toContain('data-demo-bar="harbour-supply"');
    expect(html).toContain('data-demo-session="321"');
    expect(html).toContain("You no longer have access to this workspace.");
    expect(html).toContain("Reset demo");
    expect(html).toContain('data-child=""');
    expect(html).toContain('data-shell="demo-recovery"');
    expect(html).not.toContain("data-bell-tone");
    expect(html).not.toContain('data-shell="staff"');
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("shows the role-lost Reset notice outside the guide in the normal shell even when tour is FREE", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({
        persona: "agent",
        snapshot: layoutSnapshot({
          persona: "agent",
          access: "role_lost",
          tourFree: true,
        }),
      }),
    );

    const html = renderToStaticMarkup(
      await layout("harbour-supply", "customer"),
    );
    expect(html).toContain('data-shell="customer"');
    expect(html).toContain("Your role no longer fits this tour.");
    expect(html).toContain("Reset demo");
    expect(html.indexOf("Your role no longer fits this tour.")).toBeLessThan(
      html.indexOf('data-child=""'),
    );
    expect(html).not.toContain("Step 1 of 4");
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("still calls notFound for a missing real membership and redirects a demo route without an assignment", async () => {
    await expect(realLayout("harbour-supply", "agent", false)).rejects.toThrow(
      "notFound",
    );
    expect(mocks.notFound).toHaveBeenCalledTimes(1);

    mocks.getDemoRequestContext.mockResolvedValue({ status: "none" });
    await expect(layout("harbour-supply", "agent")).rejects.toThrow(
      "redirect:/demo",
    );
  });

  it("renders DemoBar together with the segment P-21 surface for the removed-member recovery shell", async () => {
    mocks.getDemoRequestContext.mockResolvedValue(activeDemoContext());
    mocks.getDemoTourContext.mockResolvedValue(
      activeTour({
        persona: "agent",
        snapshot: layoutSnapshot({
          persona: "agent",
          access: "membership_lost",
        }),
      }),
    );
    const notFoundView = await OrgNotFound();
    mocks.resolveOrganizationForClaims.mockResolvedValue(null);

    const html = renderToStaticMarkup(
      await DemoOrganizationLayout({
        children: notFoundView,
        params: Promise.resolve({ orgSlug: "harbour-supply" }),
      }),
    );

    expect(html).toContain('data-demo-bar="harbour-supply"');
    expect(html).toContain('data-demo-session="321"');
    expect(html).toContain('data-shell="demo-recovery"');
    expect(html).toContain("You no longer have access to this workspace.");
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
