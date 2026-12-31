import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  logError: vi.fn(),
  getCurrentIdentity: vi.fn(),
  cacheStores: [] as Array<Map<string, Promise<unknown>>>,
  cookiePairs: [] as Array<{ name: string; value: string }>,
  cookieSet: vi.fn(),
}));

vi.mock("@/lib/observability/logger", () => ({
  logError: mocks.logError,
}));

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
  cookies: async () => ({
    getAll: () => mocks.cookiePairs,
    set: mocks.cookieSet,
  }),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getClaims: mocks.getClaims,
      getUser: mocks.getUser,
      signOut: mocks.signOut,
    },
  })),
}));

vi.mock("@/lib/auth/identity", () => ({
  getCurrentIdentity: mocks.getCurrentIdentity,
  isRealIdentity: (identity: { status?: string } | null) =>
    identity?.status === "real",
  isActiveDemoIdentity: (
    identity: {
      status?: string;
      assignmentId?: string | null;
      organizationId?: string | null;
      organizationSlug?: string | null;
      persona?: string | null;
      assignmentState?: string | null;
    } | null,
  ) =>
    identity?.status === "active_demo" &&
    typeof identity.assignmentId === "string" &&
    typeof identity.organizationId === "string" &&
    typeof identity.organizationSlug === "string" &&
    typeof identity.persona === "string" &&
    identity.assignmentState === "active",
}));

import { DEMO_AUTH_COOKIE, REAL_AUTH_COOKIE } from "@/lib/auth/cookies";
import { UnauthenticatedError } from "@/lib/observability/errors";
import {
  getDemoSession,
  getDemoVerifiedClaims,
  getRealSession,
  getVerifiedClaims,
  getVerifiedUser,
  requireDemoSession,
  requireRealSession,
  requireUser,
  signOutCurrentSession,
} from "@/lib/auth/server";

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

const REAL_IDENTITY = {
  status: "real",
  assignmentId: null,
  organizationId: null,
  organizationSlug: null,
  persona: null,
  assignmentState: null,
  idleExpiresAt: null,
  expiresAt: null,
};

const ACTIVE_DEMO_IDENTITY = {
  status: "active_demo",
  assignmentId: "8c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationId: "9c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationSlug: "harbour-supply",
  persona: "customer",
  assignmentState: "active",
  idleExpiresAt: "2030-01-01T00:00:00.000Z",
  expiresAt: "2030-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  for (const store of mocks.cacheStores) {
    store.clear();
  }
  mocks.cookiePairs = [{ name: REAL_AUTH_COOKIE, value: "real-cookie" }];
  mocks.getCurrentIdentity.mockResolvedValue(REAL_IDENTITY);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
});

afterEach(() => {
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

describe("real session context", () => {
  it("returns claims only for a classified real identity", async () => {
    const claims = { sub: "user-1", role: "agent", exp: 123 };
    mocks.getClaims.mockResolvedValue({ data: { claims }, error: null });

    const result = await getVerifiedClaims();

    expect(result).toEqual({
      sub: "user-1",
      claims: { sub: "user-1", role: "agent", exp: 123 },
    });
    expect(result?.claims).not.toBe(claims);
    expect(mocks.getCurrentIdentity).toHaveBeenCalledTimes(1);
  });

  it("rejects a real-named cookie whose identity resolves to demo/legacy", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "demo-user" } },
      error: null,
    });
    for (const status of [
      "active_demo",
      "legacy_demo",
      "provisioning_demo",
      "revoked_demo",
      "orphan_demo",
      "mismatch_demo",
    ]) {
      for (const store of mocks.cacheStores) store.clear();
      mocks.getCurrentIdentity.mockResolvedValue({
        ...REAL_IDENTITY,
        status,
      });
      await expect(getVerifiedClaims()).resolves.toBeNull();
      const session = await getRealSession();
      expect(session.status).toBe("rejected");
    }
  });

  it("returns null for missing, invalid or non-string claims", async () => {
    for (const value of [
      { data: null, error: { message: "bad JWT" } },
      { data: { claims: null }, error: null },
      { data: {}, error: null },
      { data: { claims: { role: "agent" } }, error: null },
      { data: { claims: { sub: "" } }, error: null },
      { data: { claims: { sub: 42 } }, error: null },
    ]) {
      for (const store of mocks.cacheStores) store.clear();
      mocks.getClaims.mockResolvedValue(value);
      await expect(getVerifiedClaims()).resolves.toBeNull();
    }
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
    for (const store of mocks.cacheStores) store.clear();
    await getVerifiedClaims();

    expect(mocks.getClaims).toHaveBeenCalledTimes(2);
  });

  it("ignores the demo cookie when only the real cookie authenticates", async () => {
    mocks.cookiePairs = [
      { name: REAL_AUTH_COOKIE, value: "real" },
      { name: DEMO_AUTH_COOKIE, value: "demo" },
    ];
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
    await expect(getVerifiedClaims()).resolves.toMatchObject({
      sub: "user-1",
    });
  });

  it("accepts a legacy default cookie only when classified real and migrates it", async () => {
    mocks.cookiePairs = [
      { name: "sb-127-auth-token", value: "legacy-real" },
      { name: "sb-127-auth-token.0", value: "chunk" },
    ];
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
    const session = await getRealSession();
    expect(session.status).toBe("real");
    expect(mocks.cookieSet).toHaveBeenCalledWith(
      REAL_AUTH_COOKIE,
      "legacy-real",
      expect.objectContaining({ path: "/" }),
    );
    expect(mocks.cookieSet).toHaveBeenCalledWith(
      `${REAL_AUTH_COOKIE}.0`,
      "chunk",
      expect.objectContaining({ path: "/" }),
    );
  });

  it("rejects a legacy demo cookie as real without migrating it", async () => {
    mocks.cookiePairs = [{ name: "sb-127-auth-token", value: "legacy-demo" }];
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "demo-user" } },
      error: null,
    });
    mocks.getCurrentIdentity.mockResolvedValue({
      ...REAL_IDENTITY,
      status: "legacy_demo",
    });
    const session = await getRealSession();
    expect(session.status).toBe("rejected");
    expect(mocks.cookieSet).not.toHaveBeenCalled();
    await expect(getVerifiedClaims()).resolves.toBeNull();
  });

  it("requireRealSession/requireUser throw for rejected identities", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "demo-user" } },
      error: null,
    });
    mocks.getCurrentIdentity.mockResolvedValue({
      ...REAL_IDENTITY,
      status: "legacy_demo",
    });
    await expect(requireRealSession()).rejects.toBeInstanceOf(
      UnauthenticatedError,
    );
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});

describe("getVerifiedUser", () => {
  it("returns the verified user for a real session", async () => {
    const user = { id: "user-1" };
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });
    await expect(getVerifiedUser()).resolves.toBe(user);
  });

  it("returns null when there is no verified user", async () => {
    mocks.getClaims.mockResolvedValue({ data: { claims: null }, error: null });
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: { message: "not signed in" },
    });
    await expect(getVerifiedUser()).resolves.toBeNull();
  });

  it("calls getUser once per request across repeated calls", async () => {
    const user = { id: "user-1" };
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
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
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });

    await getVerifiedUser();
    for (const store of mocks.cacheStores) store.clear();
    await getVerifiedUser();

    expect(mocks.getUser).toHaveBeenCalledTimes(2);
  });
});

describe("requireUser", () => {
  it("returns the verified user", async () => {
    const user = { id: "user-1" };
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
    mocks.getUser.mockResolvedValue({ data: { user }, error: null });
    await expect(requireUser()).resolves.toBe(user);
  });

  it("throws UnauthenticatedError when there is no verified user", async () => {
    mocks.getClaims.mockResolvedValue({ data: { claims: null }, error: null });
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: { message: "not signed in" },
    });
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthenticatedError);
    await expect(requireUser()).rejects.toThrow("Authentication required");
  });
});

describe("demo session context", () => {
  it("never falls back to the real cookie", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
    await expect(getDemoSession()).resolves.toEqual({
      status: "unauthenticated",
    });
    await expect(getDemoVerifiedClaims()).resolves.toBeNull();
    expect(mocks.getClaims).not.toHaveBeenCalled();
  });

  it("accepts only an active_demo identity on the demo-named cookie", async () => {
    mocks.cookiePairs = [
      { name: REAL_AUTH_COOKIE, value: "real" },
      { name: DEMO_AUTH_COOKIE, value: "demo" },
    ];
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "demo-user" } },
      error: null,
    });
    mocks.getCurrentIdentity.mockResolvedValue(ACTIVE_DEMO_IDENTITY);
    const session = await getDemoSession();
    expect(session.status).toBe("active");
    await expect(getDemoVerifiedClaims()).resolves.toMatchObject({
      sub: "demo-user",
    });
    await expect(requireDemoSession()).resolves.toMatchObject({
      status: "active",
    });
  });

  it("rejects provisioning/revoked/legacy/orphan/mismatch demo identities", async () => {
    mocks.cookiePairs = [{ name: DEMO_AUTH_COOKIE, value: "demo" }];
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "demo-user" } },
      error: null,
    });
    for (const status of [
      "provisioning_demo",
      "revoked_demo",
      "legacy_demo",
      "orphan_demo",
      "mismatch_demo",
      "real",
    ]) {
      for (const store of mocks.cacheStores) store.clear();
      mocks.getCurrentIdentity.mockResolvedValue({
        ...ACTIVE_DEMO_IDENTITY,
        status,
      });
      await expect(getDemoSession()).resolves.toMatchObject({
        status: status === "real" ? "rejected" : "rejected",
      });
      await expect(requireDemoSession()).rejects.toBeInstanceOf(
        UnauthenticatedError,
      );
    }
  });

  it("rejects active_demo identity with missing assignment fields", async () => {
    mocks.cookiePairs = [{ name: DEMO_AUTH_COOKIE, value: "demo" }];
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "demo-user" } },
      error: null,
    });
    mocks.getCurrentIdentity.mockResolvedValue({
      ...ACTIVE_DEMO_IDENTITY,
      assignmentId: null,
    });
    await expect(getDemoSession()).resolves.toMatchObject({
      status: "rejected",
    });
  });
});

describe("signOutCurrentSession", () => {
  it("logs a failed best-effort sign-out and still resolves", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1" } },
      error: null,
    });
    mocks.cookiePairs = [
      { name: REAL_AUTH_COOKIE, value: "real-cookie" },
      { name: `${REAL_AUTH_COOKIE}.0`, value: "real-chunk" },
      { name: "sb-127-auth-token", value: "legacy-real" },
      { name: "sb-127-auth-token.0", value: "legacy-chunk" },
      { name: DEMO_AUTH_COOKIE, value: "demo-cookie" },
    ];
    const failure = new Error("sign out unavailable");
    mocks.signOut.mockRejectedValueOnce(failure);

    await expect(signOutCurrentSession()).resolves.toBeUndefined();
    expect(mocks.logError).toHaveBeenCalledWith(
      "auth.session.sign_out.failed",
      failure,
    );
    const cleared = mocks.cookieSet.mock.calls.map(
      ([name, value, options]) => ({
        name,
        value,
        options,
      }),
    );
    const clearedNames = cleared.map((call) => call.name);
    expect(clearedNames).toContain(REAL_AUTH_COOKIE);
    expect(clearedNames).toContain(`${REAL_AUTH_COOKIE}.0`);
    expect(clearedNames).toContain(`${REAL_AUTH_COOKIE}-code-verifier`);
    expect(clearedNames).toContain("sb-127-auth-token");
    expect(clearedNames).toContain("sb-127-auth-token.0");
    expect(clearedNames).toContain("sb-127-auth-token-code-verifier");
    expect(clearedNames).not.toContain(DEMO_AUTH_COOKIE);
    for (const call of cleared) {
      expect(call.value).toBe("");
      expect(call.options.maxAge).toBe(0);
    }
  });
});
