import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  AutoIsolate,
  LtrIsolate,
  isolateAuto,
  isolateLtr,
} from "@/lib/i18n/bidi";

const LRI = "\u2066";
const RLI = "\u2067";
const FSI = "\u2068";
const PDI = "\u2069";

describe("isolateLtr", () => {
  it("wraps a Latin token in LTR isolate characters", () => {
    expect(isolateLtr("TCK-123")).toBe(`${LRI}TCK-123${PDI}`);
  });

  it("keeps a Latin token readable inside an Arabic sentence", () => {
    const sentence = `مرحبًا ${isolateLtr("support@tcktr.example")} شكرًا`;
    expect(sentence).toContain(`${LRI}support@tcktr.example${PDI}`);
    expect(sentence.startsWith("مرحبًا")).toBe(true);
    expect(sentence.endsWith("شكرًا")).toBe(true);
  });
});

describe("isolateAuto", () => {
  it("wraps user text in first-strong isolate characters", () => {
    expect(isolateAuto("مرحبا TCK-1")).toBe(`${FSI}مرحبا TCK-1${PDI}`);
  });

  it("uses the first-strong isolate, not the RTL isolate", () => {
    expect(isolateAuto("hello")).not.toContain(RLI);
  });
});

describe("isolation components", () => {
  it("renders a Latin token as bdi dir=ltr", () => {
    const html = renderToStaticMarkup(
      createElement(LtrIsolate, null, "TCK-123"),
    );
    expect(html).toBe('<bdi dir="ltr">TCK-123</bdi>');
  });

  it("renders user text as bdi dir=auto", () => {
    const html = renderToStaticMarkup(
      createElement(AutoIsolate, null, "طلب العميل"),
    );
    expect(html).toBe('<bdi dir="auto">طلب العميل</bdi>');
  });
});
