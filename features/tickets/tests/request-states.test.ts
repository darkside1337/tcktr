import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatRelativeTime } from "../../../lib/time/relative-time";
import { MessageEntry } from "../../conversations/components/message-entry";
import { RequestClosedNotice } from "../components/request-closed-notice";
import { RequestComposer } from "../components/request-composer";
import { RequestDetailLoading } from "../components/request-detail-loading";
import { RequestEmpty } from "../components/request-empty";
import { RequestFailure } from "../components/request-failure";
import { RequestHead } from "../components/request-head";
import { RequestLoading } from "../components/request-loading";
import { RequestRow } from "../components/request-row";
import { RequestStatusBadge } from "../components/request-status-badge";
import { ResolvedWarning } from "../components/resolved-warning";
import { TicketHead } from "../components/ticket-head";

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
  it("renders the pinned closed notice with the S-05 copy", () => {
    const html = renderToStaticMarkup(createElement(RequestClosedNotice));

    expect(html).toContain("data-request-closed-notice");
    expect(html).toContain("This request is closed");
    expect(html).toContain("Staff can reopen it.");
    expect(html).toContain("rounded-xl");
    expect(html).toContain("border");
    expect(html).toContain("bg-muted");
    expect(html).toContain("p-4");
    expect(html).not.toContain("Replies arrive in a later release.");
    expect(html).not.toContain("Start a new request");
    expect(html).not.toContain("data-request-composer");
  });

  it("renders the resolved warning as the band above the composer", () => {
    const html = renderToStaticMarkup(createElement(ResolvedWarning));

    expect(html).toContain("data-resolved-warning");
    expect(html).toContain("Replying reopens this request");
    expect(html).toContain("Your reply moves it back to Open.");
    expect(html).toContain("min-h-11");
    expect(html).toContain("rounded-xl");
    expect(html).toContain("bg-muted");
    expect(html).toContain("<svg");
    expect(html).not.toContain("data-request-composer");
  });

  it("renders the live composer as the footer section with one action row", () => {
    const html = renderToStaticMarkup(createElement(RequestComposer));

    expect(html).toContain("data-request-composer");
    expect(html).toContain("border-t");
    expect(html).not.toContain("rounded-xl");
    expect(html).not.toContain("bg-card");
    expect(html).toContain("Write a reply");
    expect(html).toContain("Send reply");
    expect(html).toContain("data-composer-actions");
    expect(html).toContain("max-sm:w-full");
    expect(html).toContain("pointer:coarse");
    expect(html).toContain("Add files");
    expect(html).toContain("Up to 5 files, 10 MB each, 25 MB combined.");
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
      html.indexOf("Download export.csv (512 B)"),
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
    expect(html).toContain('id="reply-body"');
    expect(html).not.toContain("aria-disabled");
  });

  it("renders a passed notice in the slot between the field and actions", () => {
    const html = renderToStaticMarkup(
      createElement(RequestComposer, {
        notice: createElement("span", { "data-testid": "notice" }, "Notice"),
      }),
    );

    expect(html).toContain('data-testid="notice"');
    expect(html.indexOf("Notice")).toBeGreaterThan(
      html.indexOf('id="reply-body"'),
    );
    expect(html.indexOf("Notice")).toBeLessThan(
      html.indexOf("data-composer-actions"),
    );
  });

  it("renders the status as a bordered pill with the current tone", () => {
    const html = renderToStaticMarkup(
      createElement(RequestStatusBadge, { status: "waiting_for_customer" }),
    );

    expect(html).toContain("Waiting for you");
    expect(html).toContain("rounded-full");
    expect(html).toContain("border-current");
    expect(html).toContain("text-status-waiting-for-customer");
    expect(html).not.toContain("bg-current");
    expect(html).not.toContain("aria-hidden");
  });

  it("renders the subject h1, key, customer status and absolute times", () => {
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
    expect(html).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(html).toContain('dateTime="2026-12-08T11:48:00.000Z"');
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
      `>${formatRelativeTime("2026-12-01T09:05:00.000Z")}</time>`,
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
});

describe("P-12 create states", () => {
  it("renders the create head with the attachment limits", () => {
    const html = renderToStaticMarkup(createElement(RequestHead));

    expect(html).toContain("<h1");
    expect(html).toContain("New request");
    expect(html).toContain("Up to 5 files, 10 MB each, 25 MB combined.");
  });
});
