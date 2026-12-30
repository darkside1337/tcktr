import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearDemoAssignmentCookie,
  clearDemoTourCookie,
  clearDemoAuthCookies,
  DEMO_ASSIGNMENT_COOKIE,
  DEMO_TOUR_COOKIE,
  demoAssignmentCookie,
  demoTourCookie,
  parseCookieHeader,
  readDemoTourMode,
  readRequestCookie,
} from "@/features/demo/server/cookies";
import {
  deriveClientIp,
  generateDemoAssignmentToken,
  hashDemoIp,
  hashDemoToken,
  isSameOriginDemoRequest,
  isValidDemoAssignmentToken,
  parseDemoPersona,
  parseDemoSwitchRequest,
} from "@/features/demo/server/request";
import {
  demoPersonaEmail,
  isDemoPersonaEmailForAssignment,
} from "@/features/demo/server/auth-users";

afterEach(() => {
  vi.unstubAllEnvs();
});

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

describe("demo cookie helpers", () => {
  it("sets the assignment cookie as opaque HttpOnly SameSite=Lax Path=/", () => {
    const write = demoAssignmentCookie("opaque-token");
    expect(write.name).toBe(DEMO_ASSIGNMENT_COOKIE);
    expect(write.value).toBe("opaque-token");
    expect(write.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 3600,
      secure: false,
    });
  });

  it("adds Secure in production builds", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(demoAssignmentCookie("opaque-token").options.secure).toBe(true);
    expect(clearDemoAssignmentCookie().options.secure).toBe(true);
  });

  it("clears the assignment cookie with expiry and matching attributes", () => {
    const write = clearDemoAssignmentCookie();
    expect(write.name).toBe(DEMO_ASSIGNMENT_COOKIE);
    expect(write.value).toBe("");
    expect(write.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    expect(write.options.expires).toEqual(new Date(0));
  });

  it("parses request cookie headers and reads a named cookie", () => {
    const cookies = parseCookieHeader("a=1; b=two=three; ; c=");
    expect(cookies).toEqual([
      { name: "a", value: "1" },
      { name: "b", value: "two=three" },
      { name: "c", value: "" },
    ]);
    expect(readRequestCookie(cookies, "b")).toBe("two=three");
    expect(readRequestCookie(cookies, "missing")).toBeNull();
    expect(parseCookieHeader(null)).toEqual([]);
  });

  it("binds the tour cookie to the assignment with floored positive maxAge", () => {
    const write = demoTourCookie("assignment-1", 120.9);
    expect(write.name).toBe(DEMO_TOUR_COOKIE);
    expect(write.value).toBe("free:assignment-1");
    expect(write.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 120,
      secure: false,
    });

    expect(demoTourCookie("assignment-1", 0.5).options.maxAge).toBe(1);
    expect(demoTourCookie("assignment-1", -5).options.maxAge).toBe(1);
    expect(demoTourCookie("assignment-1", Number.NaN).options.maxAge).toBe(1);

    vi.stubEnv("NODE_ENV", "production");
    expect(demoTourCookie("assignment-1", 60).options.secure).toBe(true);
    expect(clearDemoTourCookie().options.secure).toBe(true);
  });

  it("clears the tour cookie with expiry and matching attributes", () => {
    const write = clearDemoTourCookie();
    expect(write.name).toBe(DEMO_TOUR_COOKIE);
    expect(write.value).toBe("");
    expect(write.options).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      secure: false,
    });
    expect(write.options.expires).toEqual(new Date(0));
  });

  it("reads an assignment-bound tour mode and flags stale values for clearing", () => {
    const assignmentId = "assignment-1";
    expect(
      readDemoTourMode(parseCookieHeader("tcktr_locale=en"), assignmentId),
    ).toEqual({ mode: "active", clear: false });
    expect(
      readDemoTourMode(
        parseCookieHeader(`${DEMO_TOUR_COOKIE}=free:assignment-1`),
        assignmentId,
      ),
    ).toEqual({ mode: "free", clear: false });
    expect(
      readDemoTourMode(
        parseCookieHeader(`${DEMO_TOUR_COOKIE}=free:assignment-2`),
        assignmentId,
      ),
    ).toEqual({ mode: "active", clear: true });
    expect(
      readDemoTourMode(
        parseCookieHeader(`${DEMO_TOUR_COOKIE}=resume`),
        assignmentId,
      ),
    ).toEqual({ mode: "active", clear: true });
    expect(
      readDemoTourMode(parseCookieHeader(`${DEMO_TOUR_COOKIE}=`), assignmentId),
    ).toEqual({ mode: "active", clear: true });
  });

  it("clears only demo-namespace auth cookies including all chunk suffixes", () => {
    const writes = clearDemoAuthCookies([
      { name: "tcktr-demo-auth-token", value: "session" },
      { name: "tcktr-demo-auth-token.0", value: "chunk0" },
      { name: "tcktr-demo-auth-token.1", value: "chunk1" },
      { name: "tcktr-demo-auth-token.2", value: "chunk2" },
      { name: "tcktr-real-auth-token", value: "real" },
      { name: "tcktr-real-auth-token.0", value: "real0" },
      { name: "sb-127-auth-token", value: "legacy" },
      { name: "tcktr_locale", value: "en" },
    ]);
    const names = writes.map((write) => write.name);
    expect(names).toContain("tcktr-demo-auth-token");
    expect(names).toContain("tcktr-demo-auth-token.0");
    expect(names).toContain("tcktr-demo-auth-token.1");
    expect(names).toContain("tcktr-demo-auth-token.2");
    expect(names).toContain("tcktr-demo-auth-token.3");
    expect(names).toContain("tcktr-demo-auth-token-code-verifier");
    expect(names).not.toContain("tcktr-real-auth-token");
    expect(names).not.toContain("tcktr-real-auth-token.0");
    expect(names).not.toContain("sb-127-auth-token");
    expect(names).not.toContain("tcktr_locale");
    expect(
      names.every((name) => name.startsWith("tcktr-demo-auth-token")),
    ).toBe(true);
    for (const write of writes) {
      expect(write.value).toBe("");
      expect(write.options.maxAge).toBe(0);
      expect(write.options.path).toBe("/");
    }
  });
});

describe("demo request helpers", () => {
  it("generates a 32-byte base64url token and hashes tokens and IPs with SHA-256", () => {
    const token = generateDemoAssignmentToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isValidDemoAssignmentToken(token)).toBe(true);
    expect(isValidDemoAssignmentToken("short")).toBe(false);
    expect(isValidDemoAssignmentToken("!".repeat(43))).toBe(false);
    expect(new Set([token, generateDemoAssignmentToken()]).size).toBe(2);

    expect(hashDemoToken(token)).toBe(sha256(token));
    expect(hashDemoIp("203.0.113.9")).toBe(sha256("203.0.113.9"));
  });

  it("derives the rightmost valid IP with Vercel, XFF, then real-IP precedence", () => {
    function request(headers: Record<string, string>) {
      return new Request("http://localhost:3000/api/demo/start", {
        method: "POST",
        headers,
      });
    }

    expect(
      deriveClientIp(
        request({
          "x-vercel-forwarded-for": " 198.51.100.10 , 10.0.0.2",
          "x-forwarded-for": "203.0.113.9",
          "x-real-ip": "198.51.100.1",
        }),
      ),
    ).toBe("10.0.0.2");
    expect(
      deriveClientIp(
        request({
          "x-vercel-forwarded-for": "not-an-ip",
          "x-forwarded-for": "203.0.113.9, 10.0.0.1",
          "x-real-ip": "198.51.100.1",
        }),
      ),
    ).toBe("10.0.0.1");
    expect(
      deriveClientIp(
        request({
          "x-forwarded-for": " 203.0.113.9 , 10.0.0.1",
          "x-real-ip": "198.51.100.1",
        }),
      ),
    ).toBe("10.0.0.1");
    expect(
      deriveClientIp(
        request({
          "x-forwarded-for": "203.0.113.9, garbage",
          "x-real-ip": "198.51.100.1",
        }),
      ),
    ).toBe("203.0.113.9");
    expect(
      deriveClientIp(
        request({
          "x-forwarded-for": "not-an-ip",
          "x-real-ip": " 198.51.100.7 ",
        }),
      ),
    ).toBe("198.51.100.7");
    expect(
      deriveClientIp(
        request({
          "x-vercel-forwarded-for": "2001:db8::1",
        }),
      ),
    ).toBe("2001:db8::1");
    expect(deriveClientIp(request({ "x-forwarded-for": "2001:db8::1" }))).toBe(
      "2001:db8::1",
    );
    expect(
      deriveClientIp(
        request({ "x-forwarded-for": "garbage", "x-real-ip": "bad" }),
      ),
    ).toBe("unknown");
    expect(deriveClientIp(request({}))).toBe("unknown");
  });

  it("requires a same-origin Origin or Sec-Fetch-Site signal", () => {
    const url = "http://localhost:3000/api/demo/start";
    function check(headers: Record<string, string>) {
      return isSameOriginDemoRequest(
        new Request(url, { method: "POST", headers }),
      );
    }

    expect(check({ origin: "http://localhost:3000" })).toBe(true);
    expect(check({ "sec-fetch-site": "same-origin" })).toBe(true);
    expect(
      check({
        origin: "http://localhost:3000",
        "sec-fetch-site": "same-origin",
      }),
    ).toBe(true);
    expect(
      check({
        origin: "null",
        "sec-fetch-site": "same-origin",
      }),
    ).toBe(true);
    expect(
      check({
        "sec-fetch-site": "same-origin",
      }),
    ).toBe(true);
    expect(check({ origin: "null" })).toBe(false);
    expect(check({ origin: "https://evil.example" })).toBe(false);
    expect(
      check({
        origin: "https://evil.example",
        "sec-fetch-site": "same-origin",
      }),
    ).toBe(false);
    expect(check({ "sec-fetch-site": "cross-site" })).toBe(false);
    expect(
      check({
        origin: "null",
        "sec-fetch-site": "cross-site",
      }),
    ).toBe(false);
    expect(
      check({
        origin: "http://localhost:3000",
        "sec-fetch-site": "cross-site",
      }),
    ).toBe(false);
    expect(check({})).toBe(false);
  });

  it("parses persona form and JSON bodies and rejects invalid input", async () => {
    function form(
      body: string,
      contentType = "application/x-www-form-urlencoded",
    ) {
      return new Request("http://localhost:3000/api/demo/switch", {
        method: "POST",
        headers: { "content-type": contentType },
        body,
      });
    }

    await expect(parseDemoPersona(form("persona=agent"))).resolves.toBe(
      "agent",
    );
    await expect(
      parseDemoPersona(form("persona=owner", "text/plain")),
    ).resolves.toBe("owner");
    await expect(
      parseDemoPersona(
        new Request("http://localhost:3000/api/demo/switch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ persona: "customer" }),
        }),
      ),
    ).resolves.toBe("customer");
    await expect(
      parseDemoPersona(
        new Request("http://localhost:3000/api/demo/switch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ persona: "admin" }),
        }),
      ),
    ).resolves.toBeNull();
    await expect(
      parseDemoPersona(
        new Request("http://localhost:3000/api/demo/switch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{not-json",
        }),
      ),
    ).resolves.toBeNull();
    await expect(parseDemoPersona(form("persona=admin"))).resolves.toBeNull();
    await expect(parseDemoPersona(form(""))).resolves.toBeNull();
  });

  it("parses switch intent from each body format and rejects unknown intents", async () => {
    function form(
      body: string,
      contentType = "application/x-www-form-urlencoded",
    ) {
      return new Request("http://localhost:3000/api/demo/switch", {
        method: "POST",
        headers: { "content-type": contentType },
        body,
      });
    }
    function json(value: unknown) {
      return new Request("http://localhost:3000/api/demo/switch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(value),
      });
    }

    await expect(
      parseDemoSwitchRequest(form("persona=agent")),
    ).resolves.toEqual({ ok: true, value: { persona: "agent" } });
    await expect(
      parseDemoSwitchRequest(form("persona=agent&intent=")),
    ).resolves.toEqual({ ok: true, value: { persona: "agent" } });
    await expect(
      parseDemoSwitchRequest(form("persona=owner&intent=mission")),
    ).resolves.toEqual({
      ok: true,
      value: { persona: "owner", intent: "mission" },
    });
    await expect(
      parseDemoSwitchRequest(json({ persona: "customer", intent: "mission" })),
    ).resolves.toEqual({
      ok: true,
      value: { persona: "customer", intent: "mission" },
    });
    await expect(
      parseDemoSwitchRequest(json({ persona: "customer", intent: "" })),
    ).resolves.toEqual({ ok: true, value: { persona: "customer" } });
    await expect(
      parseDemoSwitchRequest(json({ persona: "customer", intent: null })),
    ).resolves.toEqual({ ok: true, value: { persona: "customer" } });

    const multipart = new FormData();
    multipart.append("persona", "agent");
    multipart.append("intent", "mission");
    await expect(
      parseDemoSwitchRequest(
        new Request("http://localhost:3000/api/demo/switch", {
          method: "POST",
          body: multipart,
        }),
      ),
    ).resolves.toEqual({
      ok: true,
      value: { persona: "agent", intent: "mission" },
    });

    for (const bad of [
      form("persona=agent&intent=free"),
      form("persona=agent&intent=MISSION"),
      json({ persona: "agent", intent: "mission " }),
      json({ persona: "agent", intent: 1 }),
      json({ persona: "agent", intent: ["mission"] }),
    ]) {
      await expect(parseDemoSwitchRequest(bad)).resolves.toEqual({
        ok: false,
        field: "intent",
      });
    }

    for (const missingPersona of [
      form("intent=mission"),
      form("persona=admin&intent=mission"),
      json({ intent: "mission" }),
      json({ persona: "admin", intent: "mission" }),
      json([]),
      form("{not-json"),
    ]) {
      await expect(parseDemoSwitchRequest(missingPersona)).resolves.toEqual({
        ok: false,
        field: "persona",
      });
    }

    const badMultipart = new FormData();
    badMultipart.append("persona", "agent");
    badMultipart.append("intent", new Blob(["mission"]), "intent.txt");
    await expect(
      parseDemoSwitchRequest(
        new Request("http://localhost:3000/api/demo/switch", {
          method: "POST",
          body: badMultipart,
        }),
      ),
    ).resolves.toEqual({ ok: false, field: "intent" });
  });

  it("keeps parseDemoPersona as a persona-only wrapper", async () => {
    const request = new Request("http://localhost:3000/api/demo/switch", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "persona=agent&intent=mission",
    });
    await expect(parseDemoPersona(request)).resolves.toBe("agent");

    const invalidIntent = new Request("http://localhost:3000/api/demo/switch", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "persona=agent&intent=other",
    });
    await expect(parseDemoPersona(invalidIntent)).resolves.toBeNull();
  });

  it("builds deterministic .invalid persona emails bound to the assignment", () => {
    const assignmentId = "7c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10";
    const email = demoPersonaEmail(assignmentId, "agent");
    expect(email).toBe(`demo-${assignmentId}-agent@demo.invalid`);
    expect(email.endsWith(".invalid")).toBe(true);
    expect(isDemoPersonaEmailForAssignment(email, assignmentId)).toBe(true);
    expect(
      isDemoPersonaEmailForAssignment(
        demoPersonaEmail(assignmentId, "customer"),
        assignmentId,
      ),
    ).toBe(true);
    expect(
      isDemoPersonaEmailForAssignment(
        demoPersonaEmail(assignmentId, "owner"),
        "11111111-1111-4111-8111-111111111111",
      ),
    ).toBe(false);
    expect(
      isDemoPersonaEmailForAssignment("person@example.test", assignmentId),
    ).toBe(false);
  });
});
