import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReplyComposer } from "@/features/conversations/components/reply-composer";
import { ReplyComposerLive } from "@/features/conversations/components/reply-composer-live";
import { RequestComposer } from "@/features/tickets/components/request-composer";
import { RequestComposerLive } from "@/features/tickets/components/request-composer-live";
import { CreateTicketForm } from "@/features/tickets/components/create-ticket-form";

const OFF_LABEL = "Attachments are off in the demo.";

describe("attachments-off composers", () => {
  it("omits the reply attach control and shows the helper label", () => {
    const normal = renderToStaticMarkup(createElement(ReplyComposer));
    expect(normal).toContain('type="file"');
    expect(normal).toContain("Attach file");

    const off = renderToStaticMarkup(
      createElement(ReplyComposer, {
        attachmentsOff: true,
        attachmentsOffLabel: OFF_LABEL,
      }),
    );
    expect(off).not.toContain('type="file"');
    expect(off).not.toContain('data-attachment-field="true"');
    expect(off).not.toContain("Attach file");
    expect(off).toContain("data-attachments-off");
    expect(off).toContain(OFF_LABEL);
  });

  it("omits the request attach control and shows the helper label", () => {
    const normal = renderToStaticMarkup(createElement(RequestComposer));
    expect(normal).toContain('type="file"');
    expect(normal).toContain("Add attachment");

    const off = renderToStaticMarkup(
      createElement(RequestComposer, {
        attachmentsOff: true,
        attachmentsOffLabel: OFF_LABEL,
      }),
    );
    expect(off).not.toContain('type="file"');
    expect(off).not.toContain('data-attachment-field="true"');
    expect(off).not.toContain("Add attachment");
    expect(off).toContain("data-attachments-off");
    expect(off).toContain(OFF_LABEL);
  });

  it("omits the create-ticket dropzone and shows the helper label", () => {
    const props = {
      organizationSlug: "northwind",
      idempotencyKey: "key-1",
      viewerId: "viewer-1",
    };
    const normal = renderToStaticMarkup(createElement(CreateTicketForm, props));
    expect(normal).toContain('type="file"');
    expect(normal).toContain("data-attachment-dropzone");

    const off = renderToStaticMarkup(
      createElement(CreateTicketForm, {
        ...props,
        attachmentsOff: true,
        attachmentsOffLabel: OFF_LABEL,
      }),
    );
    expect(off).not.toContain('type="file"');
    expect(off).not.toContain('data-attachment-field="true"');
    expect(off).not.toContain("data-attachment-dropzone");
    expect(off).toContain("data-attachments-off");
    expect(off).toContain(OFF_LABEL);
  });

  it("sizes Send reply and staff tabs to 44px at 900px and below", () => {
    const reply = renderToStaticMarkup(createElement(ReplyComposer));
    const replySend = /<button[^>]*type="submit"[^>]*>/.exec(reply)?.[0] ?? "";
    expect(replySend).toContain("[@media(max-width:900px)]:h-11");
    expect(replySend).toContain("max-sm:w-full");
    const tabs = reply.match(/<button[^>]*role="tab"[^>]*>/g) ?? [];
    expect(tabs).toHaveLength(2);
    for (const tab of tabs) {
      expect(tab).toContain("[@media(max-width:900px)]:h-11");
      expect(tab).toContain("h-9");
    }

    const request = renderToStaticMarkup(createElement(RequestComposer));
    const requestSend =
      /<button[^>]*type="submit"[^>]*>/.exec(request)?.[0] ?? "";
    expect(requestSend).toContain("[@media(max-width:900px)]:h-11");
    expect(requestSend).toContain("max-sm:w-full");
  });

  it("passes the off state through the live reply wrapper", () => {
    const props = {
      orgSlug: "northwind",
      ticketId: "ticket-1",
      viewerId: "viewer-1",
      version: 1,
      reviewHref: "/o/northwind/tickets/1",
      initialIdempotencyKeys: { public: "k1", internal: "k2" },
    };
    const normal = renderToStaticMarkup(
      createElement(ReplyComposerLive, props),
    );
    expect(normal).toContain('type="file"');

    const off = renderToStaticMarkup(
      createElement(ReplyComposerLive, {
        ...props,
        attachmentsOff: true,
        attachmentsOffLabel: OFF_LABEL,
      }),
    );
    expect(off).not.toContain('type="file"');
    expect(off).not.toContain('data-attachment-field="true"');
    expect(off).toContain(OFF_LABEL);
  });

  it("passes the off state through the live request wrapper", () => {
    const props = {
      orgSlug: "northwind",
      ticketId: "ticket-1",
      viewerId: "viewer-1",
      version: 1,
      reviewHref: "/o/northwind/tickets/1",
      initialIdempotencyKey: "k1",
    };
    const normal = renderToStaticMarkup(
      createElement(RequestComposerLive, props),
    );
    expect(normal).toContain('type="file"');

    const off = renderToStaticMarkup(
      createElement(RequestComposerLive, {
        ...props,
        attachmentsOff: true,
        attachmentsOffLabel: OFF_LABEL,
      }),
    );
    expect(off).not.toContain('type="file"');
    expect(off).not.toContain('data-attachment-field="true"');
    expect(off).toContain(OFF_LABEL);
  });
});
