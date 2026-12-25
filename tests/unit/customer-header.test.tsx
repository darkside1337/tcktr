import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/o/harbour-supply/tickets",
}));

import { CustomerHeader } from "@/components/shared/customer-header";
import { HeaderActions } from "@/components/shared/header-actions";

const PERSONA = {
  organizationName: "Harbour Supply",
  organizationSlug: "harbour-supply",
  roleLabel: "Customer",
  userEmail: "maya.chen@harbour-supply.invalid",
  userName: "Maya Chen",
};

function renderHeader(overrides: Partial<typeof PERSONA> = {}): string {
  return renderToStaticMarkup(
    createElement(CustomerHeader, { ...PERSONA, ...overrides }),
  );
}

describe("CustomerHeader account menu label", () => {
  it.each([
    ["Maya Chen", "MC"],
    ["Jordan Blake", "JB"],
    ["Priya Nair", "PN"],
  ])(
    "binds the account menu name to %s and keeps its visible initials %s",
    (userName, initials) => {
      const html = renderHeader({ userName });

      expect(html).toContain(
        `aria-label="Account menu for ${userName} ${initials}"`,
      );
      expect(html).toContain(`>${initials}</span>`);
      expect(html).not.toContain(`aria-label="Account menu for ${userName}"`);
      expect(html).not.toContain(`aria-label="Account menu for ${initials}"`);
      expect(html).toContain('href="/o/harbour-supply/tickets"');
      expect(html).toContain('aria-current="page"');
    },
  );

  it("uses a plain separator so axe word tokens include both parts", () => {
    const html = renderHeader();

    expect(html).not.toContain("Account menu for Maya Chen (MC)");
    expect(html).toContain('aria-label="Account menu for Maya Chen MC"');
  });

  it("falls back to the email-derived initials when no persona name is set", () => {
    const html = renderHeader({ userName: undefined });

    expect(html).toContain('aria-label="Account menu for MC"');
  });
});

describe("HeaderActions account menu label defaults", () => {
  it("keeps the initials target for other compact callers", () => {
    const html = renderToStaticMarkup(
      createElement(HeaderActions, {
        userEmail: PERSONA.userEmail,
        userName: PERSONA.userName,
      }),
    );

    expect(html).toContain('aria-label="Account menu for MC"');
    expect(html).not.toContain("Account menu for Maya Chen");
  });

  it("derives initials from the address when there is no name", () => {
    const html = renderToStaticMarkup(
      createElement(HeaderActions, {
        userEmail: "jordan.blake@harbour-supply.invalid",
      }),
    );

    expect(html).toContain('aria-label="Account menu for JB"');
  });

  it("keeps the drawer label and visible identity aligned", () => {
    const html = renderToStaticMarkup(
      createElement(HeaderActions, {
        variant: "drawer",
        userEmail: PERSONA.userEmail,
        userName: PERSONA.userName,
      }),
    );

    expect(html).toContain(
      'aria-label="Account menu for MC, Maya Chen, maya.chen@harbour-supply.invalid"',
    );
    expect(html).toContain(">MC<");
    expect(html).toContain("Maya Chen");
    expect(html).toContain(PERSONA.userEmail);
  });
});
