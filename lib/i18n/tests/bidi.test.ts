import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  AutoIsolate,
  BIDI_ISOLATE,
  LtrIsolate,
  bidiIsolatorsFor,
  identityIsolate,
  isolateAuto,
  isolateAutoOnRtl,
  isolateLtr,
  isolateLtrOnRtl,
  type IsolateText,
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

describe("rtl-aware isolates", () => {
  it("isolates only on RTL, leaving English byte-identical", () => {
    expect(isolateLtrOnRtl("TCK-123", false)).toBe("TCK-123");
    expect(isolateLtrOnRtl("TCK-123", true)).toBe(`${LRI}TCK-123${PDI}`);
    expect(isolateAutoOnRtl("مرحبا", false)).toBe("مرحبا");
    expect(isolateAutoOnRtl("مرحبا", true)).toBe(`${FSI}مرحبا${PDI}`);
  });

  it("builds the LTR and auto isolators for a direction", () => {
    const ltrIsolators: { ltr: IsolateText; auto: IsolateText } =
      bidiIsolatorsFor(false);
    expect(ltrIsolators.ltr("TCK-1")).toBe("TCK-1");
    expect(ltrIsolators.auto("مرحبا")).toBe("مرحبا");

    const rtlIsolators = bidiIsolatorsFor(true);
    expect(rtlIsolators.ltr("TCK-1")).toBe(`${LRI}TCK-1${PDI}`);
    expect(rtlIsolators.auto("مرحبا")).toBe(`${FSI}مرحبا${PDI}`);
  });

  it("exposes identity isolation and the isolate marker", () => {
    expect(identityIsolate("TCK-1")).toBe("TCK-1");
    expect(BIDI_ISOLATE).toBe("[unicode-bidi:isolate]");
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
