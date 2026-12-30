import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  redirect: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  signOut: vi.fn(),
  getClaims: vi.fn(),
  classifyIdentity: vi.fn(),
  cookieSet: vi.fn(),
  cookieDelete: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/proxy", () => ({
  INVITE_RETURN_COOKIE: "tcktr_invite_return",
  inviteReturnPath: (value: string | undefined) => value ?? null,
}));
vi.mock("@/lib/auth/server", () => ({
  createRealServerSupabaseClient: () => ({
    auth: {
      exchangeCodeForSession: mocks.exchangeCodeForSession,
      signOut: mocks.signOut,
      getClaims: mocks.getClaims,
    },
  }),
}));
vi.mock("@/lib/auth/identity", () => ({
  classifyCurrentIdentity: mocks.classifyIdentity,
  isRealIdentity: (identity: { status?: string } | null) =>
    identity?.status === "real",
}));
vi.mock("@/features/auth/components/login-view", () => ({
  resolveNextPath: (value: string | null) => value ?? undefined,
}));

import { GET } from "@/app/auth/callback/route";
import { REAL_AUTH_COOKIE } from "@/lib/auth/cookies";

function request(url = "http://localhost/auth/callback?code=abc") {
  return { url } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cookies.mockResolvedValue({
    getAll: () => [{ name: REAL_AUTH_COOKIE, value: "real" }],
    set: mocks.cookieSet,
    delete: mocks.cookieDelete,
    get: () => undefined,
  });
  mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.getClaims.mockResolvedValue({
    data: { claims: { sub: "user-1" } },
  });
  mocks.redirect.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("real auth callback identity classification", () => {
  it("never authenticates a positively identified demo/legacy identity", async () => {
    for (const status of ["legacy_demo", "active_demo", "orphan_demo"]) {
      vi.clearAllMocks();
      mocks.cookies.mockResolvedValue({
        getAll: () => [
          { name: REAL_AUTH_COOKIE, value: "real" },
          { name: `${REAL_AUTH_COOKIE}.0`, value: "chunk" },
        ],
        set: mocks.cookieSet,
        delete: mocks.cookieDelete,
        get: () => undefined,
      });
      mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
      mocks.signOut.mockResolvedValue({ error: null });
      mocks.getClaims.mockResolvedValue({
        data: { claims: { sub: "demo-user" } },
      });
      mocks.redirect.mockImplementation((path: string) => {
        throw new Error(`REDIRECT:${path}`);
      });
      mocks.classifyIdentity.mockResolvedValue({
        status,
        assignmentId: null,
        organizationId: null,
        organizationSlug: null,
        persona: null,
        assignmentState: null,
        idleExpiresAt: null,
        expiresAt: null,
      });

      await expect(GET(request())).rejects.toThrow(
        "REDIRECT:/login?reason=session-expired",
      );
      expect(mocks.signOut).toHaveBeenCalled();
      const clearedNames = mocks.cookieSet.mock.calls.map(([name]) => name);
      expect(clearedNames).toContain(REAL_AUTH_COOKIE);
      expect(clearedNames).toContain(`${REAL_AUTH_COOKIE}.0`);
      expect(clearedNames).toContain(`${REAL_AUTH_COOKIE}.1`);
      expect(
        clearedNames.every((name) => name.startsWith(REAL_AUTH_COOKIE)),
      ).toBe(true);
    }
  });

  it("continues to /organisations only when the exchanged identity is real", async () => {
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
    await expect(GET(request())).rejects.toThrow("REDIRECT:/organisations");
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.cookieSet).not.toHaveBeenCalled();
  });
});
