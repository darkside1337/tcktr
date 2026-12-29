import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Loading from "@/app/o/[orgSlug]/tickets/[ticketNumber]/loading";
import { Badge } from "@/components/ui/badge";
import { formatRelativeTimeLabel } from "@/lib/i18n/format";
import { MessageEntry } from "@/features/conversations/components/message-entry";
import { BackToRequests } from "@/features/tickets/components/back-to-requests";
import { QueueRow } from "@/features/tickets/components/queue-row";
import { RequestClosedNotice } from "@/features/tickets/components/request-closed-notice";
import { RequestComposer } from "@/features/tickets/components/request-composer";
import { RequestDetailLoading } from "@/features/tickets/components/request-detail-loading";
import { RequestEmpty } from "@/features/tickets/components/request-empty";
import { RequestFailure } from "@/features/tickets/components/request-failure";
import { RequestHead } from "@/features/tickets/components/request-head";
import { RequestLoading } from "@/features/tickets/components/request-loading";
import { RequestRow } from "@/features/tickets/components/request-row";
import { RequestStatusBadge } from "@/features/tickets/components/request-status-badge";
import { ResolvedWarning } from "@/features/tickets/components/resolved-warning";
import { TicketHead } from "@/features/tickets/components/ticket-head";

describe("P-09 request states", () => {
  it("announces one polite first load and marks the region busy", () => {
    const html = renderToStaticMarkup(createElement(RequestLoading));

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Loading your requests");
  });

  it("renders the empty state's live start link to the create route", () => {
    const html = renderToStaticMarkup(
      createElement(RequestEmpty, {
        variant: "none",
        startHref: "/o/org/tickets/new",
      }),
    );

    expect(html).toContain("No requests yet");
    expect(html).toContain("When you write in, your request appears here.");
    expect(html).toContain("Start a request");
    expect(html).toContain('href="/o/org/tickets/new"');
    expect(html).not.toContain(
      "Creating a request arrives in a later release.",
    );
    expect(html).not.toContain("aria-disabled");
  });

  it("renders the no-matches state with a clear-filters link", () => {
    const html = renderToStaticMarkup(
      createElement(RequestEmpty, {
        variant: "no-matches",
        clearFiltersHref: "/o/acme/tickets",
      }),
    );

    expect(html).toContain("No requests match these filters");
    expect(html).toContain(
      "Try fewer filters, or clear them to see every request.",
    );
    expect(html).toContain('href="/o/acme/tickets"');
    expect(html).toContain("Clear filters");
  });

  it("renders the failure copy with a retry href", () => {
    const html = renderToStaticMarkup(
      createElement(RequestFailure, {
        retryHref: "/o/acme/tickets?q=zzz",
      }),
    );

    expect(html).toContain("Your requests could not be loaded");
    expect(html).toContain("Your requests are unchanged. Nothing was lost.");
    expect(html).toContain('href="/o/acme/tickets?q=zzz"');
    expect(html).toContain("Try again");
  });

  it("renders the row as one anchor to the request", () => {
    const html = renderToStaticMarkup(
      createElement(RequestRow, {
        ticket: {
          id: "11111111-1111-4111-8111-111111111111",
          number: 7,
          subject: "Invoice question",
          status: "waiting_for_customer",
          priority: "high",
          assigneeDisplayName: null,
          updatedAt: "2026-12-08T11:48:00.000Z",
        },
        href: "/o/org/tickets/7",
      }),
    );

    expect(html).toContain("<li");
    expect(html).toContain("Invoice question");
    expect(html).toContain("TCK-7");
    expect(html).toContain("Waiting for you");
    expect(html).not.toContain("Opening a request arrives in a later release.");
    expect(html).not.toContain("aria-disabled");
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/o/org/tickets/7"');

    // The frame's five-column grid and the decorative trailing chevron; the
    // chevron is hidden from assistive technology and adds no second link.
    expect(html).toContain(
      "md:grid-cols-[92px_minmax(0,1fr)_140px_128px_16px]",
    );
    expect(html).toContain("lucide-chevron-right");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });
});

describe("P-11 request detail states", () => {
  it("renders the pinned closed notice as one sentence with a new-request secondary", () => {
    const html = renderToStaticMarkup(
      createElement(RequestClosedNotice, {
        newRequestHref: "/o/org/tickets/new",
      }),
    );

    expect(html).toContain("data-request-closed-notice");
    expect(html).toContain(
      "This request is closed. A member of the Northwind team can reopen it for you if you need more help.",
    );
    expect(html).toContain("Start a new request");
    expect(html).toContain('href="/o/org/tickets/new"');
    expect(html).toContain("bg-secondary");
    expect(html).toContain("rounded-xl");
    expect(html).toContain("border");
    expect(html).toContain("bg-muted");
    expect(html).toContain("p-4");
    expect(html).not.toContain("Staff can reopen it.");
    expect(html).not.toContain("Replies arrive in a later release.");
    expect(html).not.toContain("data-request-composer");

    // Backwards compatible: a caller that passes no href still gets the panel.
    const bare = renderToStaticMarkup(createElement(RequestClosedNotice));
    expect(bare).toContain("This request is closed.");
    expect(bare).not.toContain("Start a new request");

    const named = renderToStaticMarkup(
      createElement(RequestClosedNotice, {
        organizationName: "Acme",
        newRequestHref: "/o/acme/tickets/new",
      }),
    );
    expect(named).toContain(
      "This request is closed. A member of the Acme team can reopen it for you if you need more help.",
    );
  });

  it("renders the resolved warning as one sentence naming the organisation", () => {
    const html = renderToStaticMarkup(createElement(ResolvedWarning));

    expect(html).toContain("data-resolved-warning");
    expect(html).toContain(
      "Sending a reply reopens this request. Northwind will see it as open again.",
    );
    expect(html).not.toContain("Replying reopens this request");
    expect(html).not.toContain("Your reply moves it back to Open.");
    expect(html).toContain("min-h-11");
    expect(html).toContain("rounded-xl");
    expect(html).toContain("bg-muted");
    expect(html).toContain("<svg");
    expect(html).not.toContain("data-request-composer");

    const named = renderToStaticMarkup(
      createElement(ResolvedWarning, { organizationName: "Acme" }),
    );
    expect(named).toContain(
      "Sending a reply reopens this request. Acme will see it as open again.",
    );
  });

  it("renders the live composer as the footer section with one action row", () => {
    const html = renderToStaticMarkup(createElement(RequestComposer));

    expect(html).toContain("data-request-composer");
    expect(html).toContain("border-t");
    expect(html).not.toContain("rounded-xl");
    expect(html).not.toContain("bg-card");
    expect(html).toContain('for="reply-body"');
    expect(html).toContain(">Reply</label>");
    expect(html).toContain('placeholder="Write your message"');
    expect(html).not.toContain("Write a reply");
    expect(html).toContain("Send reply");
    expect(html).toContain("data-composer-actions");
    expect(html).toContain("max-sm:w-full");
    expect(html).toContain("pointer:coarse");
    expect(html).toContain("Add attachment");
    expect(html).not.toContain("Add files");
    expect(html).toContain("Up to 5 files, 10 MB each, 25 MB in total.");
    expect(html).toContain('type="file"');
    expect(html).toContain("multiple");
    expect(html).not.toContain('type="hidden"');
    expect(html).not.toContain("Replying arrives in a later release.");
    expect(html).not.toContain('disabled=""');
  });

  it("renders message attachments below the body as download links", () => {
    const html = renderToStaticMarkup(
      createElement(MessageEntry, {
        message: {
          id: "22222222-2222-4222-8222-222222222222",
          body: "Here is the export.",
          createdAt: "2026-12-01T09:05:00.000Z",
          author: { displayName: "Ada Lovelace", isDeleted: false },
          attachments: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              originalFilename: "export.csv",
              contentType: "text/csv",
              sizeBytes: 512,
            },
          ],
        },
      }),
    );

    expect(html).toContain("Here is the export.");
    expect(html).toContain("export.csv");
    expect(html).toContain("512 B");
    expect(html).toContain(
      'href="/api/attachments/11111111-1111-4111-8111-111111111111/download"',
    );
    expect(html.indexOf("Here is the export.")).toBeLessThan(
      html.indexOf("Download export.csv 512 B"),
    );
  });

  it("holds send without changing its label when held", () => {
    const html = renderToStaticMarkup(
      createElement(RequestComposer, { held: true }),
    );
    const send =
      /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";

    expect(send).toContain('disabled=""');
    expect(send).toContain("Send reply");
    expect(send).not.toContain("Sending reply");
    // Held uses the muted-outline variant, not the primary disabled fill.
    expect(send).toContain("text-muted-foreground");
    expect(send).toContain("border-input");
    expect(send).not.toContain("bg-primary");
    expect(html).toContain('id="reply-body"');
    expect(html).not.toContain("aria-disabled");
  });

  it("renders a passed notice above the field, leading the composer", () => {
    const html = renderToStaticMarkup(
      createElement(RequestComposer, {
        notice: createElement("span", { "data-testid": "notice" }, "Notice"),
      }),
    );

    expect(html).toContain('data-testid="notice"');
    expect(html.indexOf("Notice")).toBeLessThan(
      html.indexOf('id="reply-body"'),
    );
    expect(html.indexOf("Notice")).toBeLessThan(
      html.indexOf("data-composer-actions"),
    );
  });

  it("renders the status as a dot-and-word pill with the current tone", () => {
    const html = renderToStaticMarkup(
      createElement(RequestStatusBadge, { status: "waiting_for_customer" }),
    );

    expect(html).toContain("Waiting for you");
    expect(html).toContain("rounded-full");
    expect(html).toContain("size-1.5");
    expect(html).toContain("bg-current");
    expect(html).toContain("aria-hidden");
    expect(html).toContain("border-transparent");
    expect(html).toContain("bg-transparent");
    expect(html).toContain("text-status-waiting-for-customer");
    expect(html).not.toContain("border-current");
    expect(html).not.toContain("border-border");
  });

  it("renders the shared Badge status variant without a bordered chip", () => {
    const html = renderToStaticMarkup(
      createElement(
        Badge,
        { variant: "status", className: "text-status-open" },
        createElement("span", {
          "aria-hidden": "true",
          className: "size-1.5 rounded-full bg-current",
        }),
        "Open",
      ),
    );

    expect(html).toContain("Open");
    expect(html).toContain("bg-transparent");
    expect(html).toContain("border-transparent");
    expect(html).not.toContain("bg-muted");
    expect(html).not.toContain("border-border");
  });

  it("renders the urgent priority as a filled circle, other glyphs unchanged", () => {
    const base = {
      id: "11111111-1111-4111-8111-111111111111",
      number: 7,
      subject: "Invoice question",
      status: "open" as const,
      assigneeDisplayName: null,
      updatedAt: "2026-12-08T11:48:00.000Z",
    };
    const urgent = renderToStaticMarkup(
      createElement(QueueRow, {
        ticket: { ...base, priority: "urgent" as const },
        href: "/o/org/tickets/7",
      }),
    );

    expect(urgent).toContain("Urgent");
    expect(urgent).toContain('fill="currentColor"');
    expect(urgent).toContain("data-priority-glyph");
    expect(urgent).not.toContain("lucide-alert-triangle");

    const high = renderToStaticMarkup(
      createElement(QueueRow, {
        ticket: { ...base, priority: "high" as const },
        href: "/o/org/tickets/7",
      }),
    );
    expect(high).toContain("High");
    expect(high).toContain("lucide-arrow-up");
  });

  it("renders the subject h1, key, customer status and a single Requested line", () => {
    const html = renderToStaticMarkup(
      createElement(TicketHead, {
        ticket: {
          id: "11111111-1111-4111-8111-111111111111",
          number: 7,
          subject: "Invoice question",
          status: "waiting_for_customer",
          version: 1,
          createdAt: "2026-12-01T09:05:00.000Z",
          updatedAt: "2026-12-08T11:48:00.000Z",
        },
      }),
    );

    expect(html).toContain("<h1");
    expect(html).toContain("Invoice question");
    expect(html).toContain("TCK-7");
    expect(html).toContain("Waiting for you");
    expect(html).toContain("data-request-status-badge");
    expect(html).toContain("md:border-b");
    expect(html.indexOf("TCK-7")).toBeLessThan(
      html.indexOf("data-request-status-badge"),
    );
    expect(html.indexOf("data-request-status-badge")).toBeLessThan(
      html.indexOf("<h1"),
    );
    expect(html).toContain("Requested");
    expect(html).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(html).not.toContain('dateTime="2026-12-08T11:48:00.000Z"');
    expect(html).not.toContain("Opened");
    expect(html).not.toContain("Updated");
  });

  it("renders the customer back link as My requests to the request list", () => {
    const html = renderToStaticMarkup(
      createElement(BackToRequests, { organizationSlug: "org" }),
    );

    expect(html).toContain("My requests");
    expect(html).not.toContain("Back to your requests");
    expect(html).toContain('href="/o/org/tickets"');
  });

  it("renders one public message at the 660 measure with an avatar and a deleted author name", () => {
    const live = renderToStaticMarkup(
      createElement(MessageEntry, {
        message: {
          id: "22222222-2222-4222-8222-222222222222",
          body: "First line\nSecond line",
          createdAt: "2026-12-01T09:05:00.000Z",
          author: { displayName: "Ada Lovelace", isDeleted: false },
          attachments: [],
        },
      }),
    );

    expect(live).toContain("Ada Lovelace");
    expect(live).toContain("AL");
    expect(live).toContain("First line\nSecond line");
    expect(live).toContain("max-w-[660px]");
    expect(live).toContain("whitespace-pre-wrap");
    expect(live).toContain("size-8");
    expect(live).toContain("rounded-full");
    expect(live).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(live).toContain(
      `>${formatRelativeTimeLabel("2026-12-01T09:05:00.000Z", "just now")}</time>`,
    );
    expect(live).not.toContain("border-b");
    expect(live).not.toContain("attachment");

    const deleted = renderToStaticMarkup(
      createElement(MessageEntry, {
        message: {
          id: "33333333-3333-4333-8333-333333333333",
          body: "A past reply",
          createdAt: "2026-12-02T10:00:00.000Z",
          author: { displayName: "Ada Lovelace", isDeleted: true },
          attachments: [],
        },
      }),
    );

    expect(deleted).toContain("Deleted User");
    expect(deleted).not.toContain("Ada Lovelace");
  });

  it("announces the shared detail first load politely and marks the region busy", () => {
    const html = renderToStaticMarkup(createElement(RequestDetailLoading));

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Loading the ticket");
    expect(html).not.toContain("Loading your request");
  });

  it("holds the staff detail grid and padded content in the loading fallback", () => {
    const detail = renderToStaticMarkup(createElement(RequestDetailLoading));
    const route = renderToStaticMarkup(createElement(Loading));

    expect(detail).toContain('data-slot="ticket-detail-loading-rail"');
    expect(detail).toContain("group-data-[shell=staff]/shell:xl:grid-cols");
    expect(route).toContain("group-data-[shell=staff]/shell:md:px-8");
  });
});

describe("P-12 create states", () => {
  it("renders the create head with its lead and no limits line", () => {
    const html = renderToStaticMarkup(createElement(RequestHead));

    expect(html).toContain("<h1");
    expect(html).toContain("New request");
    expect(html).toContain("Tell us what is happening and we will reply here.");
    expect(html).not.toContain("Up to 5 files");
  });
});
