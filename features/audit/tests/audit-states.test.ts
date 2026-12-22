import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  OrganizationAuditLogActor,
  OrganizationAuditLogEntry,
} from "@/features/audit/domain";
import type { AuditLogFilters } from "@/features/audit/schemas";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));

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

import { AuditLogAccessDenied } from "@/features/audit/components/audit-log-access-denied";
import {
  AuditLogRecord,
  type AuditLogRecordPage,
} from "@/features/audit/components/audit-log-record";
import { auditTargetDirection } from "@/features/audit/components/audit-row";
import { AuditLogTable } from "@/features/audit/components/audit-log-table";
import {
  AuditLogToolbar,
  readAuditLogFilterForm,
} from "@/features/audit/components/audit-log-toolbar";
import {
  AuditLogEmpty,
  AuditLogFailure,
  AuditLogFilteredEmpty,
  AuditLogLoading,
} from "@/features/audit/components/audit-log-states";

function entry(
  overrides: Partial<OrganizationAuditLogEntry> = {},
): OrganizationAuditLogEntry {
  return {
    id: "entry-1",
    eventType: "invitation.created",
    actor: { kind: "user", name: "Omar Owner" },
    target: {
      kind: "invitation",
      email: "tom.okafor@northwind.co",
      role: "agent",
    },
    // Far in the past so the relative label is the stable absolute date.
    createdAt: "2020-01-02T03:04:05.000Z",
    ...overrides,
  };
}

function actor(
  overrides: Partial<OrganizationAuditLogActor> = {},
): OrganizationAuditLogActor {
  return {
    userId: "11111111-1111-4111-8111-111111111111",
    actor: { kind: "user", name: "Omar Owner" },
    ...overrides,
  };
}

function logPage(
  overrides: Partial<AuditLogRecordPage> = {},
): AuditLogRecordPage {
  return {
    entries: [],
    total: 0,
    page: 1,
    pageCount: 0,
    actors: [],
    asOf: null,
    hasNewer: false,
    ...overrides,
  };
}

const AS_OF =
  "2026-12-19T10:11:12.123456Z_11111111-1111-4111-8111-111111111111";

const DEFAULTS: AuditLogFilters = { range: "all", page: 1 };

function eightEntries(): OrganizationAuditLogEntry[] {
  return Array.from({ length: 8 }, (_, index) =>
    entry({
      id: `entry-${index + 1}`,
      eventType:
        index % 2 === 0 ? "invitation.created" : "membership.role_changed",
      target:
        index % 2 === 0
          ? {
              kind: "invitation",
              email: `person${index + 1}@northwind.co`,
              role: "agent",
            }
          : {
              kind: "membership",
              name: `Member ${index + 1}`,
              email: null,
              deleted: false,
            },
    }),
  );
}

describe("P-17 audit log loading", () => {
  it("announces one polite Loading events inside an aria-busy boundary", () => {
    const html = renderToStaticMarkup(createElement(AuditLogLoading));

    expect(html).toContain("data-audit-loading");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html.match(/Loading events/g)).toHaveLength(1);
    expect(html).not.toContain("Loading the log");
  });
});

describe("P-17 audit log states", () => {
  it("renders the failure copy with a canonical retry", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogFailure, {
        retryHref: "/o/acme/audit?type=membership.removed&page=2",
      }),
    );

    expect(html).toContain("Audit log could not be loaded");
    expect(html).toContain(
      "Nothing has changed. Your filters are still applied.",
    );
    expect(html).toContain(
      'href="/o/acme/audit?type=membership.removed&amp;page=2"',
    );
    expect(html).toContain("Try again");
    expect(html).not.toContain("No organisation events yet");
  });

  it("renders the empty-log copy without a pager", () => {
    const html = renderToStaticMarkup(createElement(AuditLogEmpty));

    expect(html).toContain("No organisation events yet");
    expect(html).toContain(
      "Membership changes and invitations appear here as they happen.",
    );
    expect(html).not.toContain('aria-label="Pagination"');
    expect(html).not.toContain("Clear filters");
  });

  it("renders the filtered-empty reason and clear filters for actor plus type", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogFilteredEmpty, {
        filters: {
          type: "membership.removed",
          actor: "11111111-1111-4111-8111-111111111111",
          range: "all",
          page: 1,
        },
        actor: { kind: "user", name: "Tom Okafor" },
        clearHref: "/o/acme/audit",
      }),
    );

    expect(html).toContain("No events match");
    expect(html).toContain(
      "Tom Okafor has not removed a member. Clear the filters to see every event.",
    );
    expect(html).toContain('href="/o/acme/audit"');
    expect(html).toContain("Clear filters");
  });

  it("keeps the actor-only, type-only and generic reasons distinct", () => {
    const actorOnly = renderToStaticMarkup(
      createElement(AuditLogFilteredEmpty, {
        filters: { actor: "actor-1", range: "all", page: 1 },
        actor: { kind: "user", name: "Ada Admin" },
        clearHref: "/o/acme/audit",
      }),
    );
    expect(actorOnly).toContain(
      "Ada Admin has no matching events. Clear the filters to see every event.",
    );

    const typeInPeriod = renderToStaticMarkup(
      createElement(AuditLogFilteredEmpty, {
        filters: { type: "invitation.revoked", range: "7d", page: 1 },
        actor: undefined,
        clearHref: "/o/acme/audit",
      }),
    );
    expect(typeInPeriod).toContain(
      "No one has revoked an invitation in this period. Clear the filters to see every event.",
    );

    const typeAllTime = renderToStaticMarkup(
      createElement(AuditLogFilteredEmpty, {
        filters: { type: "membership.account_deleted", range: "all", page: 1 },
        actor: undefined,
        clearHref: "/o/acme/audit",
      }),
    );
    expect(typeAllTime).toContain(
      "No one has deleted their account. Clear the filters to see every event.",
    );

    const rangeOnly = renderToStaticMarkup(
      createElement(AuditLogFilteredEmpty, {
        filters: { range: "24h", page: 1 },
        actor: undefined,
        clearHref: "/o/acme/audit",
      }),
    );
    expect(rangeOnly).toContain(
      "No events match these filters. Clear the filters to see every event.",
    );
  });

  it("resolves a stale actor filter through the Unknown actor fallback", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogFilteredEmpty, {
        filters: { actor: "stale-actor", range: "all", page: 1 },
        actor: undefined,
        clearHref: "/o/acme/audit",
      }),
    );

    expect(html).toContain(
      "Unknown actor has no matching events. Clear the filters to see every event.",
    );
  });
});

describe("P-17 audit table", () => {
  it("renders the full role=table structure with a hidden caption and two rowgroups", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogTable, {
        organizationSlug: "acme",
        entries: eightEntries(),
      }),
    );

    expect(html).toContain('role="table"');
    expect(html).toContain('aria-label="Audit log"');
    expect(html).toContain("Membership and invitation changes, newest first.");
    expect(html).toContain("sr-only");
    expect(html.match(/role="rowgroup"/g)).toHaveLength(2);
    expect(html.match(/role="columnheader"/g)).toHaveLength(4);
    expect(html.match(/role="row"/g)).toHaveLength(9);
    expect(html.match(/role="cell"/g)).toHaveLength(32);
    for (const header of ["Actor", "Action", "Target", "Time"]) {
      expect(html).toContain(`>${header}</`);
    }
    // The header row is visually hidden on a phone, never display:none.
    expect(html).not.toContain("hidden");
    expect(html).toContain("max-md:sr-only");
    // Eight fixed rows on the page.
    expect(html.match(/data-audit-row/g)).toHaveLength(8);
  });

  it("renders actor, action, target and a relative time with links", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogTable, {
        organizationSlug: "acme",
        entries: [
          entry({
            eventType: "membership.role_changed",
            actor: { kind: "user", name: "Ada Admin" },
            target: {
              kind: "membership",
              name: "Tom Okafor",
              email: null,
              deleted: false,
            },
          }),
        ],
      }),
    );

    expect(html).toContain("Ada Admin");
    expect(html).toContain("Changed a member&#x27;s role");
    expect(html).toContain("Tom Okafor");
    expect(html).toContain('href="/o/acme/members"');
    expect(html).toContain('dateTime="2020-01-02T03:04:05.000Z"');
    expect(html).toContain("2 Jan 2020");
    expect(html).toContain("Actor: ");
    expect(html).toContain("Action: ");
    expect(html).toContain("Target: ");
    expect(html).toContain("Time: ");
  });

  it("links invitation targets to P-14 and keeps System plain", () => {
    const invitation = renderToStaticMarkup(
      createElement(AuditLogTable, {
        organizationSlug: "acme",
        entries: [
          entry({ target: { kind: "invitation", email: null, role: null } }),
        ],
      }),
    );
    expect(invitation).toContain('href="/o/acme/invitations"');

    const system = renderToStaticMarkup(
      createElement(AuditLogTable, {
        organizationSlug: "acme",
        entries: [
          // An invitation target keeps this row free of the members link so
          // the assertion isolates the actor cell.
          entry({
            actor: { kind: "system" },
            eventType: "invitation.accepted",
          }),
        ],
      }),
    );
    expect(system).toContain("System");
    expect(system).not.toContain('href="/o/acme/members"');
  });

  it("keeps the newest-first order it receives", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogTable, {
        organizationSlug: "acme",
        entries: [
          entry({
            id: "newest",
            actor: { kind: "user", name: "Newest Actor" },
          }),
          entry({
            id: "middle",
            actor: { kind: "user", name: "Middle Actor" },
          }),
          entry({
            id: "oldest",
            actor: { kind: "user", name: "Oldest Actor" },
          }),
        ],
      }),
    );

    expect(html.indexOf("Newest Actor")).toBeLessThan(
      html.indexOf("Middle Actor"),
    );
    expect(html.indexOf("Middle Actor")).toBeLessThan(
      html.indexOf("Oldest Actor"),
    );
  });

  it("renders no pager inside the table itself", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogTable, {
        organizationSlug: "acme",
        entries: eightEntries(),
      }),
    );

    expect(html).not.toContain('aria-label="Pagination"');
    expect(html).not.toContain("Showing");
  });
});

describe("P-17 audit record", () => {
  it("puts the pager outside the table with the no-noun summary and the footnote", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogRecord, {
        organizationSlug: "acme",
        filters: DEFAULTS,
        page: logPage({
          entries: eightEntries(),
          total: 24,
          page: 1,
          pageCount: 3,
          actors: [actor()],
        }),
      }),
    );

    expect(html).toContain("Showing 1–8 of 24");
    expect(html).not.toContain("of 24 tickets");
    expect(html).toContain(
      "Membership and invitation changes only. Settings changes and sign-ins never appear here.",
    );
    const lastCell = html.lastIndexOf('role="cell"');
    const pager = html.indexOf('aria-label="Pagination"');
    expect(lastCell).toBeGreaterThan(-1);
    expect(lastCell).toBeLessThan(pager);
    expect(html.slice(lastCell, pager)).toContain("</div>");
  });

  it("summarises the last page correctly", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogRecord, {
        organizationSlug: "acme",
        filters: { range: "all", page: 3 },
        page: logPage({
          entries: eightEntries(),
          total: 24,
          page: 3,
          pageCount: 3,
        }),
      }),
    );

    expect(html).toContain("Showing 17–24 of 24");
    expect(html).toContain("page=2");
  });

  it("renders the empty state and no pager for an empty log", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogRecord, {
        organizationSlug: "acme",
        filters: DEFAULTS,
        page: logPage(),
      }),
    );

    expect(html).toContain("No organisation events yet");
    expect(html).not.toContain('aria-label="Pagination"');
    expect(html).not.toContain('role="table"');
  });

  it("offers a refresh that clears the boundary only when newer events exist", () => {
    const filters: AuditLogFilters = {
      type: "membership.removed",
      range: "7d",
      page: 2,
      asOf: AS_OF,
    };
    const newer = renderToStaticMarkup(
      createElement(AuditLogRecord, {
        organizationSlug: "acme",
        filters,
        page: logPage({
          entries: eightEntries(),
          total: 24,
          page: 2,
          pageCount: 3,
          asOf: AS_OF,
          hasNewer: true,
        }),
      }),
    );

    expect(newer).toContain("New events available, refresh");
    // Filters survive; the boundary and page reset to the fresh snapshot.
    expect(newer).toContain(
      'href="/o/acme/audit?type=membership.removed&amp;range=7d"',
    );

    const current = renderToStaticMarkup(
      createElement(AuditLogRecord, {
        organizationSlug: "acme",
        filters,
        page: logPage({
          entries: eightEntries(),
          total: 24,
          page: 2,
          pageCount: 3,
          asOf: AS_OF,
          hasNewer: false,
        }),
      }),
    );
    expect(current).not.toContain("New events available");
  });

  it("renders the filtered-empty state with the actor name from the options", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogRecord, {
        organizationSlug: "acme",
        filters: {
          type: "membership.removed",
          actor: "11111111-1111-4111-8111-111111111111",
          range: "all",
          page: 1,
        },
        page: logPage({
          actors: [actor({ actor: { kind: "user", name: "Tom Okafor" } })],
        }),
      }),
    );

    expect(html).toContain(
      "Tom Okafor has not removed a member. Clear the filters to see every event.",
    );
    expect(html).toContain('href="/o/acme/audit"');
    expect(html).not.toContain('aria-label="Pagination"');
  });
});

describe("P-17 audit toolbar", () => {
  function toolbar(
    filters: AuditLogFilters = DEFAULTS,
    actors: OrganizationAuditLogActor[] = [
      actor({
        userId: "actor-1",
        actor: { kind: "user", name: "Ada Admin" },
      }),
      actor({
        userId: "actor-2",
        actor: { kind: "user", name: "Tom Okafor" },
      }),
    ],
  ): string {
    return renderToStaticMarkup(
      createElement(AuditLogToolbar, {
        organizationSlug: "acme",
        filters,
        actors,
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

  it("renders one GET form with the three filters and all type options", () => {
    const html = toolbar();

    expect(html).toContain('method="get"');
    expect(html).toContain('action="/o/acme/audit"');

    const type = select(html, "type");
    expect(type).toContain('aria-label="Filter by event type"');
    for (const label of [
      "All event types",
      "Invitation created",
      "Invitation resent",
      "Invitation accepted",
      "Invitation revoked",
      "Member removed",
      "Member suspended",
      "Member reactivated",
      "Member role changed",
      "Deleted their account",
    ]) {
      expect(type).toContain(`>${label}</option>`);
    }

    const actorSelect = select(html, "actor");
    expect(actorSelect).toContain('aria-label="Filter by actor"');
    expect(actorSelect).toContain("Anyone");
    expect(actorSelect).toContain("Ada Admin");
    expect(actorSelect).toContain("Tom Okafor");

    const range = select(html, "range");
    expect(range).toContain('aria-label="Filter by date"');
    for (const label of ["Last 24 hours", "7 days", "30 days", "All time"]) {
      expect(range).toContain(`>${label}</option>`);
    }
    expect(range).toMatch(/<option[^>]*value="all"[^>]*selected/);
  });

  it("reflects the current filters and a stale actor fallback", () => {
    const html = toolbar(
      {
        type: "membership.account_deleted",
        actor: "stale-actor",
        range: "7d",
        page: 2,
      },
      [actor({ userId: "stale-actor", actor: { kind: "unknown" } })],
    );

    expect(select(html, "type")).toMatch(
      /<option[^>]*value="membership.account_deleted"[^>]*selected/,
    );
    expect(select(html, "actor")).toMatch(
      /<option[^>]*value="stale-actor"[^>]*selected/,
    );
    expect(select(html, "actor")).toContain("Unknown actor");
    expect(select(html, "range")).toMatch(
      /<option[^>]*value="7d"[^>]*selected/,
    );
  });

  it("renders the phone sheet with FilterOption links that preserve filters and drop the page", () => {
    const html = toolbar({ type: "invitation.created", range: "30d", page: 2 });

    expect(html).toContain("Filters");
    expect(html).toContain(">Event type<");
    expect(html).toContain(">Actor<");
    expect(html).toContain(">Date<");
    expect(html).toContain(
      'href="/o/acme/audit?type=invitation.revoked&amp;range=30d"',
    );
    expect(html).toContain(
      'href="/o/acme/audit?type=invitation.created&amp;range=30d"',
    );
    expect(html).toContain('href="/o/acme/audit"');
    expect(html).toContain("Clear filters");
  });

  it("omits Clear filters when nothing is active", () => {
    expect(toolbar()).not.toContain("Clear filters");
  });

  it("canonicalizes submitted form values and falls back on malformed ones", () => {
    const data = new FormData();
    data.set("type", "membership.removed");
    data.set("actor", "11111111-1111-4111-8111-111111111111");
    data.set("range", "24h");

    expect(readAuditLogFilterForm(data)).toEqual({
      type: "membership.removed",
      actor: "11111111-1111-4111-8111-111111111111",
      range: "24h",
      page: 1,
    });

    const empty = new FormData();
    empty.set("type", "");
    empty.set("actor", "");
    empty.set("range", "all");
    expect(readAuditLogFilterForm(empty)).toEqual({
      type: undefined,
      actor: undefined,
      range: "all",
      page: 1,
    });

    const malformed = new FormData();
    malformed.set("type", "not-a-type");
    malformed.set("actor", "not-a-uuid");
    malformed.set("range", "90d");
    expect(readAuditLogFilterForm(malformed)).toEqual({
      type: undefined,
      actor: undefined,
      range: "all",
      page: 1,
    });
  });
});

describe("P-17 audit row direction", () => {
  it("keeps a composed invitation target in the RTL base direction", () => {
    expect(
      auditTargetDirection(
        { kind: "invitation", email: "ada@example.test", role: "agent" },
        true,
      ),
    ).toBeUndefined();
  });

  it("lets a plain membership name or email pick its own direction", () => {
    const membership = {
      kind: "membership" as const,
      name: "Ada",
      email: null,
      deleted: false,
    };
    expect(auditTargetDirection(membership, true)).toBe("auto");
    expect(auditTargetDirection(membership, false)).toBeUndefined();
  });
});

describe("P-17 role denied", () => {
  it("renders the agent P-23 copy with the audit nav reason", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogAccessDenied, {
        organizationName: "Northwind",
        organizationSlug: "northwind",
        isAgent: true,
      }),
    );

    expect(html).toContain(">Audit log</h1>");
    expect(html).toContain("sr-only");
    expect(html).toContain("Only owners and admins can read the audit log");
    expect(html).toContain(
      "You are an agent in Northwind. The audit log belongs to owners and admins. You can still work the queue.",
    );
    expect(html).toContain('href="/o/northwind/tickets"');
    expect(html).toContain("Back to queue");
    expect(html).toContain("Ask an owner or admin to check the log.");
  });

  it("renders the existing customer P-23 copy", () => {
    const html = renderToStaticMarkup(
      createElement(AuditLogAccessDenied, {
        organizationName: "Northwind",
        organizationSlug: "northwind",
        isAgent: false,
      }),
    );

    expect(html).toContain("Only staff can use this screen");
    expect(html).toContain(
      "You are a customer in Northwind. This screen belongs to owners, admins and agents. Your requests are still available.",
    );
    expect(html).toContain("Back to your requests");
    expect(html).toContain(
      "Ask an owner or admin if you need something changed.",
    );
    expect(html).not.toContain("Back to queue");
  });
});
