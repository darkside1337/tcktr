import { describe, expect, it } from "vitest";
import {
  DEMO_AUTH_COOKIE,
  MAX_AUTH_COOKIE_CHUNKS,
  REAL_AUTH_COOKIE,
  authCookieNameForMode,
  clearAuthCookiesForBase,
  clearLegacyAuthCookies,
  clearModeAuthCookies,
  collectAuthCookieNames,
  isAuthCookieNameForMode,
  isCookieNameForBase,
  legacyCookieClearStatements,
  legacyDefaultAuthCookieName,
} from "@/lib/auth/cookies";

describe("auth cookie names", () => {
  it("uses distinct explicit real and demo storage keys", () => {
    expect(authCookieNameForMode("real")).toBe(REAL_AUTH_COOKIE);
    expect(authCookieNameForMode("demo")).toBe(DEMO_AUTH_COOKIE);
    expect(REAL_AUTH_COOKIE).toBe("tcktr-real-auth-token");
    expect(DEMO_AUTH_COOKIE).toBe("tcktr-demo-auth-token");
    expect(REAL_AUTH_COOKIE).not.toBe(DEMO_AUTH_COOKIE);
  });

  it("derives the legacy default name from the project ref", () => {
    expect(legacyDefaultAuthCookieName("https://127.0.0.1:54321")).toBe(
      "sb-127-auth-token",
    );
    expect(legacyDefaultAuthCookieName("https://abc.supabase.co")).toBe(
      "sb-abc-auth-token",
    );
    expect(legacyDefaultAuthCookieName("not a url")).toBeNull();
  });

  it("matches exact mode base, chunks and PKCE names only", () => {
    for (const suffix of [
      "",
      ".0",
      ".1",
      ".31",
      "-code-verifier",
      "-code-verifier.2",
      "-flow-abcdefgh-code-verifier",
      "-flows-code-verifier",
    ]) {
      expect(
        isAuthCookieNameForMode(`${REAL_AUTH_COOKIE}${suffix}`, "real"),
      ).toBe(true);
      expect(
        isAuthCookieNameForMode(`${DEMO_AUTH_COOKIE}${suffix}`, "demo"),
      ).toBe(true);
    }
    expect(isAuthCookieNameForMode(REAL_AUTH_COOKIE, "demo")).toBe(false);
    expect(isAuthCookieNameForMode(DEMO_AUTH_COOKIE, "real")).toBe(false);
    expect(isAuthCookieNameForMode("sb-127-auth-token", "real")).toBe(false);
    expect(isAuthCookieNameForMode("sb-127-auth-token", "demo")).toBe(false);
    expect(isAuthCookieNameForMode("tcktr_demo_assignment", "demo")).toBe(
      false,
    );
    expect(
      isCookieNameForBase("sb-127-auth-token.0", "sb-127-auth-token"),
    ).toBe(true);
  });

  it("enumerates base, all chunks and the verifier (+chunks) even when absent", () => {
    const names = collectAuthCookieNames(REAL_AUTH_COOKIE);
    expect(names).toContain(REAL_AUTH_COOKIE);
    expect(names).toContain(`${REAL_AUTH_COOKIE}.0`);
    expect(names).toContain(`${REAL_AUTH_COOKIE}.1`);
    expect(names).toContain(`${REAL_AUTH_COOKIE}.2`);
    expect(names).toContain(
      `${REAL_AUTH_COOKIE}.${MAX_AUTH_COOKIE_CHUNKS - 1}`,
    );
    expect(names).toContain(`${REAL_AUTH_COOKIE}-code-verifier`);
    expect(names).toContain(`${REAL_AUTH_COOKIE}-code-verifier.0`);
    expect(names.every((name) => !name.startsWith("sb-"))).toBe(true);
  });
});

describe("precise cookie clearing", () => {
  it("demo exit clears only demo namespace names, not real or legacy", () => {
    const writes = clearModeAuthCookies(
      "demo",
      [
        { name: REAL_AUTH_COOKIE, value: "real" },
        { name: `${REAL_AUTH_COOKIE}.0`, value: "real0" },
        { name: DEMO_AUTH_COOKIE, value: "demo" },
        { name: `${DEMO_AUTH_COOKIE}.0`, value: "d0" },
        { name: `${DEMO_AUTH_COOKIE}.1`, value: "d1" },
        { name: `${DEMO_AUTH_COOKIE}.2`, value: "d2" },
        { name: "sb-127-auth-token", value: "legacy" },
        { name: "tcktr_demo_assignment", value: "token" },
      ],
      false,
    );
    const names = writes.map((write) => write.name);
    expect(names).toContain(DEMO_AUTH_COOKIE);
    expect(names).toContain(`${DEMO_AUTH_COOKIE}.0`);
    expect(names).toContain(`${DEMO_AUTH_COOKIE}.1`);
    expect(names).toContain(`${DEMO_AUTH_COOKIE}.2`);
    expect(names).toContain(`${DEMO_AUTH_COOKIE}-code-verifier`);
    expect(names).toContain(`${DEMO_AUTH_COOKIE}-code-verifier.0`);
    expect(names).not.toContain(REAL_AUTH_COOKIE);
    expect(names).not.toContain(`${REAL_AUTH_COOKIE}.0`);
    expect(names).not.toContain("sb-127-auth-token");
    expect(names).not.toContain("tcktr_demo_assignment");
    for (const write of writes) {
      expect(write.value).toBe("");
      expect(write.options).toMatchObject({
        httpOnly: false,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
        secure: false,
      });
      expect(write.options.expires).toEqual(new Date(0));
    }
  });

  it("legacy cleanup clears only legacy base/chunks/verifier and preserves named cookies", () => {
    const writes = clearLegacyAuthCookies(
      [
        { name: "sb-127-auth-token", value: "legacy" },
        { name: "sb-127-auth-token.0", value: "legacy0" },
        { name: "sb-127-auth-token-code-verifier", value: "verifier" },
        { name: REAL_AUTH_COOKIE, value: "real" },
        { name: DEMO_AUTH_COOKIE, value: "demo" },
      ],
      false,
      "sb-127-auth-token",
    );
    const names = writes.map((write) => write.name);
    expect(names).toContain("sb-127-auth-token");
    expect(names).toContain("sb-127-auth-token.0");
    expect(names).toContain("sb-127-auth-token.1");
    expect(names).toContain("sb-127-auth-token.2");
    expect(names).toContain("sb-127-auth-token-code-verifier");
    expect(names).toContain("sb-127-auth-token-code-verifier.0");
    expect(names).not.toContain(REAL_AUTH_COOKIE);
    expect(names).not.toContain(DEMO_AUTH_COOKIE);
    expect(names.every((name) => name.startsWith("sb-127-auth-token"))).toBe(
      true,
    );
  });

  it("never enumerates unrelated sb-* prefix names", () => {
    const writes = clearAuthCookiesForBase("tcktr-real-auth-token", [
      { name: "sb-other-project-auth-token", value: "other" },
      { name: "sb-127-auth-token", value: "legacy" },
    ]);
    expect(writes.map((write) => write.name)).toEqual(
      expect.not.arrayContaining(["sb-other-project-auth-token"]),
    );
    expect(writes.every((write) => write.name.startsWith("tcktr-real-"))).toBe(
      true,
    );
  });
});

describe("browser legacy cookie clearing", () => {
  it("enumerates legacy base, chunks and verifier deletions without named cookies", () => {
    const statements = legacyCookieClearStatements(
      ["sb-127-auth-token", "tcktr-real-auth-token"],
      "sb-127-auth-token",
    );
    const names = statements.map((statement) => statement.split("=")[0]);
    expect(names).toContain("sb-127-auth-token");
    expect(names).toContain("sb-127-auth-token.0");
    expect(names).toContain("sb-127-auth-token.1");
    expect(names).toContain("sb-127-auth-token-code-verifier");
    expect(names).not.toContain(REAL_AUTH_COOKIE);
    expect(names).not.toContain(DEMO_AUTH_COOKIE);
    for (const statement of statements) {
      expect(statement).toContain("Max-Age=0");
      expect(statement).toContain("Path=/");
    }
    expect(legacyCookieClearStatements([], null)).toEqual([]);
  });
});
