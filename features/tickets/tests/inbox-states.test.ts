import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The toolbar navigates through the App Router; this test renders the static
// form, so the hook only needs to exist.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));

// The sheet is the design system's dialog; this test is about the toolbar's
// form and controls, so it renders a plain passthrough instead.
vi.mock("@/components/ui/sheet", async () => {
  const { createElement: element } = await import("react");
  const passthrough =
    (tag: string) =>
    ({ children }: { children?: ReactNode }) =>
      element(tag, null, children);

  return {
    Sheet: passthrough("div"),
    SheetTrigger: passthrough("div"),
    SheetContent: passthrough("div"),
    SheetHeader: passthrough("div"),
    SheetTitle: passthrough("h2"),
  };
});

import { QueuePagination } from "@/features/tickets/components/queue-pagination";
import { QueueToolbar } from "@/features/tickets/components/queue-toolbar";
import { RequestToolbar } from "@/features/tickets/components/request-toolbar";
import type { QueueFilters, RequestFilters } from "@/features/tickets/schemas";

const ADA = "11111111-1111-4111-8111-111111111111";
const OMAR = "22222222-2222-4222-8222-222222222222";
const FORMER = "33333333-3333-4333-8333-333333333333";

const ASSIGNEES = [
  { userId: ADA, displayName: "Ada Agent" },
  { userId: OMAR, displayName: "Omar Owner" },
];

const STAFF_FILTERS: QueueFilters = {
  q: "",
  status: "open",
  priority: "high",
  assignee: "unassigned",
  page: 2,
};

function staffToolbarHtml(filters: QueueFilters = STAFF_FILTERS): string {
  return renderToStaticMarkup(
    createElement(QueueToolbar, {
      organizationSlug: "acme",
      filters,
      assignees: ASSIGNEES,
    }),
  );
}

function select(html: string, name: string): string {
  return (
    new RegExp(`<select[^>]*name="${name}"[^>]*>[\\s\\S]*?</select>`).exec(
      html,
    )?.[0] ?? ""
  );
}

function anchorFor(html: string, label: string): string {
  return (
    [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)]
      .map((match) => match[0])
      .find((anchor) => anchor.includes(`>${label}</span>`))
      // React escapes the ampersand in static markup.
      ?.replaceAll("&amp;", "&") ?? ""
  );
}

describe("P-08 queue toolbar", () => {
  it("is one GET form to the queue with the canonical controls", () => {
    const html = staffToolbarHtml();

    expect(html).toContain('method="get"');
    expect(html).toContain('action="/o/acme/tickets"');
    expect(html).toContain('name="q"');
    expect(select(html, "status")).not.toBe("");
    expect(select(html, "priority")).not.toBe("");
    expect(select(html, "assignee")).not.toBe("");
    expect(html).not.toContain('name="page"');
  });

  it("selects the current status and offers every status", () => {
    const status = select(staffToolbarHtml(), "status");

    expect(status).toContain('aria-label="Filter by status"');
    expect(status).toMatch(/<option[^>]*value="open"[^>]*selected/);
    expect(status).toContain('value=""');
    for (const label of [
      "Open",
      "In progress",
      "Waiting for customer",
      "Resolved",
      "Closed",
    ]) {
      expect(status).toContain(`>${label}</option>`);
    }
  });

  it("keeps the current priority selected", () => {
    const priority = select(staffToolbarHtml(), "priority");

    expect(priority).toContain('aria-label="Filter by priority"');
    expect(priority).toMatch(/<option[^>]*value="high"[^>]*selected/);
  });

  it("offers Anyone, Unassigned and every passed staff member", () => {
    const assignee = select(staffToolbarHtml(), "assignee");

    expect(assignee).toContain('aria-label="Filter by assignee"');
    expect(assignee).toMatch(/<option[^>]*value="unassigned"[^>]*selected/);
    expect(assignee).toContain(">Anyone</option>");
    expect(assignee).toContain(">Unassigned</option>");
    expect(assignee).toContain(">Ada Agent</option>");
    expect(assignee).toContain(">Omar Owner</option>");
    expect(assignee).toContain(`value="${ADA}"`);
  });

  it("keeps a URL assignee that is no longer assignable selected", () => {
    const html = staffToolbarHtml({
      q: "invoice",
      status: "open",
      priority: "high",
      assignee: FORMER,
      page: 2,
    });

    const assignee = select(html, "assignee");
    expect(assignee).toMatch(
      new RegExp(`<option[^>]*value="${FORMER}"[^>]*selected`),
    );
    expect(assignee).toContain(">Former assignee</option>");

    // The phone sheet shows the same option, marks it current and keeps it
    // when another filter changes.
    const former = anchorFor(html, "Former assignee");
    expect(former).toContain(
      `href="/o/acme/tickets?q=invoice&status=open&priority=high&assignee=${FORMER}"`,
    );
    expect(former).toContain('aria-current="true"');
    expect(anchorFor(html, "Closed")).toContain(
      `href="/o/acme/tickets?q=invoice&status=closed&priority=high&assignee=${FORMER}"`,
    );
  });

  it("renders search as a live q input", () => {
    const html = staffToolbarHtml();
    const input = /<input[^>]*type="search"[^>]*>/.exec(html)?.[0] ?? "";

    expect(input).toContain('name="q"');
    expect(input).not.toContain("readonly");
    expect(input).not.toContain("aria-disabled");
  });

  it("marks active sheet options and keeps the other filters in their href", () => {
    const html = staffToolbarHtml();

    // Page 2 is dropped: applying a filter always lands on page 1.
    const currentHref =
      'href="/o/acme/tickets?status=open&priority=high&assignee=unassigned"';
    for (const active of ["Open", "High", "Unassigned"]) {
      const anchor = anchorFor(html, active);
      expect(anchor).toContain(currentHref);
      expect(anchor).toContain('aria-current="true"');
    }

    const allStatuses = anchorFor(html, "All statuses");
    expect(allStatuses).toContain(
      'href="/o/acme/tickets?priority=high&assignee=unassigned"',
    );
    expect(allStatuses).not.toContain("aria-current");
  });

  it("marks the All option current when no filter is set", () => {
    const html = staffToolbarHtml({
      q: "",
      page: 1,
    });

    expect(anchorFor(html, "All statuses")).toContain('aria-current="true"');
    expect(anchorFor(html, "All priorities")).toContain('aria-current="true"');
    expect(anchorFor(html, "Anyone")).toContain('aria-current="true"');
  });
});

describe("P-09 request toolbar", () => {
  const FILTERS: RequestFilters = {
    q: "invoice",
    status: "resolved",
    page: 1,
  };

  it("is one GET form with search and only the status filter", () => {
    const html = renderToStaticMarkup(
      createElement(RequestToolbar, {
        organizationSlug: "acme",
        filters: FILTERS,
      }),
    );

    expect(html).toContain('method="get"');
    expect(html).toContain('action="/o/acme/tickets"');
    expect(html).toContain('name="q"');
    expect(html).not.toContain("readonly");
    expect(html).not.toContain('name="priority"');
    expect(html).not.toContain('name="assignee"');

    const status = select(html, "status");
    expect(status).toContain('aria-label="Filter by status"');
    expect(status).toMatch(/<option[^>]*value="resolved"[^>]*selected/);
    // Customer vocabulary, not the staff queue's map.
    expect(status).toContain(">Waiting for you</option>");

    // The frame keeps both controls as one row at desktop with no sort caption,
    // and stacks the same two controls at the phone width.
    expect(html).toContain("md:w-80");
    expect(html).toContain("w-[120px]");
    expect(html).not.toContain("Sorted by last activity");
    expect(html).not.toContain(">Filters<");
  });
});

function pagerHtml(page: number, pageCount: number): string {
  return renderToStaticMarkup(
    createElement(QueuePagination, {
      total: 25,
      page,
      pageCount,
      pageSize: 10,
      hrefForPage: (target: number) => `/o/acme/tickets?page=${target}`,
    }),
  );
}

describe("queue pagination", () => {
  it("links in-range pages, marks the current one and leaves bounds as spans", () => {
    const html = pagerHtml(2, 3);

    expect(html).toContain("Showing 11–20 of 25");
    expect(html).toContain('href="/o/acme/tickets?page=1"');
    expect(html).toContain('href="/o/acme/tickets?page=3"');
    expect(html).not.toMatch(/<a[^>]*aria-disabled/);

    const current = /<a[^>]*aria-current="page"[^>]*>/.exec(html)?.[0] ?? "";
    expect(current).toContain('href="/o/acme/tickets?page=2"');

    // On page 2 of 3 both bounds lead somewhere, so nothing is disabled.
    expect([...html.matchAll(/<span[^>]*aria-disabled="true"/g)]).toHaveLength(
      0,
    );
  });

  it("disables Previous on the first page and Next on the last", () => {
    const first = pagerHtml(1, 3);
    expect(first).toMatch(
      /<span[^>]*aria-disabled="true"[^>]*>[\s\S]*?Previous page/,
    );
    expect(first).toContain('href="/o/acme/tickets?page=2"');

    const last = pagerHtml(3, 3);
    expect(last).toMatch(
      /<span[^>]*aria-disabled="true"[^>]*>[\s\S]*?Next page/,
    );
    expect(last).toContain('href="/o/acme/tickets?page=2"');
  });

  it("keeps only the arrows and a hidden current-page marker when compact", () => {
    const html = renderToStaticMarkup(
      createElement(QueuePagination, {
        total: 25,
        page: 2,
        pageCount: 3,
        pageSize: 10,
        noun: "requests",
        compact: true,
        hrefForPage: (target: number) => `/o/acme/tickets?page=${target}`,
      }),
    );

    expect(html).toContain("Showing 11–20 of 25 requests");
    expect(html).not.toContain(">2</a>");
    // Only the two arrows remain as links.
    expect([...html.matchAll(/<a /g)]).toHaveLength(2);

    const marker = /<span[^>]*aria-current="page"[^>]*>([\s\S]*?)<\/span>/.exec(
      html,
    );
    expect(marker?.[0]).toContain("Page 2 of 3");
    expect(html).not.toMatch(/<a[^>]*aria-current/);
  });
});
