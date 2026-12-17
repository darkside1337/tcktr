import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ThreadMessage } from "../queries";
import { StaffThread } from "../components/staff-thread";

const BASE_PROPS = {
  orgSlug: "northwind",
  ticketId: "11111111-1111-4111-8111-111111111111",
};

function message(id: number, visibility: "public" | "internal" = "public") {
  return {
    id: `message-${id}`,
    body: `Message ${id}`,
    createdAt: "2026-12-05T12:00:00.000Z",
    visibility,
    author: { displayName: "Ada Agent", isDeleted: false },
    attachments: [],
  } satisfies ThreadMessage;
}

describe("staff thread pagination", () => {
  it("renders the load-earlier control and messages in ascending order", () => {
    const messages = [message(1), message(2, "internal")];
    const html = renderToStaticMarkup(
      createElement(StaffThread, {
        ...BASE_PROPS,
        messages,
        hasMore: true,
        nextCursor: "opaque-cursor",
      }),
    );

    expect(html).toContain("data-staff-thread");
    expect(html).toContain("data-load-earlier-messages");
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('aria-disabled="false"');
    expect(html).not.toMatch(/\sdisabled=/);
    expect(html).toContain("Load earlier messages");
    expect(html).toContain('aria-controls="staff-thread-list"');
    expect(html).toContain('role="status"');
    expect(html.match(/data-message-entry/g)).toHaveLength(2);
    expect(html.indexOf("Message 1")).toBeLessThan(html.indexOf("Message 2"));
  });

  it("omits the control on the final page", () => {
    const html = renderToStaticMarkup(
      createElement(StaffThread, {
        ...BASE_PROPS,
        messages: [message(1)],
        hasMore: false,
        nextCursor: null,
      }),
    );

    expect(html).not.toContain("data-load-earlier-messages");
    expect(html.match(/data-message-entry/g)).toHaveLength(1);
  });
});
