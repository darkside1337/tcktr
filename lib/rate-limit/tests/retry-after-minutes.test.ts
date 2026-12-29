import { describe, expect, it } from "vitest";
import { retryAfterMinutes } from "@/lib/rate-limit";

describe("retryAfterMinutes", () => {
  it("rounds up to whole minutes and never below one", () => {
    expect(retryAfterMinutes(-5)).toBe(1);
    expect(retryAfterMinutes(0)).toBe(1);
    expect(retryAfterMinutes(60)).toBe(1);
    expect(retryAfterMinutes(61)).toBe(2);
    expect(retryAfterMinutes(120)).toBe(2);
    expect(retryAfterMinutes(3600)).toBe(60);
  });
});
