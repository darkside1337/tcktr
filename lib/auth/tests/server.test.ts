import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  logError: vi.fn(),
  cacheStores: [] as Array<Map<string, Promise<unknown>>>,
}));

vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));

// React's cache needs a server renderer, so mirror its request-local memo map.
// Clearing the stores in beforeEach starts a new request.
vi.mock("react", () => ({
  cache: (fn: (...args: unknown[]) => unknown) => {
    const store = new Map<string, Promise<unknown>>();
    mocks.cacheStores.push(store);
    return (...args: unknown[]) => {
      const key = JSON.stringify(args);
      if (!store.has(key)) {
        store.set(
          key,
          Promise.resolve().then(() => fn(...args)),
        );
      }
      return store.get(key);
    };
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: () => undefined }),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getClaims: mocks.getClaims,
      getUser: mocks.getUser,
      signOut: mocks.signOut,
    },
  }),
}));

import { UnauthenticatedError } from "@/lib/observability/errors";
import {
  getVerifiedClaims,
  getVerifiedUser,
  requireUser,
  signOutCurrentSession,
} from "@/lib/auth/server";

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

beforeEach(() => {
  vi.clearAllMocks();
  for (const store of mocks.cacheStores) {
    store.clear();
  }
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

describe("getVerifiedClaims", () => {
  it("returns the sub and a copy of the claims for a verified session", async () => {
    const claims = { sub: "user-1", role: "agent", exp: 123 };
    mocks.getClaims.mockResolvedValue({ data: { claims }, error: null });

    const result = await getVerifiedClaims();

    expect(result).toEqual({
      sub: "user-1",
      claims: { sub: "user-1", role: "agent", exp: 123 },
    });
    expect(result?.claims).not.toBe(claims);
  });

  it("returns null when the claims lookup errors with no data", async () => {
    mocks.getClaims.mockResolvedValue({
      data: null,
      error: { message: "bad JWT" },
    });

    await expect(getVerifiedClaims()).resolves.toBeNull();
  });

  it("returns null when claims are null", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: null },
      error: null,
    });

    await expect(getVerifiedClaims()).resolves.toBeNull();
  });

  it("returns null when claims are missing", async () => {
    mocks.getClaims.mockResolvedValue({ data: {}, error: null });

    await expect(getVerifiedClaims()).resolves.toBeNull();
  });

  it("returns null when sub is missing", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { role: "agent" } },
      error: null,
    });

    await expect(getVerifiedClaims()).resolves.toBeNull();
  });

  it("returns null when sub is empty", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "" } },
      error: null,
    });

    await expect(getVerifiedClaims()).resolves.toBeNull();
  });

  it("returns null when sub is not a string", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: 42 } },
      error: null,
    });

    await expect(getVerifiedClaims()).resolves.toBeNull();
  });

  it("calls getClaims once per request across repeated calls", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });

    const [first, second] = await Promise.all([
      getVerifiedClaims(),
      getVerifiedClaims(),
    ]);

    expect(first).toEqual({ sub: "user-1", claims: { sub: "user-1" } });
    expect(second).toEqual(first);
    expect(mocks.getClaims).toHaveBeenCalledTimes(1);
  });

  it("does not cache claims across requests", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });

    await getVerifiedClaims();
    for (const store of mocks.cacheStores) {
      store.clear();
    }
    await getVerifiedClaims();

    expect(mocks.getClaims).toHaveBeenCalledTimes(2);
  });
});

describe("getVerifiedUser", () => {
  it("returns the verified user", async () => {
    const user = { id: "user-1" };
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });

    await expect(getVerifiedUser()).resolves.toBe(user);
  });

  it("returns null when there is no verified user", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: { message: "not signed in" },
    });

    await expect(getVerifiedUser()).resolves.toBeNull();
  });

  it("calls getUser once per request across repeated calls", async () => {
    const user = { id: "user-1" };
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });

    const [first, second] = await Promise.all([
      getVerifiedUser(),
      getVerifiedUser(),
    ]);

    expect(first).toBe(user);
    expect(second).toBe(user);
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
  });

  it("does not cache the user across requests", async () => {
    const user = { id: "user-1" };
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });

    await getVerifiedUser();
    for (const store of mocks.cacheStores) {
      store.clear();
    }
    await getVerifiedUser();

    expect(mocks.getUser).toHaveBeenCalledTimes(2);
  });
});

describe("requireUser", () => {
  it("returns the verified user", async () => {
    const user = { id: "user-1" };
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });

    await expect(requireUser()).resolves.toBe(user);
  });

  it("throws UnauthenticatedError when there is no verified user", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: { message: "not signed in" },
    });

    await expect(requireUser()).rejects.toBeInstanceOf(UnauthenticatedError);
    await expect(requireUser()).rejects.toThrow("Authentication required");
  });
});

describe("signOutCurrentSession", () => {
  it("logs a failed best-effort sign-out and still resolves", async () => {
    const failure = new Error("sign out unavailable");
    mocks.signOut.mockRejectedValueOnce(failure);

    await expect(signOutCurrentSession()).resolves.toBeUndefined();
    expect(mocks.logError).toHaveBeenCalledWith(
      "auth.session.sign_out.failed",
      failure,
    );
  });
});
