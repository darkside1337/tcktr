import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  switchPersona: vi.fn(),
  reset: vi.fn(),
  exit: vi.fn(),
  runSweep: vi.fn(),
}));

vi.mock("@/features/demo/server/service", () => ({
  startDemoAssignment: mocks.start,
  switchDemoPersona: mocks.switchPersona,
  resetDemoAssignment: mocks.reset,
  exitDemoAssignment: mocks.exit,
}));
vi.mock("@/features/demo/server/purge", () => ({
  runDemoSweep: mocks.runSweep,
}));

import {
  DELETE as startDelete,
  GET as startGet,
  PATCH as startPatch,
  POST as startPost,
  PUT as startPut,
} from "@/app/demo/api/start/route";
import {
  DELETE as switchDelete,
  GET as switchGet,
  PATCH as switchPatch,
  POST as switchPost,
  PUT as switchPut,
} from "@/app/demo/api/switch/route";
import {
  DELETE as resetDelete,
  GET as resetGet,
  PATCH as resetPatch,
  POST as resetPost,
  PUT as resetPut,
} from "@/app/demo/api/reset/route";
import {
  DELETE as exitDelete,
  GET as exitGet,
  PATCH as exitPatch,
  POST as exitPost,
  PUT as exitPut,
} from "@/app/demo/api/exit/route";
import {
  GET as cronGet,
  dynamic as cronDynamic,
  maxDuration as cronMaxDuration,
} from "@/app/api/cron/demo/route";
import {
  clearDemoTourCookie,
  DEMO_ASSIGNMENT_COOKIE,
  DEMO_TOUR_COOKIE,
} from "@/features/demo/server/cookies";

const ORIGIN = "http://localhost:3000";
const originalDemoEnabled = process.env.DEMO_ENABLED;
const originalCronSecret = process.env.CRON_SECRET;

const DEMO_COOKIE_WRITE = {
  name: DEMO_ASSIGNMENT_COOKIE,
  value: "demo-token",
  options: {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 3600,
    secure: false,
  },
};
const AUTH_COOKIE_WRITE = {
  name: "tcktr-demo-auth-token",
  value: "auth-value",
  options: {
    httpOnly: false,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 34560000,
    secure: false,
  },
};

function expiredCookieWrites() {
  return [
    {
      name: DEMO_ASSIGNMENT_COOKIE,
      value: "",
      options: {
        httpOnly: true,
        sameSite: "lax" as const,
        path: "/",
        maxAge: 0,
        expires: new Date(0),
        secure: false,
      },
    },
    clearDemoTourCookie(),
    {
      name: "tcktr-demo-auth-token",
      value: "",
      options: {
        httpOnly: false,
        sameSite: "lax" as const,
        path: "/",
        maxAge: 0,
        expires: new Date(0),
        secure: false,
      },
    },
  ];
}

function post(
  path: string,
  options: {
    headers?: Record<string, string>;
    body?: string;
    omitOrigin?: boolean;
  } = {},
) {
  const headers: Record<string, string> = {
    ...(options.omitOrigin
      ? {}
      : { origin: ORIGIN, "sec-fetch-site": "same-origin" }),
    ...options.headers,
  };
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: options.body,
  });
}

function requestCookies(response: Response): string {
  return response.headers.getSetCookie().join("\n");
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.DEMO_ENABLED = "1";
  process.env.CRON_SECRET = "test-cron-secret";
  mocks.runSweep.mockResolvedValue({ reaped: 0, due: 0, purged: 0, failed: 0 });
});

afterEach(() => {
  if (originalDemoEnabled === undefined) {
    delete process.env.DEMO_ENABLED;
  } else {
    process.env.DEMO_ENABLED = originalDemoEnabled;
  }
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }
  vi.restoreAllMocks();
});

describe("demo route guards", () => {
  it("returns 404 no-store with no cookies or provisioning when DEMO_ENABLED is off", async () => {
    delete process.env.DEMO_ENABLED;
    const responses = await Promise.all([
      startPost(post("/demo/api/start")),
      switchPost(post("/demo/api/switch", { body: "persona=agent" })),
      resetPost(post("/demo/api/reset")),
      exitPost(post("/demo/api/exit")),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await response.text()).toBe("");
    }
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.switchPersona).not.toHaveBeenCalled();
    expect(mocks.reset).not.toHaveBeenCalled();
    expect(mocks.exit).not.toHaveBeenCalled();
  });

  it("rejects non-POST methods with 405 no-store and no provisioning", async () => {
    const response = await startGet(
      new Request("http://localhost:3000/demo/api/start", { method: "GET" }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("allow")).toBe("POST");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.start).not.toHaveBeenCalled();

    for (const methodHandler of [
      startGet,
      startPut,
      startPatch,
      startDelete,
      switchPut,
      resetPut,
      exitPut,
    ]) {
      const methodResponse = await methodHandler(
        new Request("http://localhost:3000/demo/api/x", { method: "PUT" }),
      );
      expect(methodResponse.status).toBe(405);
      expect(methodResponse.headers.get("cache-control")).toContain("no-store");
      expect(methodResponse.headers.get("allow")).toBe("POST");
    }
  });

  it("rejects every non-POST method on every demo route with 405 no-store and Allow: POST", async () => {
    const routes: Array<{
      path: string;
      handlers: Array<[string, (request?: Request) => Response]>;
    }> = [
      {
        path: "/demo/api/start",
        handlers: [
          ["GET", startGet],
          ["PUT", startPut],
          ["PATCH", startPatch],
          ["DELETE", startDelete],
        ],
      },
      {
        path: "/demo/api/switch",
        handlers: [
          ["GET", switchGet],
          ["PUT", switchPut],
          ["PATCH", switchPatch],
          ["DELETE", switchDelete],
        ],
      },
      {
        path: "/demo/api/reset",
        handlers: [
          ["GET", resetGet],
          ["PUT", resetPut],
          ["PATCH", resetPatch],
          ["DELETE", resetDelete],
        ],
      },
      {
        path: "/demo/api/exit",
        handlers: [
          ["GET", exitGet],
          ["PUT", exitPut],
          ["PATCH", exitPatch],
          ["DELETE", exitDelete],
        ],
      },
    ];
    for (const { path, handlers } of routes) {
      for (const [method, handler] of handlers) {
        const response = handler(
          new Request(`http://localhost:3000${path}`, { method }),
        );
        expect(response.status, `${method} ${path}`).toBe(405);
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(response.headers.get("allow")).toBe("POST");
        expect(response.headers.get("set-cookie")).toBeNull();
        expect(await response.text()).toBe("");
      }
    }
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.switchPersona).not.toHaveBeenCalled();
    expect(mocks.reset).not.toHaveBeenCalled();
    expect(mocks.exit).not.toHaveBeenCalled();
  });

  it("returns generic no-store 500 and logs each handler failure with event and route", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const failing = [
      {
        path: "/demo/api/start",
        event: "api.demo.start.failed",
        handler: startPost,
        mock: mocks.start,
      },
      {
        path: "/demo/api/switch",
        event: "api.demo.switch.failed",
        handler: switchPost,
        mock: mocks.switchPersona,
        body: "persona=agent",
      },
      {
        path: "/demo/api/reset",
        event: "api.demo.reset.failed",
        handler: resetPost,
        mock: mocks.reset,
      },
      {
        path: "/demo/api/exit",
        event: "api.demo.exit.failed",
        handler: exitPost,
        mock: mocks.exit,
      },
    ];
    for (const { path, event, handler, mock, body } of failing) {
      consoleError.mockClear();
      mock.mockRejectedValueOnce(new Error(`failed ${path}`));
      const response = await handler(post(path, { body }));
      expect(response.status, path).toBe(500);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await response.json()).toEqual({ error: "Internal server error" });
      expect(consoleError).toHaveBeenCalledTimes(1);
      const record = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
      expect(record).toMatchObject({
        level: "error",
        event,
        route: path,
        errorName: "Error",
      });
      expect(JSON.stringify(record)).not.toContain("failed /api/demo");
    }
  });

  it("accepts a same-origin form POST whose Origin is null or absent", async () => {
    mocks.start.mockResolvedValue({
      status: "busy",
      location: "/demo?demo=busy",
    });
    for (const origin of [undefined, "null"]) {
      const headers: Record<string, string> = {
        "sec-fetch-site": "same-origin",
      };
      if (origin !== undefined) headers.origin = origin;
      const response = await startPost(
        new Request("http://localhost:3000/demo/api/start", {
          method: "POST",
          headers,
        }),
      );
      expect(response.status, String(origin)).toBe(303);
      expect(response.headers.get("location")).toBe("/demo?demo=busy");
    }
    expect(mocks.start).toHaveBeenCalledTimes(2);
  });

  it("rejects missing or cross-origin POSTs with 403 no-store before provisioning", async () => {
    const requests = [
      { path: "/demo/api/start", handler: startPost },
      { path: "/demo/api/switch", handler: switchPost, body: "persona=agent" },
      { path: "/demo/api/reset", handler: resetPost },
      { path: "/demo/api/exit", handler: exitPost },
    ];
    for (const { path, handler, body } of requests) {
      for (const bad of [
        post(path, { omitOrigin: true, body }),
        post(path, {
          headers: { origin: "https://evil.example" },
          body,
        }),
        post(path, {
          headers: { origin: ORIGIN, "sec-fetch-site": "cross-site" },
          body,
        }),
      ]) {
        const response = await handler(bad);
        expect(response.status, path).toBe(403);
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(response.headers.get("set-cookie")).toBeNull();
      }
    }
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.switchPersona).not.toHaveBeenCalled();
    expect(mocks.reset).not.toHaveBeenCalled();
    expect(mocks.exit).not.toHaveBeenCalled();
  });
});

describe("POST /demo/api/start", () => {
  it("redirects busy starts to the lobby without cookies", async () => {
    mocks.start.mockResolvedValue({
      status: "busy",
      location: "/demo?demo=busy",
    });
    const response = await startPost(post("/demo/api/start"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/demo?demo=busy");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(mocks.start).toHaveBeenCalledWith({
      ip: "unknown",
      existingCookies: [],
    });
  });

  it("passes derived IP and request cookies and emits 303 with all cookies", async () => {
    mocks.start.mockResolvedValue({
      status: "started",
      assignment: {
        assignmentId: "a1",
        organizationId: "o1",
        organizationSlug: "harbour-supply",
        personaUserIds: { customer: "c", agent: "a", owner: "o" },
        idleExpiresAt: "2026-12-25T22:00:00.000Z",
        expiresAt: "2026-12-25T23:00:00.000Z",
      },
      location: "/demo/o/harbour-supply/tickets/1046",
      cookies: [DEMO_COOKIE_WRITE, AUTH_COOKIE_WRITE],
    });
    const response = await startPost(
      post("/demo/api/start", {
        headers: {
          "x-forwarded-for": " 203.0.113.9 , 10.0.0.1",
          cookie: "tcktr_demo_assignment=old; tcktr-demo-auth-token=old",
        },
      }),
    );
    expect(mocks.start).toHaveBeenCalledWith({
      ip: "10.0.0.1",
      existingCookies: [
        { name: "tcktr_demo_assignment", value: "old" },
        { name: "tcktr-demo-auth-token", value: "old" },
      ],
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );
    expect(response.headers.get("cache-control")).toContain("no-store");
    const cookies = requestCookies(response);
    expect(cookies).toContain("tcktr_demo_assignment=demo-token");
    expect(cookies).toMatch(/HttpOnly/i);
    expect(cookies).toMatch(/SameSite=lax/i);
    expect(cookies).toContain("Path=/");
    expect(cookies).toContain("tcktr-demo-auth-token=auth-value");
  });

  it("returns generic no-store 500 and logs without sensitive request details", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.start.mockRejectedValue(
      new Error(
        "failed for demo-7c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10-customer@demo.invalid token=raw-secret-token ip=203.0.113.9",
      ),
    );
    const response = await startPost(
      post("/demo/api/start", {
        headers: { "x-forwarded-for": "203.0.113.9" },
      }),
    );
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.json()).toEqual({ error: "Internal server error" });
    const logged = JSON.stringify(consoleError.mock.calls);
    expect(logged).not.toContain("demo.invalid");
    expect(logged).not.toContain("raw-secret-token");
    expect(logged).not.toContain("203.0.113.9");
    expect(logged).toContain("api.demo.start.failed");
  });
});

describe("POST /demo/api/switch", () => {
  it("rejects invalid, missing and malformed persona bodies with 400", async () => {
    for (const body of [
      "persona=admin",
      "",
      JSON.stringify({ persona: "admin" }),
      "{not-json",
    ]) {
      const response = await switchPost(
        post("/demo/api/switch", {
          headers: { "content-type": "application/json" },
          body,
        }),
      );
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
    }
    expect(mocks.switchPersona).not.toHaveBeenCalled();
  });

  it("switches persona from form and JSON bodies, keeping the demo cookie untouched", async () => {
    mocks.switchPersona.mockResolvedValue({
      status: "switched",
      persona: "agent",
      location: "/demo/o/harbour-supply",
      cookies: [AUTH_COOKIE_WRITE],
    });
    const formResponse = await switchPost(
      post("/demo/api/switch", {
        headers: {
          cookie: "tcktr_demo_assignment=raw-token; tcktr-demo-auth-token=old",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: "persona=agent",
      }),
    );
    expect(mocks.switchPersona).toHaveBeenLastCalledWith({
      token: "raw-token",
      persona: "agent",
      existingCookies: [
        { name: "tcktr_demo_assignment", value: "raw-token" },
        { name: "tcktr-demo-auth-token", value: "old" },
      ],
    });
    expect(formResponse.status).toBe(303);
    expect(formResponse.headers.get("location")).toBe("/demo/o/harbour-supply");
    expect(formResponse.headers.get("cache-control")).toContain("no-store");
    expect(requestCookies(formResponse)).toContain(
      "tcktr-demo-auth-token=auth-value",
    );
    expect(requestCookies(formResponse)).not.toContain(
      "tcktr_demo_assignment=",
    );

    mocks.switchPersona.mockResolvedValueOnce({
      status: "switched",
      persona: "owner",
      location: "/demo/o/harbour-supply",
      cookies: [AUTH_COOKIE_WRITE],
    });
    const jsonResponse = await switchPost(
      post("/demo/api/switch", {
        headers: {
          cookie: "tcktr_demo_assignment=raw-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ persona: "owner" }),
      }),
    );
    expect(mocks.switchPersona).toHaveBeenLastCalledWith({
      token: "raw-token",
      persona: "owner",
      existingCookies: [{ name: "tcktr_demo_assignment", value: "raw-token" }],
    });
    expect(jsonResponse.status).toBe(303);
  });

  it("rejects malformed/unknown intents with 400 Invalid intent before calling the service", async () => {
    for (const body of [
      "persona=agent&intent=free",
      "persona=agent&intent=MISSION",
      "persona=agent&intent=mission%20",
    ]) {
      const response = await switchPost(
        post("/demo/api/switch", {
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body,
        }),
      );
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await response.json()).toEqual({ error: "Invalid intent" });
    }
    expect(mocks.switchPersona).not.toHaveBeenCalled();
  });

  it("passes intent=mission through only when present, for form and JSON bodies", async () => {
    mocks.switchPersona.mockResolvedValue({
      status: "switched",
      persona: "agent",
      location: "/demo/o/harbour-supply/tickets/1046",
      cookies: [AUTH_COOKIE_WRITE],
    });
    const formResponse = await switchPost(
      post("/demo/api/switch", {
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          cookie: "tcktr_demo_assignment=raw-token; tcktr_demo_tour=free:keep",
        },
        body: "persona=agent&intent=mission",
      }),
    );
    expect(mocks.switchPersona).toHaveBeenLastCalledWith({
      token: "raw-token",
      persona: "agent",
      intent: "mission",
      existingCookies: [
        { name: "tcktr_demo_assignment", value: "raw-token" },
        { name: "tcktr_demo_tour", value: "free:keep" },
      ],
    });
    expect(formResponse.status).toBe(303);
    expect(formResponse.headers.get("location")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );
    expect(requestCookies(formResponse)).not.toContain(DEMO_TOUR_COOKIE);

    mocks.switchPersona.mockResolvedValueOnce({
      status: "switched",
      persona: "owner",
      location: "/demo/o/harbour-supply",
      cookies: [AUTH_COOKIE_WRITE],
    });
    const jsonResponse = await switchPost(
      post("/demo/api/switch", {
        headers: {
          "content-type": "application/json",
          cookie: "tcktr_demo_assignment=raw-token",
        },
        body: JSON.stringify({ persona: "owner", intent: "mission" }),
      }),
    );
    expect(mocks.switchPersona).toHaveBeenLastCalledWith({
      token: "raw-token",
      persona: "owner",
      intent: "mission",
      existingCookies: [{ name: "tcktr_demo_assignment", value: "raw-token" }],
    });
    expect(jsonResponse.status).toBe(303);

    mocks.switchPersona.mockResolvedValueOnce({
      status: "switched",
      persona: "customer",
      location: "/demo/o/harbour-supply/tickets",
      cookies: [AUTH_COOKIE_WRITE],
    });
    await switchPost(
      post("/demo/api/switch", {
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "persona=customer&intent=",
      }),
    );
    expect(mocks.switchPersona).toHaveBeenLastCalledWith({
      token: null,
      persona: "customer",
      existingCookies: [],
    });
  });

  it("redirects expired or missing assignments to the expired lobby with demo cookie clears", async () => {
    mocks.switchPersona.mockResolvedValue({
      status: "expired",
      location: "/demo?demo=expired",
      cookies: expiredCookieWrites(),
    });
    const response = await switchPost(
      post("/demo/api/switch", { body: "persona=customer" }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/demo?demo=expired");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const cookies = requestCookies(response);
    expect(cookies).toContain(`${DEMO_ASSIGNMENT_COOKIE}=;`);
    expect(cookies).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(cookies).toContain("tcktr-demo-auth-token=;");
    expect(cookies).toContain("Max-Age=0");
    expect(cookies).not.toContain("tcktr-real-auth-token");
    expect(mocks.switchPersona).toHaveBeenCalledWith({
      token: null,
      persona: "customer",
      existingCookies: [],
    });
  });
});

describe("POST /demo/api/reset and /demo/api/exit", () => {
  it("maps reset busy, expired and started results", async () => {
    mocks.reset.mockResolvedValueOnce({
      status: "busy",
      location: "/demo?demo=busy",
    });
    const busy = await resetPost(
      post("/demo/api/reset", {
        headers: { cookie: "tcktr_demo_assignment=token" },
      }),
    );
    expect(busy.status).toBe(303);
    expect(busy.headers.get("location")).toBe("/demo?demo=busy");
    expect(busy.headers.get("set-cookie")).toBeNull();

    mocks.reset.mockResolvedValueOnce({
      status: "expired",
      location: "/demo?demo=expired",
      cookies: expiredCookieWrites(),
    });
    const expired = await resetPost(post("/demo/api/reset"));
    expect(expired.status).toBe(303);
    expect(expired.headers.get("location")).toBe("/demo?demo=expired");
    const expiredCookies = requestCookies(expired);
    expect(expiredCookies).toContain(`${DEMO_ASSIGNMENT_COOKIE}=;`);
    expect(expiredCookies).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(expiredCookies).toContain("tcktr-demo-auth-token=;");
    expect(expiredCookies).not.toContain("tcktr-real-auth-token");

    mocks.reset.mockResolvedValueOnce({
      status: "started",
      assignment: {
        assignmentId: "a2",
        organizationId: "o2",
        organizationSlug: "harbour-supply",
        personaUserIds: { customer: "c", agent: "a", owner: "o" },
        idleExpiresAt: "2026-12-25T22:00:00.000Z",
        expiresAt: "2026-12-25T23:00:00.000Z",
      },
      location: "/demo/o/harbour-supply/tickets/1046",
      cookies: [DEMO_COOKIE_WRITE, AUTH_COOKIE_WRITE, clearDemoTourCookie()],
    });
    const started = await resetPost(
      post("/demo/api/reset", {
        headers: { cookie: "tcktr_demo_assignment=token" },
      }),
    );
    expect(mocks.reset).toHaveBeenLastCalledWith({
      token: "token",
      ip: "unknown",
      existingCookies: [{ name: "tcktr_demo_assignment", value: "token" }],
    });
    expect(started.status).toBe(303);
    expect(started.headers.get("location")).toBe(
      "/demo/o/harbour-supply/tickets/1046",
    );
    const resetCookies = requestCookies(started);
    expect(resetCookies).toContain("tcktr_demo_assignment=demo-token");
    expect(resetCookies).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(resetCookies).toContain("Max-Age=0");
  });

  it("exits with 303 to / and clearing cookies for demo and Supabase auth", async () => {
    mocks.exit.mockResolvedValue({
      status: "exited",
      location: "/",
      cookies: [
        {
          name: DEMO_ASSIGNMENT_COOKIE,
          value: "",
          options: {
            httpOnly: true,
            sameSite: "lax" as const,
            path: "/",
            maxAge: 0,
            expires: new Date(0),
            secure: false,
          },
        },
        clearDemoTourCookie(),
        {
          name: "tcktr-demo-auth-token",
          value: "",
          options: {
            httpOnly: false,
            sameSite: "lax" as const,
            path: "/",
            maxAge: 0,
            expires: new Date(0),
            secure: false,
          },
        },
      ],
    });
    const response = await exitPost(
      post("/demo/api/exit", {
        headers: {
          cookie: "tcktr_demo_assignment=token; tcktr-demo-auth-token=session",
        },
      }),
    );
    expect(mocks.exit).toHaveBeenCalledWith({
      token: "token",
      existingCookies: [
        { name: "tcktr_demo_assignment", value: "token" },
        { name: "tcktr-demo-auth-token", value: "session" },
      ],
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const cookies = requestCookies(response);
    expect(cookies).toContain("tcktr_demo_assignment=;");
    expect(cookies).toContain(`${DEMO_TOUR_COOKIE}=;`);
    expect(cookies).toContain("tcktr-demo-auth-token=;");
    expect(cookies).toContain("Max-Age=0");
  });

  it("exits idempotently without a cookie", async () => {
    mocks.exit.mockResolvedValue({
      status: "exited",
      location: "/",
      cookies: [],
    });
    const response = await exitPost(post("/demo/api/exit"));
    expect(mocks.exit).toHaveBeenCalledWith({
      token: null,
      existingCookies: [],
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});

describe("GET /api/cron/demo", () => {
  function cronRequest(authorization?: string) {
    return new Request("http://localhost:3000/api/cron/demo", {
      headers: authorization ? { authorization } : {},
    });
  }

  it("rejects missing, wrong and unconfigured CRON_SECRET with blank 401 no-store", async () => {
    for (const auth of [undefined, "Bearer wrong-secret"]) {
      const response = await cronGet(cronRequest(auth));
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.text()).toBe("");
    }
    delete process.env.CRON_SECRET;
    const unconfigured = await cronGet(cronRequest("Bearer test-cron-secret"));
    expect(unconfigured.status).toBe(401);
    expect(await unconfigured.text()).toBe("");
    expect(mocks.runSweep).not.toHaveBeenCalled();
  });

  it("drains the sweep with the configured bearer and returns counts only", async () => {
    const summary = { reaped: 1, due: 2, purged: 2, failed: 0 };
    mocks.runSweep.mockResolvedValue(summary);
    const response = await cronGet(cronRequest("Bearer test-cron-secret"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual(summary);
    expect(mocks.runSweep).toHaveBeenCalledWith(
      expect.objectContaining({
        meter: expect.objectContaining({ job: "demo" }),
      }),
    );
    expect(cronDynamic).toBe("force-dynamic");
    expect(cronMaxDuration).toBe(60);
  });

  it("returns generic no-store 500 when the sweep throws", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    mocks.runSweep.mockRejectedValue(
      new Error("sensitive demo-person@demo.invalid token=abc"),
    );
    const response = await cronGet(cronRequest("Bearer test-cron-secret"));
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ error: "Demo cleanup failed" });
    const logged = JSON.stringify(consoleError.mock.calls);
    expect(logged).not.toContain("demo.invalid");
    expect(logged).not.toContain("abc");
  });
});
