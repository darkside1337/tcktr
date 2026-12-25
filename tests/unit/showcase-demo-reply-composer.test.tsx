import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DemoReplyComposer } from "@/components/showcase/demo-reply-composer";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");

describe("DemoReplyComposer", () => {
  it("renders the attachments-off helper, no attach control and a resolving error target", () => {
    const html = renderToStaticMarkup(<DemoReplyComposer />);

    expect(html).toContain("<form");
    expect(html).toContain(`aria-label="${en("Demo.composer.formLabel")}"`);
    expect(html).toContain(`for="tk-demo-reply-body"`);
    expect(html).toContain(">Reply</label>");
    expect(html).toContain('id="tk-demo-reply-body"');
    expect(html).toContain('placeholder="Write your message"');
    expect(html).toContain(`aria-describedby="tk-area-error"`);
    expect(html).toMatch(/<span id="tk-area-error" hidden="">/);
    expect(html).toContain("Attachments are off in the demo.");
    expect(html).not.toContain("<input");
    expect(html).not.toContain('type="file"');
    expect(html).not.toMatch(/attach file|add attachment|attachment-field/i);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(">Send reply</button>");
  });

  it("stacks the helper above a full-width Send reply on phone and keeps a desktop row", () => {
    const html = renderToStaticMarkup(<DemoReplyComposer />);

    expect(html).toContain(
      "flex flex-col items-stretch gap-2 md:flex-row md:items-center md:justify-between md:gap-4",
    );
    expect(html).toContain("w-full md:w-auto");
    expect(html).toContain("border-t border-border pt-4");
  });

  it("holds the field and Send reply while disabled", () => {
    const html = renderToStaticMarkup(<DemoReplyComposer disabled />);

    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/<textarea[^>]*disabled=""/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Send reply<\/button>/);
  });

  it("shows the error message in the same target when invalid and keeps the default value", () => {
    const html = renderToStaticMarkup(
      <DemoReplyComposer
        error="Write a reply before sending."
        defaultValue="Thanks, Jordan."
      />,
    );

    expect(html).toContain(
      '<span id="tk-area-error" role="alert" class="m-0 text-[13px] leading-5 text-error">Write a reply before sending.</span>',
    );
    expect(html).not.toContain('<span id="tk-area-error" hidden="">');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain(">Thanks, Jordan.</textarea>");
  });
});
