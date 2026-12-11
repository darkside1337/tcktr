import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBrowserSupabaseClient } from "../browser";
import { createServerSupabaseClient, type ServerCookieStore } from "../server";

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
});

afterEach(() => {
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
});
