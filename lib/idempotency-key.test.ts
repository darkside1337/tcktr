import { afterEach, describe, expect, it, vi } from "vitest";
import { createIdempotencyKey } from "./idempotency-key";

describe("createIdempotencyKey", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses crypto.randomUUID when available", () => {
    const randomUUID = vi.fn(() => "uuid-1");
    vi.stubGlobal("crypto", { randomUUID });

    expect(createIdempotencyKey()).toBe("uuid-1");
    expect(randomUUID).toHaveBeenCalledOnce();
  });

  it("falls back when crypto.randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", {});

    const key = createIdempotencyKey();

    expect(typeof key).toBe("string");
    expect(key.length).toBeGreaterThan(0);
  });
});
