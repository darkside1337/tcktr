import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  pathname: "/o/harbour-supply/tickets",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
}));

import { SidebarNav } from "@/components/shared/sidebar-nav";

function renderNav(canManageOrganization = false): string {
  return renderToStaticMarkup(
    createElement(SidebarNav, {
      organizationSlug: "harbour-supply",
      idPrefix: "rail",
      canManageOrganization,
    }),
  );
}

function anchorFor(html: string, label: string): string {
  return (
    [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)]
      .map((match) => match[0])
      .find((anchor) => anchor.includes(`>${label}</span>`)) ?? ""
  );
}

describe("SidebarNav current destination", () => {
  it("marks only the active queue link with aria-current page", () => {
    state.pathname = "/o/harbour-supply/tickets";
    const html = renderNav();

    expect(anchorFor(html, "Queue")).toContain('aria-current="page"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(anchorFor(html, "Dashboard")).not.toContain("aria-current");
    expect(anchorFor(html, "Members")).toContain(
      'href="/o/harbour-supply/members"',
    );
    expect(anchorFor(html, "Members")).not.toContain("aria-current");
    expect(html).not.toContain("Current page");
    expect(html).not.toContain('sr-only">Queue');
  });

  it("matches only the exact dashboard root and keeps queue subpaths current", () => {
    state.pathname = "/o/harbour-supply";
    const dashboard = renderNav();
    expect(dashboard.match(/aria-current="page"/g)).toHaveLength(1);
    expect(anchorFor(dashboard, "Dashboard")).toContain('aria-current="page"');
    expect(anchorFor(dashboard, "Queue")).not.toContain("aria-current");

    state.pathname = "/o/harbour-supply/tickets/1046";
    const detail = renderNav();
    expect(anchorFor(detail, "Queue")).toContain('aria-current="page"');
    expect(anchorFor(detail, "Dashboard")).not.toContain("aria-current");
  });

  it("keeps denied destinations disabled with a described reason", () => {
    state.pathname = "/o/harbour-supply/tickets";
    const html = renderNav(false);

    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-describedby="rail-invitations-reason"');
    expect(html).toContain('id="rail-invitations-reason"');
    expect(html).toContain('aria-describedby="rail-audit-reason"');
    expect(html).toContain('id="rail-audit-reason"');
    expect(html).not.toContain('href="/o/harbour-supply/audit"');
  });
});
