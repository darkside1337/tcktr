import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headersGet: vi.fn(),
  getVerifiedClaims: vi.fn(),
  resolveOrganizationForClaims: vi.fn(),
  getDemoRequestContext: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: mocks.headersGet }),
}));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
}));

vi.mock("@/lib/tenant/resolve-organization", () => ({
  resolveOrganizationForClaims: mocks.resolveOrganizationForClaims,
}));

vi.mock("@/features/demo/server/guard", () => ({
  getDemoRequestContext: mocks.getDemoRequestContext,
}));

vi.mock("next/link", async () => {
  const { createElement: element } = await import("react");
  return {
    default: (props: {
      href: string;
      className?: string;
      children?: ReactNode;
    }) =>
      element(
        "a",
        { href: props.href, className: props.className },
        props.children,
      ),
  };
});

vi.mock("@/components/ui/button", async () => {
  const { createElement: element } = await import("react");
  return {
    buttonVariants: () => "button-variants",
    Button: (props: {
      variant?: string;
      className?: string;
      disabled?: boolean;
      children?: ReactNode;
    }) =>
      element(
        "button",
        {
          "data-variant": props.variant ?? "default",
          disabled: props.disabled,
          className: props.className,
        },
        props.children,
      ),
  };
});

vi.mock("@/lib/auth/use-sign-out", () => ({
  useSignOut: () => ({ pending: false, signOut: vi.fn() }),
}));

vi.mock("@/features/demo/components/org-p21-chrome", async () => {
  const { createElement: element } = await import("react");
  return {
    HideOrgChromeOnMount: () => element("span", { "data-hide-org-chrome": "" }),
  };
});

import NotFound, {
  generateMetadata as generateRootMetadata,
} from "@/app/not-found";
import OrgNotFound, {
  generateMetadata as generateOrgMetadata,
} from "@/app/o/[orgSlug]/not-found";
import DemoOrgNotFound, {
  generateMetadata as generateDemoOrgMetadata,
} from "@/app/demo/o/[orgSlug]/not-found";

const CLAIMS = { sub: "user-1" };

function resolvedOrganization(role: "customer" | "agent" | "admin" | "owner") {
  return {
    organization: { id: "org-1", name: "Northwind", slug: "northwind" },
    membership: { role, status: "active" },
    requestedSlug: "northwind",
  };
}

function renderRoot() {
  return NotFound().then((view) => renderToStaticMarkup(view));
}

function renderOrg() {
  return OrgNotFound().then((view) => renderToStaticMarkup(view));
}

function renderDemoOrg() {
  return DemoOrgNotFound().then((view) => renderToStaticMarkup(view));
}

function expectOrgP21Shell(html: string) {
  expect(html).toContain("data-org-p21");
  expect(html).toContain("data-hide-org-chrome");
  expect(html).not.toContain("<main");
  expect(html).toContain('href="#auth-card"');
  expect(html).toContain("Skip to content");
  expect(html).toContain('id="auth-card"');
  expect(html).toContain("This page does not exist");
  expect(html).toContain(
    "The link may be out of date or mistyped. Nothing has changed in your account.",
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.headersGet.mockReturnValue("/");
  mocks.getVerifiedClaims.mockResolvedValue(null);
  mocks.resolveOrganizationForClaims.mockResolvedValue(null);
  mocks.getDemoRequestContext.mockResolvedValue({ status: "none" });
});

describe("root P-21 boundary", () => {
  it("renders the page-not-found fallback with sign-in for an unknown path", async () => {
    mocks.headersGet.mockReturnValue("/__nope__");

    await expect(generateRootMetadata()).resolves.toEqual({
      title: "Page not found · Tcktr",
    });
    const html = await renderRoot();

    expect(html).toContain("<main");
    expect(html).toContain("This page does not exist");
    expect(html).toContain(
      "The link may be out of date or mistyped. Nothing has changed in your account.",
    );
    expect(html).toContain(
      '<a href="/organisations" class="button-variants">Go to organisations</a>',
    );
    expect(html).toContain(
      '<a href="/login" class="button-variants">Sign in</a>',
    );
    expect(html).not.toContain("Sign in with another account");
    expect(html).not.toContain("data-org-p21");
    expect(html).not.toContain("data-hide-org-chrome");
  });

  it("titles an /o/ path as no access and keeps the generic exit", async () => {
    mocks.headersGet.mockReturnValue("/o/unknown/tickets");

    await expect(generateRootMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });
    const html = await renderRoot();

    expect(html).toContain(
      '<a href="/organisations" class="button-variants">Go to organisations</a>',
    );
    expect(html).not.toContain("Ticket not available");
  });

  it("resolves a customer's ticket path to their requests and sign-out", async () => {
    mocks.headersGet.mockReturnValue("/o/northwind/tickets/7");
    mocks.getVerifiedClaims.mockResolvedValue(CLAIMS);
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("customer"),
    );

    await expect(generateRootMetadata()).resolves.toEqual({
      title: "Ticket not available · Tcktr",
    });
    const html = await renderRoot();

    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      CLAIMS,
      "northwind",
    );
    expect(html).toContain(
      '<a href="/o/northwind/tickets" class="button-variants">Go to your requests</a>',
    );
    expect(html).toContain(
      '<button data-variant="outline" class="pointer-coarse:h-11">Sign in with another account</button>',
    );
    expect(html).not.toContain('href="/login"');
  });

  it("resolves a staff ticket path to the queue", async () => {
    mocks.headersGet.mockReturnValue("/o/northwind/tickets/7");
    mocks.getVerifiedClaims.mockResolvedValue(CLAIMS);
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("agent"),
    );

    await expect(generateRootMetadata()).resolves.toEqual({
      title: "Ticket not available · Tcktr",
    });
    const html = await renderRoot();

    expect(html).toContain(
      '<a href="/o/northwind/tickets" class="button-variants">Go to the queue</a>',
    );
  });

  it("decodes an encoded ticket slug and accepts a trailing slash", async () => {
    mocks.headersGet.mockReturnValue("/o/north%20wind/tickets/7/");
    mocks.getVerifiedClaims.mockResolvedValue(CLAIMS);
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("owner"),
    );

    await generateRootMetadata();

    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      CLAIMS,
      "north wind",
    );
  });

  it("keeps the no-access title when a ticket URL does not resolve to a membership", async () => {
    mocks.headersGet.mockReturnValue("/o/unknown/tickets/7");
    mocks.getVerifiedClaims.mockResolvedValue(CLAIMS);

    await expect(generateRootMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });
    const html = await renderRoot();

    expect(mocks.resolveOrganizationForClaims).toHaveBeenCalledWith(
      CLAIMS,
      "unknown",
    );
    expect(html).toContain("Go to organisations");
    expect(html).not.toContain("Ticket not available");
  });

  it("does not resolve a ticket slug when signed out", async () => {
    mocks.headersGet.mockReturnValue("/o/northwind/tickets/7");

    await expect(generateRootMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });

    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
  });

  it("ignores malformed percent-encoding and deeper ticket paths", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(CLAIMS);

    mocks.headersGet.mockReturnValue("/o/%E0%A4%A/tickets/7");
    await expect(generateRootMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });

    mocks.headersGet.mockReturnValue("/o/northwind/tickets/7/extra");
    await expect(generateRootMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });

    expect(mocks.resolveOrganizationForClaims).not.toHaveBeenCalled();
  });
});

describe("organisation P-21 boundary", () => {
  it("renders the non-main shell with hide-chrome marker and sign-in for a no-access path", async () => {
    mocks.headersGet.mockReturnValue("/o/northwind/tickets/7");

    await expect(generateOrgMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });
    await expect(generateDemoOrgMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });

    const html = await renderOrg();
    const demoHtml = await renderDemoOrg();

    expect(demoHtml).toBe(html);
    expectOrgP21Shell(html);
    expect(html).toContain(
      '<a href="/organisations" class="button-variants">Go to organisations</a>',
    );
    expect(html).toContain(
      '<a href="/login" class="button-variants">Sign in</a>',
    );
    expect(html).not.toContain("Ticket not available");
  });

  it("resolves an org ticket path to the role exit and sign-out button", async () => {
    mocks.headersGet.mockReturnValue("/o/northwind/tickets/7");
    mocks.getVerifiedClaims.mockResolvedValue(CLAIMS);
    mocks.resolveOrganizationForClaims.mockResolvedValue(
      resolvedOrganization("agent"),
    );

    await expect(generateOrgMetadata()).resolves.toEqual({
      title: "Ticket not available · Tcktr",
    });
    await expect(generateDemoOrgMetadata()).resolves.toEqual({
      title: "Ticket not available · Tcktr",
    });

    const html = await renderOrg();
    const demoHtml = await renderDemoOrg();

    expect(demoHtml).toBe(html);
    expectOrgP21Shell(html);
    expect(html).toContain(
      '<a href="/o/northwind/tickets" class="button-variants">Go to the queue</a>',
    );
    expect(html).toContain(
      '<button data-variant="outline" class="pointer-coarse:h-11">Sign in with another account</button>',
    );
    expect(html).not.toContain('href="/login"');
  });

  it("falls back to the page-not-found title outside /o/", async () => {
    mocks.headersGet.mockReturnValue("/elsewhere");

    await expect(generateOrgMetadata()).resolves.toEqual({
      title: "Page not found · Tcktr",
    });
    await expect(generateDemoOrgMetadata()).resolves.toEqual({
      title: "Page not found · Tcktr",
    });
    expect(await renderDemoOrg()).toBe(await renderOrg());
  });

  it("keeps the demo no-access path on the demo exit and demo sign-in", async () => {
    mocks.headersGet.mockReturnValue("/demo/o/northwind/tickets/7");
    mocks.getDemoRequestContext.mockResolvedValue({ status: "none" });

    await expect(generateOrgMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });
    await expect(generateDemoOrgMetadata()).resolves.toEqual({
      title: "No access · Tcktr",
    });

    const html = await renderOrg();
    const demoHtml = await renderDemoOrg();

    expect(demoHtml).toBe(html);
    expectOrgP21Shell(html);
    expect(html).toContain(
      '<a href="/demo" class="button-variants">Go to organisations</a>',
    );
    expect(html).toContain(
      '<a href="/demo" class="button-variants">Sign in</a>',
    );
    expect(html).not.toContain('href="/login"');
    expect(html).not.toContain('href="/organisations"');
    expect(mocks.getVerifiedClaims).not.toHaveBeenCalled();
  });
});
