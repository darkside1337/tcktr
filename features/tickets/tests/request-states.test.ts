import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MessageEntry } from "../../conversations/components/message-entry";
import { RequestClosedNotice } from "../components/request-closed-notice";
import { RequestComposer } from "../components/request-composer";
import { RequestDetailLoading } from "../components/request-detail-loading";
import { RequestEmpty } from "../components/request-empty";
import { RequestFailure } from "../components/request-failure";
import { RequestHead } from "../components/request-head";
import { RequestLoading } from "../components/request-loading";
import { RequestRow } from "../components/request-row";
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
  });
});

describe("P-11 request detail states", () => {
  it("renders the pinned closed notice with the S-05 copy", () => {
    const html = renderToStaticMarkup(createElement(RequestClosedNotice));

    expect(html).toContain("This request is closed");
    expect(html).toContain("Staff can reopen it.");
    expect(html).not.toContain("Replies arrive in a later release.");
    expect(html).not.toContain("data-request-composer");
  });

  it("renders the live composer with the Write a reply label", () => {
    const html = renderToStaticMarkup(createElement(RequestComposer));

    expect(html).toContain("data-request-composer");
    expect(html).toContain("Write a reply");
    expect(html).toContain("Send reply");
    expect(html).not.toContain("Replying arrives in a later release.");
    expect(html).not.toContain('disabled=""');
  });

  it("renders the subject h1, key, customer status and absolute times", () => {
    const html = renderToStaticMarkup(
      createElement(TicketHead, {
        ticket: {
          id: "11111111-1111-4111-8111-111111111111",
          number: 7,
          subject: "Invoice question",
          status: "waiting_for_customer",
          createdAt: "2026-12-01T09:05:00.000Z",
          updatedAt: "2026-12-08T11:48:00.000Z",
        },
      }),
    );

    expect(html).toContain("<h1");
    expect(html).toContain("Invoice question");
    expect(html).toContain("TCK-7");
    expect(html).toContain("Waiting for you");
    expect(html).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(html).toContain('dateTime="2026-12-08T11:48:00.000Z"');
  });

  it("renders one public message at the 660 measure and names a deleted author", () => {
    const live = renderToStaticMarkup(
      createElement(MessageEntry, {
        message: {
          id: "22222222-2222-4222-8222-222222222222",
          body: "First line\nSecond line",
          createdAt: "2026-12-01T09:05:00.000Z",
          author: { displayName: "Ada Lovelace", isDeleted: false },
        },
      }),
    );

    expect(live).toContain("Ada Lovelace");
    expect(live).toContain("First line\nSecond line");
    expect(live).toContain("max-w-[660px]");
    expect(live).toContain("whitespace-pre-wrap");
    expect(live).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(live).not.toContain("attachment");

    const deleted = renderToStaticMarkup(
      createElement(MessageEntry, {
        message: {
          id: "33333333-3333-4333-8333-333333333333",
          body: "A past reply",
          createdAt: "2026-12-02T10:00:00.000Z",
          author: { displayName: "Ada Lovelace", isDeleted: true },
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
