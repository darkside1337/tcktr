import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/test/session/route";

const { signInWithPassword } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/lib/auth/server", () => ({
  createServerSupabaseClient: () => ({ auth: { signInWithPassword } }),
}));

const originalE2E = process.env.E2E_TEST_AUTH;
const originalSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/test/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  process.env.E2E_TEST_AUTH = "1";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
});

afterEach(() => {
  signInWithPassword.mockReset();
  vi.unstubAllEnvs();
  if (originalE2E === undefined) {
    delete process.env.E2E_TEST_AUTH;
  } else {
    process.env.E2E_TEST_AUTH = originalE2E;
  }
  if (originalSupabaseUrl === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
  }
});

describe("POST /api/test/session", () => {
  it("is not found on a production build when the test-auth flag is unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.E2E_TEST_AUTH;

    const response = await post({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(404);
  });

  // The e2e suite runs against `next build && next start`, so NODE_ENV is
  // "production" there: the explicit flag plus the loopback Supabase URL is
  // what keeps the route test-only, not NODE_ENV.
  it("signs in from a production build when the flag and a loopback URL are set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    signInWithPassword.mockResolvedValue({ error: null });

    const response = await post({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });
  });

  it("never leaks the Supabase sign-in error", async () => {
    signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials for e2e+run@example.test" },
    });

    const response = await post({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Could not create the test session.",
    });
  });

  it.each([
    "https://project-ref.supabase.co",
    "http://127.0.0.1.evil.test:54321",
    "not-a-url",
    "",
  ])("is not found when the Supabase URL is not loopback (%j)", async (url) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);

    const response = await post({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(404);
  });

  it("is not found when the Supabase URL is missing", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;

    const response = await post({
      email: "e2e+run@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(404);
  });

  it.each([
    "http://localhost:54321",
    "http://127.0.0.1:54321",
    "http://[::1]:54321",
  ])("accepts loopback Supabase URL %s", async (url) => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);

    const response = await post({
      email: "person@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(400);
  });

  it("rejects an address that is not an e2e address", async () => {
    const response = await post({
      email: "person@example.test",
      password: "correct-horse",
    });

    expect(response.status).toBe(400);
  });

  it("rejects an empty password", async () => {
    const response = await post({
      email: "e2e+run@example.test",
      password: "",
    });

    expect(response.status).toBe(400);
  });
});
