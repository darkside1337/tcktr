import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createIdempotencyKey } from "./idempotency-key";

const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function expectUuidV4(key: string) {
  expect(key).toMatch(uuidV4);
  expect(z.uuid().safeParse(key).success).toBe(true);
}

describe("createIdempotencyKey", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("uses crypto.randomUUID when available", () => {
    const randomUUID = vi.fn(() => "550e8400-e29b-41d4-a716-446655440000");
    vi.stubGlobal("crypto", { randomUUID });

    expect(createIdempotencyKey()).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(randomUUID).toHaveBeenCalledOnce();
  });

  it("falls back to crypto.getRandomValues when randomUUID is unavailable", () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = i;
      return bytes;
    });
    vi.stubGlobal("crypto", { getRandomValues });

    const key = createIdempotencyKey();

    expectUuidV4(key);
    expect(getRandomValues).toHaveBeenCalledOnce();
  });

  it("falls back to Math.random when crypto has no randomUUID or getRandomValues", () => {
    vi.stubGlobal("crypto", {});
    vi.spyOn(Math, "random").mockReturnValue(0.123456789);

    const key = createIdempotencyKey();

    expectUuidV4(key);
  });

  it("falls back to Math.random when crypto is undefined", () => {
    vi.stubGlobal("crypto", undefined);
    vi.spyOn(Math, "random").mockReturnValue(0.987654321);

    const key = createIdempotencyKey();

    expectUuidV4(key);
  });
});
