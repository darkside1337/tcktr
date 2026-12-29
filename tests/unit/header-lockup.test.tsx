import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/o/harbour-supply/tickets",
}));

import { AppHeader } from "@/components/shared/app-header";
import { CustomerHeader } from "@/components/shared/customer-header";

const PERSONA = {
  organizationName: "Harbour Supply",
  organizationSlug: "harbour-supply",
  roleLabel: "Agent",
  userEmail: "agent@harbour-supply.invalid",
  userName: "Maya Chen",
};

describe("header lockup", () => {
  it("keeps the staff header lockup at 84px with dark and light treatments", () => {
    const html = renderToStaticMarkup(
      createElement(AppHeader, {
        ...PERSONA,
        navigation: "Navigation",
      }),
    );

    expect(html).toContain('width="84"');
    expect(html).not.toContain('width="70"');
    expect(html).toContain('fill="#FFFFFF"');
    expect(html).toContain('fill="#0B1B35"');
    expect(html).toContain("dark:block");
    expect(html).toContain("dark:hidden");
  });

  it("keeps the customer header lockup at 70px with dark and light treatments", () => {
    const html = renderToStaticMarkup(createElement(CustomerHeader, PERSONA));

    expect(html).toContain('width="70"');
    expect(html).not.toContain('width="84"');
    expect(html).toContain('fill="#FFFFFF"');
    expect(html).toContain('fill="#0B1B35"');
    expect(html).toContain("dark:block");
    expect(html).toContain("dark:hidden");
  });
});
