import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { QueueTicket } from "@/features/tickets/queries";
import type { DashboardCounts as DashboardCountsData } from "@/features/dashboard/domain";
import {
  DashboardCounts,
  DashboardZeroTickets,
} from "@/features/dashboard/components/dashboard-counts";
import { DashboardFailure } from "@/features/dashboard/components/dashboard-failure";
import { DashboardLoading } from "@/features/dashboard/components/dashboard-loading";
import { DashboardQueues } from "@/features/dashboard/components/dashboard-queues";
import { StaleCountsNotice } from "@/features/dashboard/components/stale-counts-notice";

const VIEWER_ID = "9c000000-0000-4000-8000-000000000001";

function render(element: ReactElement): string {
  return renderToStaticMarkup(element);
}

function staleLiveRegion(html: string): string {
  return (
    /<div[^>]*data-stale-counts-live[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ??
    ""
  );
}

function counts(
  overrides: Partial<DashboardCountsData> = {},
): DashboardCountsData {
  return {
    total: 38,
    byStatus: {
      open: 9,
      in_progress: 14,
      waiting_for_customer: 7,
      resolved: 5,
      closed: 3,
    },
    byPriority: { low: 6, normal: 21, high: 9, urgent: 2 },
    assignedToViewer: 6,
    unassigned: 4,
    ...overrides,
  };
}

function ticket(
  number: number,
  overrides: Partial<QueueTicket> = {},
): QueueTicket {
  return {
    id: `ticket-${number}`,
    number,
    subject: `Request ${number}`,
    status: "open",
    priority: "normal",
    assigneeDisplayName: null,
    updatedAt: "2026-12-08T11:48:00.000Z",
    ...overrides,
  };
}

function statCards(html: string): string[] {
  return [...html.matchAll(/<a[^>]*data-stat-card[^>]*>/g)].map(
    (match) => match[0],
  );
}

function cardHrefs(html: string): string[] {
  return statCards(html).map((tag) => /href="([^"]*)"/.exec(tag)?.[1] ?? "");
}

// One panel: the section whose heading carries the id, up to its own close.
function panel(html: string, id: string): string {
  const heading = html.indexOf(`id="${id}"`);
  if (heading < 0) throw new Error(`No panel heading ${id}`);
  const start = html.lastIndexOf("<section", heading);
  const end = html.indexOf("</section>", heading);
  return html.slice(start, end);
}

describe("P-16 dashboard counts", () => {
  const html = render(
    createElement(DashboardCounts, {
      organizationSlug: "acme",
      viewerUserId: VIEWER_ID,
      counts: counts(),
    }),
  );

  it("is one Counts region with the three visible group headings", () => {
    expect(html).toContain('aria-label="Counts"');
    expect(html).toContain(">By status<");
    expect(html).toContain(">By priority<");
    expect(html).toContain(">By assignee<");
  });

  it("renders exactly eleven whole-card links in canonical P-08 order", () => {
    expect(statCards(html)).toHaveLength(11);
    expect(cardHrefs(html)).toEqual([
      "/o/acme/tickets?status=open",
      "/o/acme/tickets?status=in_progress",
      "/o/acme/tickets?status=waiting_for_customer",
      "/o/acme/tickets?status=resolved",
      "/o/acme/tickets?status=closed",
      "/o/acme/tickets?priority=urgent",
      "/o/acme/tickets?priority=high",
      "/o/acme/tickets?priority=normal",
      "/o/acme/tickets?priority=low",
      `/o/acme/tickets?assignee=${VIEWER_ID}`,
      "/o/acme/tickets?assignee=unassigned",
    ]);
  });

  it("shows each count, its label and the shared total line", () => {
    const expected: Array<[string, string]> = [
      ["9", "Open"],
      ["14", "In progress"],
      ["7", "Waiting for customer"],
      ["5", "Resolved"],
      ["3", "Closed"],
      ["2", "Urgent"],
      ["9", "High"],
      ["21", "Normal"],
      ["6", "Low"],
      ["6", "Assigned to you"],
      ["4", "Unassigned"],
    ];

    statCards(html).forEach((tag, index) => {
      expect(tag, `card ${index} is a whole-card anchor`).toContain("href=");
    });

    const cardBodies = [
      ...html.matchAll(/<a[^>]*data-stat-card[^>]*>([\s\S]*?)<\/a>/g),
    ].map((match) => match[1]);
    expect(cardBodies).toHaveLength(11);
    cardBodies.forEach((body, index) => {
      expect(body).toContain(`>${expected[index][0]}<`);
      expect(body).toContain(`>${expected[index][1]}<`);
      expect(body).toContain(">of 38 tickets<");
    });
  });

  it("orders priority cards urgent, high, normal, low and never by map order", () => {
    const priorityGroup = html.slice(
      html.indexOf("By priority"),
      html.indexOf("By assignee"),
    );
    const positions = ["Urgent", "High", "Normal", "Low"].map((label) =>
      priorityGroup.indexOf(`>${label}<`),
    );

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((left, right) => left - right)).toEqual(
      positions,
    );
  });

  it("uses the singular ticket line when the total is one", () => {
    const one = render(
      createElement(DashboardCounts, {
        organizationSlug: "acme",
        viewerUserId: VIEWER_ID,
        counts: counts({
          total: 1,
          byStatus: {
            open: 1,
            in_progress: 0,
            waiting_for_customer: 0,
            resolved: 0,
            closed: 0,
          },
          byPriority: { low: 0, normal: 0, high: 0, urgent: 0 },
          assignedToViewer: 0,
          unassigned: 0,
        }),
      }),
    );

    expect(one).toContain(">of 1 ticket<");
    expect(one).not.toContain(">of 1 tickets<");
  });
});

describe("P-16 dashboard zero state", () => {
  it("renders one Ticket counts panel with the owner invite link and no counts or queues", () => {
    const html = render(
      createElement(DashboardZeroTickets, {
        organizationSlug: "acme",
        canInvite: true,
      }),
    );

    expect(html).toContain('aria-label="Ticket counts"');
    expect(html).toContain("No tickets yet");
    expect(html).toContain(
      "When a customer writes in, their request appears here and in the queue.",
    );
    expect(html).toContain('href="/o/acme/invitations"');
    expect(html).toContain("Invite a customer");
    expect(html).not.toContain('aria-label="Counts"');
    expect(html).not.toContain('aria-label="Queues"');
    expect(html).not.toContain("data-stat-card");
    expect(html).not.toContain("View queue");
  });

  it("gives an agent the disabled control with the P-08 reason and no dead link", () => {
    const html = render(
      createElement(DashboardZeroTickets, {
        organizationSlug: "acme",
        canInvite: false,
      }),
    );

    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("Only owners and admins can invite customers.");
    expect(html).not.toContain('href="/o/acme/invitations"');
    expect(html).not.toContain("<a ");
  });
});

describe("P-16 dashboard queues", () => {
  const assigned = Array.from({ length: 7 }, (_, index) => ticket(20 - index));
  const unassigned = Array.from({ length: 5 }, (_, index) =>
    ticket(10 - index, { assigneeDisplayName: null }),
  );
  const html = render(
    createElement(DashboardQueues, {
      organizationSlug: "acme",
      viewerUserId: VIEWER_ID,
      queues: { assigned, unassigned },
    }),
  );
  const assignedQueueHref = `/o/acme/tickets?assignee=${VIEWER_ID}`;
  const unassignedQueueHref = "/o/acme/tickets?assignee=unassigned";

  it("is one Queues region with both panel headings", () => {
    expect(html).toContain('aria-label="Queues"');
    expect(html).toContain(">Your work<");
    expect(html).toContain(">Unassigned<");
  });

  it("names each View queue link and points it at the canonical filter", () => {
    const yourWork = panel(html, "dashboard-your-work");
    const unassignedPanel = panel(html, "dashboard-unassigned");

    expect(yourWork).toContain('aria-label="View queue, assigned to you"');
    expect(yourWork).toContain(
      'href="/o/acme/tickets?assignee=9c000000-0000-4000-8000-000000000001"',
    );
    expect(yourWork).toContain(">View queue<");
    expect(unassignedPanel).toContain('aria-label="View queue, unassigned"');
    expect(unassignedPanel).toContain(
      'href="/o/acme/tickets?assignee=unassigned"',
    );
  });

  it("caps each panel at six rows and links every row back to its filtered queue", () => {
    const yourWork = panel(html, "dashboard-your-work");
    const unassignedPanel = panel(html, "dashboard-unassigned");

    expect(yourWork.match(/<a/g)).toHaveLength(6 + 1); // six rows plus View queue
    expect(unassignedPanel.match(/<a/g)).toHaveLength(5 + 1);

    expect(yourWork).toContain(
      `href="/o/acme/tickets/20?from=${encodeURIComponent(assignedQueueHref)}"`,
    );
    expect(unassignedPanel).toContain(
      `href="/o/acme/tickets/10?from=${encodeURIComponent(unassignedQueueHref)}"`,
    );
    // The seventh assigned row is beyond the preview limit.
    expect(yourWork).not.toContain("/o/acme/tickets/14?");
  });

  it("reveals only the first three rows below md", () => {
    const yourWork = panel(html, "dashboard-your-work");
    const unassignedPanel = panel(html, "dashboard-unassigned");

    expect(yourWork.match(/max-md:hidden/g)).toHaveLength(3);
    expect(unassignedPanel.match(/max-md:hidden/g)).toHaveLength(2);
  });

  it("keeps a panel heading and View queue with an sr-only sentence when one panel is empty", () => {
    const mixed = render(
      createElement(DashboardQueues, {
        organizationSlug: "acme",
        viewerUserId: VIEWER_ID,
        queues: { assigned: [], unassigned: [ticket(4)] },
      }),
    );
    const empty = panel(mixed, "dashboard-your-work");

    expect(empty).toContain(">Your work<");
    expect(empty).toContain('aria-label="View queue, assigned to you"');
    expect(empty).toContain("No tickets in this view.");
    expect(empty).not.toContain("/o/acme/tickets/4?");
  });

  it("renders both empty sentences when both panels are empty above zero", () => {
    const empty = render(
      createElement(DashboardQueues, {
        organizationSlug: "acme",
        viewerUserId: VIEWER_ID,
        queues: { assigned: [], unassigned: [] },
      }),
    );

    expect(empty.match(/No tickets in this view\./g)).toHaveLength(2);
    expect(empty).toContain('aria-label="View queue, assigned to you"');
    expect(empty).toContain('aria-label="View queue, unassigned"');
  });
});

describe("P-16 dashboard loading and failure", () => {
  it("announces one polite load and hides the skeleton bands from assistive tech", () => {
    const html = render(createElement(DashboardLoading));

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html.match(/Loading counts/g)).toHaveLength(1);
    expect(html).toContain('aria-hidden="true"');
  });

  it("names the failure, keeps the person's work, and retries the canonical address", () => {
    const html = render(
      createElement(DashboardFailure, { organizationSlug: "acme" }),
    );

    expect(html).toContain("Dashboard could not be loaded");
    expect(html).toContain(
      "Your counts and your work are unchanged. Nothing was lost.",
    );
    expect(html).toContain('<a href="/o/acme"');
    expect(html).toContain(">Try again<");
  });
});

describe("P-16 stale counts notice", () => {
  it("carries the page-read time as a time element and the exact body copy", () => {
    const html = render(
      createElement(StaleCountsNotice, {
        updatedAt: "2026-12-18T09:41:00.000Z",
      }),
    );

    expect(html).toContain(
      '<time dateTime="2026-12-18T09:41:00.000Z">Updated 09:41</time>',
    );
    expect(html).toContain(
      "A teammate changed tickets since this page loaded. These counts may be out of date.",
    );
    expect(html).toContain('role="status"');
  });

  it("keeps one status region mounted before and after the warning", () => {
    const updatedAt = "2026-12-18T09:41:00.000Z";
    const idle = render(
      createElement(StaleCountsNotice, { updatedAt, stale: false }),
    );
    const shown = render(createElement(StaleCountsNotice, { updatedAt }));

    // Before stale: the region exists and is empty, so the warning is an
    // insertion into an existing live region instead of a new one.
    expect(idle).toContain("data-stale-counts-live");
    expect(idle).toContain('role="status"');
    expect(staleLiveRegion(idle)).toBe("");
    expect(idle).not.toContain("A teammate changed tickets");
    expect(idle).not.toContain("Refresh counts");

    expect(staleLiveRegion(shown)).toContain(
      "A teammate changed tickets since this page loaded.",
    );
    expect((shown.match(/role="status"/g) ?? []).length).toBe(1);
  });

  it("keeps the Refresh counts button outside the live region", () => {
    const html = render(
      createElement(StaleCountsNotice, {
        updatedAt: "2026-12-18T09:41:00.000Z",
      }),
    );
    const liveRegion = /<div[^>]*role="status"[^>]*>([\s\S]*?)<\/div>/.exec(
      html,
    )?.[1];

    expect(liveRegion).toBeTruthy();
    expect(liveRegion).not.toContain("Refresh counts");
    expect(html).toContain(">Refresh counts<");
  });

  it("marks the pending button aria-disabled and never natively disabled", () => {
    const pending = render(
      createElement(StaleCountsNotice, {
        updatedAt: "2026-12-18T09:41:00.000Z",
        pending: true,
      }),
    );
    const idle = render(
      createElement(StaleCountsNotice, {
        updatedAt: "2026-12-18T09:41:00.000Z",
      }),
    );

    expect(pending).toContain('aria-disabled="true"');
    expect(pending).not.toMatch(/\sdisabled(?:=|\s|>)/);
    expect(idle).not.toContain('aria-disabled="true"');
  });
});
