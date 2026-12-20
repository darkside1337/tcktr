import { describe, expect, it } from "vitest";
import { nextReplyTab } from "@/features/conversations/components/reply-composer";

describe("reply composer tab keyboard navigation", () => {
  it("moves with the arrow keys in reading order in LTR", () => {
    expect(nextReplyTab("ArrowRight", "public", "ltr")).toBe("internal");
    expect(nextReplyTab("ArrowRight", "internal", "ltr")).toBe("public");
    expect(nextReplyTab("ArrowLeft", "internal", "ltr")).toBe("public");
    expect(nextReplyTab("ArrowLeft", "public", "ltr")).toBe("internal");
  });

  it("swaps the arrow keys in RTL so the visual direction still moves forward", () => {
    expect(nextReplyTab("ArrowLeft", "public", "rtl")).toBe("internal");
    expect(nextReplyTab("ArrowLeft", "internal", "rtl")).toBe("public");
    expect(nextReplyTab("ArrowRight", "internal", "rtl")).toBe("public");
    expect(nextReplyTab("ArrowRight", "public", "rtl")).toBe("internal");
  });

  it("jumps to the ends with Home and End regardless of direction", () => {
    expect(nextReplyTab("Home", "internal", "rtl")).toBe("public");
    expect(nextReplyTab("End", "public", "rtl")).toBe("internal");
    expect(nextReplyTab("Home", "internal", "ltr")).toBe("public");
    expect(nextReplyTab("End", "public", "ltr")).toBe("internal");
  });

  it("ignores keys that do not move between tabs", () => {
    expect(nextReplyTab("ArrowDown", "public", "ltr")).toBeNull();
    expect(nextReplyTab("Enter", "internal", "rtl")).toBeNull();
  });
});
