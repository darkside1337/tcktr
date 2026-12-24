import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  signInWithPassword: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

vi.mock("@/lib/auth/server", () => ({
  createServerSupabaseClient: mocks.createServerSupabaseClient,
}));

import { POST } from "@/app/api/test/session/route";

const ORIGINAL_ENV = { ...process.env };

function post(body: unknown, init?: { raw?: string }) {
  return POST(
    new Request("http://localhost/api/test/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: init?.raw ?? JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  process.env.E2E_TEST_AUTH = "1";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  mocks.cookies.mockResolvedValue({ getAll: () => [] });
  mocks.createServerSupabaseClient.mockReturnValue({
    auth: { signInWithPassword: mocks.signInWithPassword },
  });
  mocks.signInWithPassword.mockResolvedValue({ error: null });
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("POST /api/test/session", () => {
  it("returns 400 for invalid JSON and keeps no-store", async () => {
    const response = await post(null, { raw: "{" });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid request" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 401 for an auth error and keeps no-store", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials" },
    });

    const response = await post({
      email: "e2e+alice@example.test",
      password: "password-123",
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Could not create the test session.",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns a generic no-store 500 when an unexpected error is thrown", async () => {
    mocks.cookies.mockRejectedValue(new Error("cookies failed"));

    const response = await post({
      email: "e2e+alice@example.test",
      password: "password-123",
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
