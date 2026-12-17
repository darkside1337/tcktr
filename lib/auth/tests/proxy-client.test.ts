import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

import { proxy } from "../../../proxy";

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createServerClient.mockReturnValue({
    auth: { getClaims: vi.fn().mockResolvedValue({ data: { claims: null } }) },
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries({
    NEXT_PUBLIC_SUPABASE_URL: env.url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.key,
  })) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

describe("proxy Supabase client", () => {
  it("sets non-secure session cookies outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");

    await proxy(new NextRequest("http://localhost/o/acme/tickets"));

    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({ cookieOptions: { secure: false } }),
    );
  });

  it("sets secure session cookies in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await proxy(new NextRequest("http://localhost/o/acme/tickets"));

    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({ cookieOptions: { secure: true } }),
    );
  });
});
