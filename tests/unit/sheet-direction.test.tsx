import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The real Dialog portal renders nothing during SSR, so the Sheet wrapper is
// exercised against passthrough parts: the contract under test is the side
// vocabulary and the logical edge classes, not Base UI's positioning.
vi.mock("@base-ui/react/dialog", async () => {
  const React = await import("react");

  type MockProps = {
    children?: ReactNode;
    render?: ReactElement;
    [key: string]: unknown;
  };

  const part = (tag: string) =>
    function MockPart({ children, render, ...props }: MockProps) {
      if (render) return React.cloneElement(render, undefined, children);
      return React.createElement(tag, props, children);
    };

  return {
    Dialog: {
      Root: part("div"),
      Trigger: part("button"),
      Close: part("button"),
      Portal: part("div"),
      Backdrop: part("div"),
      Popup: part("div"),
      Title: part("h2"),
      Description: part("p"),
    },
  };
});

import { SheetContent } from "@/components/ui/sheet";

type SheetSide = "top" | "bottom" | "inline-start" | "inline-end";

function renderSheet(side?: SheetSide) {
  return renderToStaticMarkup(
    <SheetContent side={side} closeLabel="Close">
      Sheet body
    </SheetContent>,
  );
}

describe("SheetContent logical sides", () => {
  it("defaults to the inline end edge", () => {
    const html = renderSheet();

    expect(html).toContain('data-side="inline-end"');
    expect(html).toContain("data-[side=inline-end]:end-0");
    expect(html).not.toContain("data-[side=right]");
  });

  it("anchors inline-start to the start edge", () => {
    const html = renderSheet("inline-start");

    expect(html).toContain('data-side="inline-start"');
    expect(html).toContain("data-[side=inline-start]:start-0");
    expect(html).not.toContain("data-[side=left]");
  });

  it("keeps top and bottom on the block edges", () => {
    expect(renderSheet("top")).toContain("data-[side=top]:top-0");
    expect(renderSheet("bottom")).toContain("data-[side=bottom]:bottom-0");
  });

  it("places the close button at the logical end", () => {
    const html = renderSheet("inline-end");

    expect(html).toContain("end-4");
    expect(html).not.toContain("right-4");
  });

  it("renders the caller's close label, not an English default", () => {
    expect(renderSheet()).toContain(">Close<");
    expect(
      renderToStaticMarkup(
        <SheetContent closeLabel="إغلاق">Sheet body</SheetContent>,
      ),
    ).toContain(">إغلاق<");
  });

  it("renders no close label when the close button is hidden", () => {
    const html = renderToStaticMarkup(
      <SheetContent showCloseButton={false}>Sheet body</SheetContent>,
    );

    expect(html).not.toContain("sr-only");
  });
});
