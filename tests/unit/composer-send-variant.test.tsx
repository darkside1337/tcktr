import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReplyComposer } from "@/features/conversations/components/reply-composer";
import { ReplyComposerLive } from "@/features/conversations/components/reply-composer-live";
import { RequestComposer } from "@/features/tickets/components/request-composer";
import { RequestComposerLive } from "@/features/tickets/components/request-composer-live";

function sendButton(html: string): string {
  return (
    /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? ""
  );
}

function expectPrimary(html: string) {
  const send = sendButton(html);
  expect(send).toContain("bg-primary");
  expect(send).not.toContain("bg-secondary");
}

function expectSecondary(html: string) {
  const send = sendButton(html);
  expect(send).toContain("bg-secondary");
  expect(send).toContain("text-secondary-foreground");
  expect(send).not.toContain("bg-primary");
}

function expectHeld(html: string) {
  const send = sendButton(html);
  expect(send).toContain('disabled=""');
  expect(send).toContain("text-muted-foreground");
  expect(send).toContain("border-input");
  expect(send).toContain("disabled:bg-transparent");
  expect(send).not.toContain("bg-primary");
  expect(send).not.toContain("bg-secondary");
}

describe("composer sendVariant", () => {
  it("renders ReplyComposer primary by default, secondary when asked, and held unchanged", () => {
    expectPrimary(renderToStaticMarkup(createElement(ReplyComposer)));
    expectSecondary(
      renderToStaticMarkup(
        createElement(ReplyComposer, { sendVariant: "secondary" }),
      ),
    );
    expectHeld(
      renderToStaticMarkup(createElement(ReplyComposer, { held: true })),
    );
    expectHeld(
      renderToStaticMarkup(
        createElement(ReplyComposer, { held: true, sendVariant: "secondary" }),
      ),
    );
  });

  it("renders RequestComposer primary by default, secondary when asked, and held unchanged", () => {
    expectPrimary(renderToStaticMarkup(createElement(RequestComposer)));
    expectSecondary(
      renderToStaticMarkup(
        createElement(RequestComposer, { sendVariant: "secondary" }),
      ),
    );
    expectHeld(
      renderToStaticMarkup(createElement(RequestComposer, { held: true })),
    );
    expectHeld(
      renderToStaticMarkup(
        createElement(RequestComposer, {
          held: true,
          sendVariant: "secondary",
        }),
      ),
    );
  });

  it("forwards sendVariant through ReplyComposerLive", () => {
    const props = {
      orgSlug: "northwind",
      ticketId: "ticket-1",
      viewerId: "viewer-1",
      version: 1,
      reviewHref: "/o/northwind/tickets/1",
      initialIdempotencyKeys: { public: "k1", internal: "k2" },
    };
    expectPrimary(
      renderToStaticMarkup(createElement(ReplyComposerLive, props)),
    );
    expectSecondary(
      renderToStaticMarkup(
        createElement(ReplyComposerLive, {
          ...props,
          sendVariant: "secondary",
        }),
      ),
    );
  });

  it("forwards sendVariant through RequestComposerLive", () => {
    const props = {
      orgSlug: "northwind",
      ticketId: "ticket-1",
      viewerId: "viewer-1",
      version: 1,
      reviewHref: "/o/northwind/tickets/1",
      initialIdempotencyKey: "k1",
    };
    expectPrimary(
      renderToStaticMarkup(createElement(RequestComposerLive, props)),
    );
    expectSecondary(
      renderToStaticMarkup(
        createElement(RequestComposerLive, {
          ...props,
          sendVariant: "secondary",
        }),
      ),
    );
  });
});
