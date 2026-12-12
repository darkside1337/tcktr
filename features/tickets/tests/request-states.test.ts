import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RequestEmpty } from "../components/request-empty";
import { RequestFailure } from "../components/request-failure";
import { RequestLoading } from "../components/request-loading";
import { RequestRow } from "../components/request-row";

describe("P-09 request states", () => {
  it("announces one polite first load and marks the region busy", () => {
    const html = renderToStaticMarkup(createElement(RequestLoading));

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Loading your requests");
  });

  it("renders the empty state's disabled start action with its reason", () => {
    const html = renderToStaticMarkup(
      createElement(RequestEmpty, { variant: "none" }),
    );

    expect(html).toContain("No requests yet");
    expect(html).toContain("When you write in, your request appears here.");
    expect(html).toContain("Start a request");
    expect(html).toContain("Creating a request arrives in a later release.");
    expect(html).toContain('aria-disabled="true"');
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

  it("renders the row as a static item exposing the open reason, not an aria-disabled control", () => {
    const html = renderToStaticMarkup(
      createElement(RequestRow, {
        ticket: {
          id: "11111111-1111-4111-8111-111111111111",
          number: 7,
          subject: "Invoice question",
          status: "waiting_for_customer",
          priority: "high",
          updatedAt: "2026-12-08T11:48:00.000Z",
        },
        disabledReason: "Opening a request arrives in a later release.",
      }),
    );

    expect(html).toContain("<li");
    expect(html).toContain("Invoice question");
    expect(html).toContain("TCK-7");
    expect(html).toContain("Waiting for you");
    expect(html).toContain("Opening a request arrives in a later release.");
    expect(html).toContain('class="sr-only"');
    expect(html).not.toContain("aria-disabled");
    expect(html).not.toContain("<a ");
  });
});
