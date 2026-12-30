import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createBrowserClient: vi.fn(),
  createServerClient: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createBrowserClient: mocks.createBrowserClient,
  createServerClient: mocks.createServerClient,
}));

import { DEMO_AUTH_COOKIE, REAL_AUTH_COOKIE } from "@/lib/auth/cookies";

const fakeClient = {
  auth: { getClaims: vi.fn(), getUser: vi.fn() },
};

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

async function importBrowser() {
  vi.resetModules();
  return import("@/lib/auth/browser");
}

async function importServer() {
  vi.resetModules();
  return import("@/lib/auth/server");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createBrowserClient.mockImplementation(() => ({
    auth: { getClaims: vi.fn(), getUser: vi.fn() },
  }));
  mocks.createServerClient.mockReturnValue(fakeClient);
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

function storeWith(cookies: Array<{ name: string; value: string }>) {
  const set = vi.fn();
  return {
    getAll: () => cookies,
    set,
  };
}

describe("browser client factories", () => {
  it("creates independent stable real and demo instances with named cookies", async () => {
    const { getRealBrowserSupabaseClient, getDemoBrowserSupabaseClient } =
      await importBrowser();

    const real = getRealBrowserSupabaseClient();
    const realAgain = getRealBrowserSupabaseClient();
    const demo = getDemoBrowserSupabaseClient();
    const demoAgain = getDemoBrowserSupabaseClient();

    expect(real).toBe(realAgain);
    expect(demo).toBe(demoAgain);
    expect(real).not.toBe(demo);
    expect(mocks.createBrowserClient).toHaveBeenCalledTimes(2);
    expect(mocks.createBrowserClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: REAL_AUTH_COOKIE, secure: false },
        isSingleton: false,
      }),
    );
    expect(mocks.createBrowserClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: DEMO_AUTH_COOKIE, secure: false },
        isSingleton: false,
      }),
    );
  });

  it("requires the public URL", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const { createBrowserSupabaseClient } = await importBrowser();
    expect(() => createBrowserSupabaseClient()).toThrow(
      "NEXT_PUBLIC_SUPABASE_URL is not set",
    );
  });

  it("sets non-secure session cookies outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");
    const { createBrowserSupabaseClient } = await importBrowser();
    createBrowserSupabaseClient();
    expect(mocks.createBrowserClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: REAL_AUTH_COOKIE, secure: false },
      }),
    );
  });

  it("sets secure session cookies in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { createBrowserSupabaseClient } = await importBrowser();
    createBrowserSupabaseClient();
    expect(mocks.createBrowserClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: REAL_AUTH_COOKIE, secure: true },
      }),
    );
  });
});

describe("server client factories", () => {
  it("wires the request cookie store into the Supabase client", async () => {
    const { createRealServerSupabaseClient } = await importServer();
    const store = storeWith([]) as never;
    const client = createRealServerSupabaseClient(store);
    expect(typeof client.auth.getUser).toBe("function");
    expect(typeof client.auth.getClaims).toBe("function");
  });

  it("requires the publishable key", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const { createRealServerSupabaseClient } = await importServer();
    expect(() =>
      createRealServerSupabaseClient(storeWith([]) as never),
    ).toThrow("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set");
  });

  it("sets non-secure session cookies outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");
    const { createRealServerSupabaseClient } = await importServer();
    createRealServerSupabaseClient(storeWith([]) as never);
    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: REAL_AUTH_COOKIE, secure: false },
      }),
    );
  });

  it("sets secure session cookies in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { createRealServerSupabaseClient } = await importServer();
    createRealServerSupabaseClient(storeWith([]) as never);
    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: REAL_AUTH_COOKIE, secure: true },
      }),
    );
  });

  it("filters getAll/setAll to the exact mode cookie base and chunks", async () => {
    const { createRealServerSupabaseClient, createDemoServerSupabaseClient } =
      await importServer();
    const cookies = [
      { name: REAL_AUTH_COOKIE, value: "r" },
      { name: `${REAL_AUTH_COOKIE}.0`, value: "r0" },
      { name: `${REAL_AUTH_COOKIE}-code-verifier`, value: "rv" },
      { name: DEMO_AUTH_COOKIE, value: "d" },
      { name: `${DEMO_AUTH_COOKIE}.1`, value: "d1" },
      { name: "sb-127-auth-token", value: "legacy" },
    ];
    const store = storeWith(cookies);
    createRealServerSupabaseClient(store as never);
    const realOptions = mocks.createServerClient.mock.calls.at(-1)![2];
    expect(realOptions.cookies.getAll()).toEqual(cookies.slice(0, 3));
    realOptions.cookies.setAll([
      { name: REAL_AUTH_COOKIE, value: "new" },
      { name: `${REAL_AUTH_COOKIE}.0`, value: "new0" },
      { name: DEMO_AUTH_COOKIE, value: "should-not-write" },
      { name: "sb-127-auth-token", value: "should-not-write" },
    ]);
    expect(store.set).toHaveBeenCalledTimes(2);
    expect(store.set).toHaveBeenCalledWith(REAL_AUTH_COOKIE, "new", undefined);
    expect(store.set).toHaveBeenCalledWith(
      `${REAL_AUTH_COOKIE}.0`,
      "new0",
      undefined,
    );

    store.set.mockClear();
    createDemoServerSupabaseClient(store as never);
    const demoOptions = mocks.createServerClient.mock.calls.at(-1)![2];
    expect(demoOptions.cookies.getAll()).toEqual(cookies.slice(3, 5));
    expect(demoOptions.cookieOptions.name).toBe(DEMO_AUTH_COOKIE);
    demoOptions.cookies.setAll([
      { name: DEMO_AUTH_COOKIE, value: "newd" },
      { name: REAL_AUTH_COOKIE, value: "should-not-write" },
    ]);
    expect(store.set).toHaveBeenCalledTimes(1);
    expect(store.set).toHaveBeenCalledWith(DEMO_AUTH_COOKIE, "newd", undefined);
  });

  it("reads legacy cookies only through the legacy client and never writes them", async () => {
    const { createLegacyServerSupabaseClient } = await importServer();
    const cookies = [
      { name: "sb-127-auth-token", value: "legacy" },
      { name: "sb-127-auth-token.0", value: "chunk" },
      { name: REAL_AUTH_COOKIE, value: "real" },
    ];
    const store = storeWith(cookies);
    createLegacyServerSupabaseClient(store as never);
    const options = mocks.createServerClient.mock.calls.at(-1)![2];
    expect(options.cookieOptions).toEqual({ secure: false });
    expect(options.cookies.getAll()).toEqual(cookies.slice(0, 2));
    options.cookies.setAll([{ name: "sb-127-auth-token", value: "x" }]);
    expect(store.set).not.toHaveBeenCalled();
  });
});
