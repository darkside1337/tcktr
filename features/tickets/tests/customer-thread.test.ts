import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PublicMessage } from "../../conversations/queries";
import { CustomerThread } from "../components/customer-thread";

function message(id: number): PublicMessage {
  return {
    id: `message-${id}`,
    body: `Reply ${id}`,
    createdAt: "2026-12-05T12:00:00.000Z",
    author: { displayName: "Ada Agent", isDeleted: false },
    attachments: [],
  };
}

describe("P-11 customer thread (phone latest-five window)", () => {
  it("renders the load-earlier control and every message when over five", () => {
    const messages = Array.from({ length: 7 }, (_, index) =>
      message(index + 1),
    );
    const html = renderToStaticMarkup(
      createElement(CustomerThread, { messages }),
    );

    expect(html).toContain("data-load-earlier-replies");
    expect(html).toContain("Load earlier replies");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-revealed="false"');
    expect(html).toContain("nth-last-child(n+6)");
    // Server render keeps every entry in order; only the phone CSS
    // window hides the older ones until revealed.
    expect(html.match(/data-message-entry/g)).toHaveLength(7);
    expect(html.indexOf("Reply 1")).toBeLessThan(html.indexOf("Reply 7"));
  });

  it("renders no control at five or fewer messages", () => {
    const messages = Array.from({ length: 5 }, (_, index) =>
      message(index + 1),
    );
    const html = renderToStaticMarkup(
      createElement(CustomerThread, { messages }),
    );

    expect(html).not.toContain("data-load-earlier-replies");
    expect(html.match(/data-message-entry/g)).toHaveLength(5);
  });
});
