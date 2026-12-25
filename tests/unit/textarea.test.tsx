import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Textarea } from "@/components/ui/textarea";

describe("Textarea describedby pairing", () => {
  it("renders no dangling aria-describedby on a valid field", () => {
    const html = renderToStaticMarkup(
      createElement(Textarea, { name: "body", placeholder: "Write a reply" }),
    );

    expect(html).toContain("<textarea");
    expect(html).toContain('data-slot="textarea"');
    expect(html).not.toContain("aria-describedby");
  });

  it("forwards the caller's describedby and matching error node together", () => {
    const html = renderToStaticMarkup(
      createElement(
        "div",
        null,
        createElement(Textarea, {
          name: "body",
          "aria-invalid": true,
          "aria-describedby": "reply-body-error",
        }),
        createElement("p", { id: "reply-body-error" }, "Enter a reply"),
      ),
    );

    expect(html).toContain('aria-describedby="reply-body-error"');
    expect(html).toContain('id="reply-body-error"');
    expect(html).toContain('aria-invalid="true"');
  });

  it("keeps textarea a plain prop spread with no injected error attributes", () => {
    const html = renderToStaticMarkup(
      createElement(Textarea, { id: "body", rows: 4, disabled: true }),
    );

    expect(html).toContain('id="body"');
    expect(html).toContain('rows="4"');
    expect(html).toMatch(/<textarea[^>]*\sdisabled=""/);
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toMatch(/\saria-invalid=/);
  });
});
