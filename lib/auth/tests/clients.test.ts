import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createBrowserClient: vi.fn(),
  createServerClient: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createBrowserClient: mocks.createBrowserClient,
  createServerClient: mocks.createServerClient,
}));

import { createBrowserSupabaseClient } from "@/lib/auth/browser";
import {
  createServerSupabaseClient,
  type ServerCookieStore,
} from "@/lib/auth/server";

const fakeClient = {
  auth: { getClaims: vi.fn(), getUser: vi.fn() },
};

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createBrowserClient.mockReturnValue(fakeClient);
  mocks.createServerClient.mockReturnValue(fakeClient);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Assigning `undefined` would leave the literal string "undefined"; a
  // variable that was originally unset has to be deleted instead.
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

describe("browser client factory", () => {
  it("creates a client from public environment values", () => {
    const client = createBrowserSupabaseClient();
    expect(typeof client.auth.getClaims).toBe("function");
  });

  it("requires the public URL", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(() => createBrowserSupabaseClient()).toThrow(
      "NEXT_PUBLIC_SUPABASE_URL is not set",
    );
  });

  it("sets non-secure session cookies outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    createBrowserSupabaseClient();
    expect(mocks.createBrowserClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      { cookieOptions: { secure: false } },
    );
  });

  it("sets secure session cookies in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    createBrowserSupabaseClient();
    expect(mocks.createBrowserClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      { cookieOptions: { secure: true } },
    );
  });
});

describe("server client factory", () => {
  it("wires the request cookie store into the Supabase client", () => {
    const store = {
      getAll: () => [],
      set: () => undefined,
    } as unknown as ServerCookieStore;

    const client = createServerSupabaseClient(store);
    expect(typeof client.auth.getUser).toBe("function");
    expect(typeof client.auth.getClaims).toBe("function");
  });

  it("requires the publishable key", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const store = {
      getAll: () => [],
      set: () => undefined,
    } as unknown as ServerCookieStore;

    expect(() => createServerSupabaseClient(store)).toThrow(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set",
    );
  });

  it("sets non-secure session cookies outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    const store = {
      getAll: () => [],
      set: () => undefined,
    } as unknown as ServerCookieStore;

    createServerSupabaseClient(store);

    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({ cookieOptions: { secure: false } }),
    );
  });

  it("sets secure session cookies in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const store = {
      getAll: () => [],
      set: () => undefined,
    } as unknown as ServerCookieStore;

    createServerSupabaseClient(store);

    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({ cookieOptions: { secure: true } }),
    );
  });
});
