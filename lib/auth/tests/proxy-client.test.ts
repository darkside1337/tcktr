import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  classifyIdentity: vi.fn(),
  clientNames: [] as string[],
  claimsByClient: new Map<string, unknown>(),
  refreshByClient: new Map<
    string,
    {
      cookies: Array<{ name: string; value: string; options?: unknown }>;
      headers?: Record<string, string>;
    }
  >(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

vi.mock("@/lib/auth/identity", () => ({
  classifyCurrentIdentity: mocks.classifyIdentity,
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
import { proxy } from "@/proxy";

const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};
const originalDemoEnabled = process.env.DEMO_ENABLED;

const ACTIVE_DEMO_IDENTITY = {
  status: "active_demo",
  assignmentId: "8c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationId: "9c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationSlug: "harbour-supply",
  persona: "customer",
  assignmentState: "active",
  idleExpiresAt: "2026-12-25T22:00:00.000Z",
  expiresAt: "2026-12-25T23:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.clientNames = [];
  mocks.claimsByClient = new Map();
  mocks.refreshByClient = new Map();
  mocks.classifyIdentity.mockResolvedValue({
    status: "real",
    assignmentId: null,
    organizationId: null,
    organizationSlug: null,
    persona: null,
    assignmentState: null,
    idleExpiresAt: null,
    expiresAt: null,
  });
  mocks.createServerClient.mockImplementation((_url, _key, options) => {
    const name: string = options?.cookieOptions?.name ?? "legacy";
    mocks.clientNames.push(name);
    return {
      auth: {
        getClaims: vi.fn().mockImplementation(async () => {
          const refresh = mocks.refreshByClient.get(name);
          if (refresh) {
            options.cookies.setAll(refresh.cookies, refresh.headers);
          }
          return {
            data: { claims: mocks.claimsByClient.get(name) ?? null },
            error: null,
          };
        }),
      },
    };
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  process.env.DEMO_ENABLED = "1";
});

afterEach(() => {
  vi.unstubAllEnvs();
  if (originalDemoEnabled === undefined) {
    delete process.env.DEMO_ENABLED;
  } else {
    process.env.DEMO_ENABLED = originalDemoEnabled;
  }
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

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function setCookies(response: Response): string {
  return response.headers.getSetCookie().join("\n");
}

describe("proxy request correlation id", () => {
  it("generates a fresh id, overwrites inbound ids, and returns it on the response", async () => {
    const first = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { "x-request-id": "caller-injected-id" },
    });
    const second = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { "x-request-id": "caller-injected-id" },
    });

    const firstResponse = await proxy(first);
    const secondResponse = await proxy(second);

    const firstId = firstResponse.headers.get("x-request-id");
    const secondId = secondResponse.headers.get("x-request-id");
    expect(firstId).toMatch(UUID_PATTERN);
    expect(secondId).toMatch(UUID_PATTERN);
    expect(firstId).not.toBe("caller-injected-id");
    expect(firstId).not.toBe(secondId);
    expect(first.headers.get("x-request-id")).toBe(firstId);
    expect(second.headers.get("x-request-id")).toBe(secondId);
  });

  it("keeps the request id on the early non-refresh pass", async () => {
    const request = new NextRequest("http://localhost/_next/static/chunk.js", {
      headers: { "x-request-id": "caller-injected-id" },
    });

    const response = await proxy(request);

    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID_PATTERN);
    expect(requestId).not.toBe("caller-injected-id");
    expect(request.headers.get("x-request-id")).toBe(requestId);
    expect(mocks.createServerClient).not.toHaveBeenCalled();
  });

  it("keeps the request id on the invite redirect branch and uses the real cookie only", async () => {
    const request = new NextRequest(
      `http://localhost/invite/${"a".repeat(43)}`,
      { headers: { "x-request-id": "caller-injected-id" } },
    );

    const response = await proxy(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login");
    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID_PATTERN);
    expect(requestId).not.toBe("caller-injected-id");
    expect(request.headers.get("x-request-id")).toBe(requestId);
    expect(mocks.clientNames).toEqual([REAL_AUTH_COOKIE]);
  });

  it("keeps the request id when cookie refresh replaces the response", async () => {
    mocks.claimsByClient.set(REAL_AUTH_COOKIE, { sub: "user-1" });
    mocks.refreshByClient.set(REAL_AUTH_COOKIE, {
      cookies: [
        {
          name: REAL_AUTH_COOKIE,
          value: "session",
          options: { path: "/", httpOnly: true },
        },
        {
          name: DEMO_AUTH_COOKIE,
          value: "should-be-filtered",
          options: { path: "/", httpOnly: false },
        },
      ],
      headers: { "Cache-Control": "private, no-store" },
    });
    const request = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { "x-request-id": "caller-injected-id" },
    });

    const response = await proxy(request);

    const requestId = response.headers.get("x-request-id");
    expect(requestId).toMatch(UUID_PATTERN);
    expect(requestId).not.toBe("caller-injected-id");
    expect(request.headers.get("x-request-id")).toBe(requestId);
    expect(setCookies(response)).toContain(`${REAL_AUTH_COOKIE}=session`);
    expect(setCookies(response)).not.toContain(`${DEMO_AUTH_COOKIE}=`);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});

describe("proxy namespace refresh isolation", () => {
  it("sets named non-secure real cookie options outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");
    await proxy(new NextRequest("http://localhost/o/acme/tickets"));
    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: REAL_AUTH_COOKIE, secure: false },
      }),
    );
  });

  it("sets named secure real cookie options in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await proxy(new NextRequest("http://localhost/o/acme/tickets"));
    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "http://127.0.0.1:54321",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: { name: REAL_AUTH_COOKIE, secure: true },
      }),
    );
  });

  it("real routes refresh only the named real client and filter getAll to real cookies", async () => {
    const request = new NextRequest("http://localhost/o/acme/tickets", {
      headers: {
        cookie: `${REAL_AUTH_COOKIE}=real; ${REAL_AUTH_COOKIE}.0=real0; ${DEMO_AUTH_COOKIE}=demo; sb-127-auth-token=legacy`,
      },
    });
    await proxy(request);
    expect(mocks.clientNames).toContain(REAL_AUTH_COOKIE);
    expect(mocks.clientNames).not.toContain(DEMO_AUTH_COOKIE);
    const options = mocks.createServerClient.mock.calls.find(
      ([, , opts]) => opts.cookieOptions?.name === REAL_AUTH_COOKIE,
    )![2];
    expect(options.cookies.getAll()).toEqual([
      { name: REAL_AUTH_COOKIE, value: "real" },
      { name: `${REAL_AUTH_COOKIE}.0`, value: "real0" },
    ]);
  });

  it("demo routes refresh only the named demo client and never the real cookie", async () => {
    mocks.classifyIdentity.mockResolvedValue(ACTIVE_DEMO_IDENTITY);
    mocks.claimsByClient.set(DEMO_AUTH_COOKIE, { sub: "demo-user" });
    const request = new NextRequest("http://localhost/demo/o/harbour-supply", {
      headers: {
        cookie: `${REAL_AUTH_COOKIE}=real; ${DEMO_AUTH_COOKIE}=demo; ${DEMO_AUTH_COOKIE}.1=demo1; sb-127-auth-token=legacy`,
      },
    });
    await proxy(request);
    expect(mocks.clientNames).toContain(DEMO_AUTH_COOKIE);
    expect(mocks.clientNames).not.toContain(REAL_AUTH_COOKIE);
    const options = mocks.createServerClient.mock.calls.find(
      ([, , opts]) => opts.cookieOptions?.name === DEMO_AUTH_COOKIE,
    )![2];
    expect(options.cookieOptions).toEqual({
      name: DEMO_AUTH_COOKIE,
      secure: false,
    });
    expect(options.cookies.getAll()).toEqual([
      { name: DEMO_AUTH_COOKIE, value: "demo" },
      { name: `${DEMO_AUTH_COOKIE}.1`, value: "demo1" },
    ]);
  });

  it("demo routes skip refreshed real cookies and never fall back to them", async () => {
    mocks.claimsByClient.set(REAL_AUTH_COOKIE, { sub: "real-user" });
    mocks.claimsByClient.set(DEMO_AUTH_COOKIE, null);
    mocks.refreshByClient.set(REAL_AUTH_COOKIE, {
      cookies: [{ name: REAL_AUTH_COOKIE, value: "real-refreshed" }],
    });
    const request = new NextRequest("http://localhost/demo", {
      headers: { cookie: `${REAL_AUTH_COOKIE}=real` },
    });
    const response = await proxy(request);
    expect(mocks.clientNames).toEqual([DEMO_AUTH_COOKIE]);
    expect(setCookies(response)).not.toContain(`${REAL_AUTH_COOKIE}=`);
  });

  it("skips session refresh entirely for /api/cron/* service routes", async () => {
    const request = new NextRequest("http://localhost/api/cron/demo", {
      headers: {
        cookie: `${REAL_AUTH_COOKIE}=real; ${DEMO_AUTH_COOKIE}=demo; sb-127-auth-token=legacy`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    expect(mocks.createServerClient).not.toHaveBeenCalled();
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("keeps refreshed real and demo cookies isolated across namespaces", async () => {
    mocks.claimsByClient.set(REAL_AUTH_COOKIE, { sub: "real-user" });
    mocks.claimsByClient.set(DEMO_AUTH_COOKIE, { sub: "demo-user" });
    mocks.refreshByClient.set(REAL_AUTH_COOKIE, {
      cookies: [{ name: `${REAL_AUTH_COOKIE}.0`, value: "real-chunk" }],
    });
    mocks.refreshByClient.set(DEMO_AUTH_COOKIE, {
      cookies: [{ name: `${DEMO_AUTH_COOKIE}.0`, value: "demo-chunk" }],
    });

    const realResponse = await proxy(
      new NextRequest("http://localhost/api/notifications", {
        headers: {
          cookie: `${REAL_AUTH_COOKIE}=real; ${DEMO_AUTH_COOKIE}=demo`,
        },
      }),
    );
    expect(setCookies(realResponse)).toContain(
      `${REAL_AUTH_COOKIE}.0=real-chunk`,
    );
    expect(setCookies(realResponse)).not.toContain(DEMO_AUTH_COOKIE);

    mocks.clientNames = [];
    mocks.classifyIdentity.mockResolvedValue(ACTIVE_DEMO_IDENTITY);
    const demoResponse = await proxy(
      new NextRequest("http://localhost/demo/o/harbour-supply", {
        headers: {
          cookie: `${REAL_AUTH_COOKIE}=real; ${DEMO_AUTH_COOKIE}=demo`,
        },
      }),
    );
    expect(setCookies(demoResponse)).toContain(
      `${DEMO_AUTH_COOKIE}.0=demo-chunk`,
    );
    expect(setCookies(demoResponse)).not.toContain(REAL_AUTH_COOKIE);
  });
});

describe("proxy legacy default cookie treatment", () => {
  function legacyClientClaims(claims: Record<string, unknown> | null) {
    mocks.claimsByClient.set("legacy", claims);
  }

  it("clears only the legacy demo cookie on root and continues as a visitor", async () => {
    legacyClientClaims({ sub: "demo-user" });
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/", {
      headers: {
        cookie: `sb-127-auth-token=legacy-demo; ${REAL_AUTH_COOKIE}=real; ${DEMO_AUTH_COOKIE}=demo`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies).toContain("sb-127-auth-token=;");
    expect(cookies).toContain("sb-127-auth-token.0=;");
    expect(cookies).toContain("sb-127-auth-token.1=;");
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
    expect(cookies).not.toContain(`${DEMO_AUTH_COOKIE}=;`);
    expect(mocks.classifyIdentity).toHaveBeenCalledWith({
      sub: "demo-user",
      claims: { sub: "demo-user" },
    });
    // Root is not a demo namespace: the legacy read never refreshes demo.
    expect(mocks.clientNames).toContain(REAL_AUTH_COOKIE);
  });

  it("clears legacy demo on a real page but continues with a valid named real cookie", async () => {
    legacyClientClaims({ sub: "demo-user" });
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/organisations", {
      headers: {
        cookie: `sb-127-auth-token=legacy-demo; ${REAL_AUTH_COOKIE}=real`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    const cookies = setCookies(response);
    expect(cookies).toContain("sb-127-auth-token=;");
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
    expect(mocks.clientNames).toContain(REAL_AUTH_COOKIE);
  });

  it("redirects to the safe expired lobby for a legacy demo cookie alone on a real page", async () => {
    legacyClientClaims({ sub: "demo-user" });
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/organisations", {
      headers: { cookie: "sb-127-auth-token=legacy-demo" },
    });
    const response = await proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/demo?demo=expired",
    );
    expect(setCookies(response)).toContain("sb-127-auth-token=;");
  });

  it("uses the login expired reason when demo is disabled", async () => {
    delete process.env.DEMO_ENABLED;
    legacyClientClaims({ sub: "demo-user" });
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { cookie: "sb-127-auth-token=legacy-demo" },
    });
    const response = await proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost/login?reason=session-expired",
    );
  });

  it("clears legacy demo on a real API route but continues with a valid named real cookie", async () => {
    legacyClientClaims({ sub: "demo-user" });
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/api/notifications", {
      headers: {
        cookie: `sb-127-auth-token=legacy-demo; ${DEMO_AUTH_COOKIE}=demo; ${REAL_AUTH_COOKIE}=real`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies).toContain("sb-127-auth-token=;");
    expect(cookies).not.toContain(`${DEMO_AUTH_COOKIE}=;`);
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
    expect(mocks.clientNames).toContain(REAL_AUTH_COOKIE);
  });

  it("returns 401 JSON for a legacy demo cookie alone on a real API route and clears only legacy cookies", async () => {
    legacyClientClaims({ sub: "demo-user" });
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/api/notifications", {
      headers: {
        cookie: `sb-127-auth-token=legacy-demo; ${DEMO_AUTH_COOKIE}=demo`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "demo_session_expired" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    const cookies = setCookies(response);
    expect(cookies).toContain("sb-127-auth-token=;");
    expect(cookies).not.toContain(`${DEMO_AUTH_COOKIE}=;`);
  });

  it("clears legacy demo on demo routes and continues demo refresh", async () => {
    legacyClientClaims({ sub: "demo-user" });
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/demo", {
      headers: {
        cookie: `sb-127-auth-token=legacy-demo; ${DEMO_AUTH_COOKIE}=demo`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    expect(mocks.clientNames).toContain(DEMO_AUTH_COOKIE);
    expect(mocks.clientNames).not.toContain(REAL_AUTH_COOKIE);
    expect(setCookies(response)).toContain("sb-127-auth-token=;");
  });

  function realIdentity() {
    return {
      status: "real",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    };
  }

  it("migrates a legacy real session to the named real cookie and clears legacy cookies", async () => {
    legacyClientClaims({ sub: "real-user" });
    mocks.classifyIdentity.mockResolvedValue(realIdentity());
    const request = new NextRequest("http://localhost/o/acme/tickets", {
      headers: {
        cookie:
          "sb-127-auth-token=legacy-real; sb-127-auth-token.0=chunk; sb-127-auth-token-code-verifier=verifier",
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies).toContain(`${REAL_AUTH_COOKIE}=legacy-real`);
    expect(cookies).toContain(`${REAL_AUTH_COOKIE}.0=chunk`);
    expect(cookies).toContain("sb-127-auth-token=;");
    expect(cookies).toContain("sb-127-auth-token.0=;");
    expect(cookies).toContain("sb-127-auth-token-code-verifier=;");
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
    expect(
      request.cookies
        .getAll()
        .some((cookie) => cookie.name === REAL_AUTH_COOKIE),
    ).toBe(true);
    expect(
      request.cookies
        .getAll()
        .some((cookie) => cookie.name === "sb-127-auth-token"),
    ).toBe(false);
  });

  it("migrates refreshed legacy token values instead of the stale request cookies", async () => {
    legacyClientClaims({ sub: "real-user" });
    mocks.classifyIdentity.mockResolvedValue(realIdentity());
    mocks.refreshByClient.set("legacy", {
      cookies: [
        {
          name: "sb-127-auth-token",
          value: "rotated-session",
          options: { path: "/", httpOnly: false, maxAge: 3600 },
        },
        {
          name: "sb-127-auth-token.0",
          value: "",
          options: { path: "/", maxAge: 0 },
        },
      ],
      headers: { "Cache-Control": "private, no-store" },
    });
    const request = new NextRequest("http://localhost/o/acme/tickets", {
      headers: { cookie: "sb-127-auth-token=stale-session" },
    });
    const response = await proxy(request);
    const cookies = setCookies(response);
    expect(cookies).toContain(`${REAL_AUTH_COOKIE}=rotated-session`);
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=stale-session`);
    expect(cookies).toContain("sb-127-auth-token=;");
    expect(
      request.cookies.getAll().find((c) => c.name === REAL_AUTH_COOKIE)?.value,
    ).toBe("rotated-session");
  });

  it("preserves an existing valid named real cookie and clears the legacy real cookie", async () => {
    legacyClientClaims({ sub: "real-user" });
    mocks.classifyIdentity.mockResolvedValue(realIdentity());
    const request = new NextRequest("http://localhost/o/acme/tickets", {
      headers: {
        cookie: `sb-127-auth-token=legacy-real; ${REAL_AUTH_COOKIE}=named-real`,
      },
    });
    const response = await proxy(request);
    const cookies = setCookies(response);
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=legacy-real`);
    expect(cookies).toContain("sb-127-auth-token=;");
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
    expect(
      request.cookies.getAll().find((c) => c.name === REAL_AUTH_COOKIE)?.value,
    ).toBe("named-real");
    expect(
      request.cookies
        .getAll()
        .some((cookie) => cookie.name === "sb-127-auth-token"),
    ).toBe(false);
  });

  it("skips legacy real migration and writes on /demo* routes without touching real cookies", async () => {
    legacyClientClaims({ sub: "real-user" });
    mocks.classifyIdentity.mockResolvedValue(realIdentity());
    const request = new NextRequest("http://localhost/demo/o/harbour-supply", {
      headers: {
        cookie: `sb-127-auth-token=legacy-real; ${REAL_AUTH_COOKIE}=named-real`,
      },
    });
    const response = await proxy(request);
    const cookies = setCookies(response);
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=`);
    expect(cookies).not.toContain("sb-127-auth-token=;");
    expect(
      request.cookies.getAll().find((c) => c.name === REAL_AUTH_COOKIE)?.value,
    ).toBe("named-real");
    expect(
      request.cookies.getAll().find((c) => c.name === "sb-127-auth-token")
        ?.value,
    ).toBe("legacy-real");
  });
});

describe("proxy demo namespace stale cookie cleanup", () => {
  function demoClaimsOnly() {
    mocks.claimsByClient.set(DEMO_AUTH_COOKIE, { sub: "demo-user" });
  }

  it("clears non-active demo auth on /demo pages while keeping assignment/tour for the server guard", async () => {
    demoClaimsOnly();
    mocks.classifyIdentity.mockResolvedValue({
      status: "revoked_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest(
      "http://localhost/demo/o/harbour-supply/tickets",
      {
        headers: {
          cookie: `${DEMO_AUTH_COOKIE}=stale; ${DEMO_AUTH_COOKIE}.0=chunk; ${DEMO_AUTH_COOKIE}-code-verifier=verifier; tcktr_demo_assignment=old-assignment; tcktr_demo_tour=free:old; ${REAL_AUTH_COOKIE}=real; sb-127-auth-token=legacy-real`,
        },
      },
    );
    const response = await proxy(request);
    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies).toContain(`${DEMO_AUTH_COOKIE}=;`);
    expect(cookies).toContain(`${DEMO_AUTH_COOKIE}.0=;`);
    expect(cookies).toContain(`${DEMO_AUTH_COOKIE}-code-verifier=;`);
    expect(cookies).not.toContain("tcktr_demo_assignment=;");
    expect(cookies).not.toContain("tcktr_demo_tour=;");
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
    expect(cookies).not.toContain("sb-127-auth-token=;");
  });

  it("clears a stale demo auth cookie on /demo/api routes without touching real cookies", async () => {
    demoClaimsOnly();
    mocks.classifyIdentity.mockResolvedValue({
      status: "legacy_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/demo/api/notifications", {
      headers: {
        cookie: `${DEMO_AUTH_COOKIE}=stale; ${REAL_AUTH_COOKIE}=real`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies).toContain(`${DEMO_AUTH_COOKIE}=;`);
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
  });

  it("keeps active demo auth and assignment cookies on /demo pages", async () => {
    demoClaimsOnly();
    mocks.classifyIdentity.mockResolvedValue(ACTIVE_DEMO_IDENTITY);
    const request = new NextRequest(
      "http://localhost/demo/o/harbour-supply/tickets",
      {
        headers: {
          cookie: `${DEMO_AUTH_COOKIE}=active; tcktr_demo_assignment=active-assignment; tcktr_demo_tour=free:active; ${REAL_AUTH_COOKIE}=real`,
        },
      },
    );
    const response = await proxy(request);
    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies).not.toContain(`${DEMO_AUTH_COOKIE}=;`);
    expect(cookies).not.toContain("tcktr_demo_assignment=;");
    expect(cookies).not.toContain("tcktr_demo_tour=;");
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
  });

  it("clears stale demo auth on the expired lobby while keeping assignment/tour for the server guard", async () => {
    demoClaimsOnly();
    mocks.classifyIdentity.mockResolvedValue({
      status: "revoked_demo",
      assignmentId: null,
      organizationId: null,
      organizationSlug: null,
      persona: null,
      assignmentState: null,
      idleExpiresAt: null,
      expiresAt: null,
    });
    const request = new NextRequest("http://localhost/demo?demo=expired", {
      headers: {
        cookie: `${DEMO_AUTH_COOKIE}=stale; tcktr_demo_assignment=old-assignment; tcktr_demo_tour=free:old; ${REAL_AUTH_COOKIE}=real`,
      },
    });
    const response = await proxy(request);
    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies).toContain(`${DEMO_AUTH_COOKIE}=;`);
    expect(cookies).not.toContain("tcktr_demo_assignment=;");
    expect(cookies).not.toContain("tcktr_demo_tour=;");
    expect(cookies).not.toContain(`${REAL_AUTH_COOKIE}=;`);
  });
});
