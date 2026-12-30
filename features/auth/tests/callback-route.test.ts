import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  redirect: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  getClaims: vi.fn(),
  signOut: vi.fn(),
  classifyCurrentIdentity: vi.fn(),
}));

// The route imports resolveNextPath from login-view, whose "@/…" UI imports
// Vitest cannot resolve; stub the presentational pieces only so the real
// resolveNextPath still runs. LoginView itself is never rendered here.
vi.mock("@/components/shared/auth-card", () => ({ AuthCard: () => null }));
vi.mock("@/components/shared/auth-shell", () => ({ AuthShell: () => null }));
vi.mock("@/components/shared/google-button", () => ({
  GoogleButton: () => null,
}));
vi.mock("@/components/shared/inline-notice", () => ({
  InlineNotice: () => null,
}));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/server", () => ({
  createServerSupabaseClient: mocks.createServerSupabaseClient,
  createRealServerSupabaseClient: mocks.createServerSupabaseClient,
}));
vi.mock("@/lib/auth/identity", () => ({
  classifyCurrentIdentity: mocks.classifyCurrentIdentity,
  isRealIdentity: (identity: { status?: string } | null) =>
    identity?.status === "real",
}));

import { GET } from "@/app/auth/callback/route";
import { LOCALE_COOKIE_NAME } from "@/i18n/config";
import { INVITE_RETURN_COOKIE } from "@/proxy";

const cookieStore = {
  get: vi.fn(
    (_name: string): { name: string; value: string } | undefined => undefined,
  ),
  getAll: vi.fn((): { name: string; value: string }[] => []),
  set: vi.fn(),
  delete: vi.fn(),
};

function callRoute(query: string) {
  return GET(new NextRequest(`http://localhost/auth/callback${query}`));
}

async function expectRedirectTo(query: string, href: string) {
  await expect(callRoute(query)).rejects.toThrow("NEXT_REDIRECT");
  expect(mocks.redirect).toHaveBeenCalledTimes(1);
  expect(mocks.redirect).toHaveBeenCalledWith(href);
}

// No session may be attempted, and no cookie written or cleared, when the
// provider already reported an error or never sent a code.
function expectNoSessionAttempt() {
  expect(mocks.cookies).not.toHaveBeenCalled();
  expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
  expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
  expect(cookieStore.set).not.toHaveBeenCalled();
  expect(cookieStore.delete).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((href: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), {
      digest: `NEXT_REDIRECT;replace;${href};307;`,
    });
  });
  mocks.cookies.mockResolvedValue(cookieStore);
  cookieStore.get.mockReturnValue(undefined);
  mocks.createServerSupabaseClient.mockReturnValue({
    auth: {
      exchangeCodeForSession: mocks.exchangeCodeForSession,
      getClaims: mocks.getClaims,
      signOut: mocks.signOut,
    },
  });
  mocks.getClaims.mockResolvedValue({
    data: { claims: { sub: "real-user" } },
  });
  mocks.classifyCurrentIdentity.mockResolvedValue({ status: "real" });
});

describe("GET /auth/callback", () => {
  it("redirects to /login?reason=cancelled when the user cancels at the provider", async () => {
    await expectRedirectTo(
      "?error=access_denied&code=ignored-code",
      "/login?reason=cancelled",
    );

    expectNoSessionAttempt();
  });

  it("preserves a safe next path on the cancelled redirect", async () => {
    await expectRedirectTo(
      "?error=access_denied&next=/organisations",
      "/login?reason=cancelled&next=%2Forganisations",
    );

    expectNoSessionAttempt();
  });

  it("redirects to /login?reason=provider-error for other provider errors", async () => {
    await expectRedirectTo(
      "?error=server_error&code=ignored-code",
      "/login?reason=provider-error",
    );

    expectNoSessionAttempt();
  });

  it("redirects to /login?reason=provider-error when the code is missing", async () => {
    await expectRedirectTo("", "/login?reason=provider-error");

    expectNoSessionAttempt();
  });

  it("drops an unsafe next path on the provider-error redirect", async () => {
    await expectRedirectTo(
      "?next=https://evil.example/phish",
      "/login?reason=provider-error",
    );

    expectNoSessionAttempt();
  });

  it("redirects to /login?reason=provider-error when the code exchange fails", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      error: { status: 400, message: "Invalid code" },
    });

    await expectRedirectTo("?code=bad-code", "/login?reason=provider-error");

    expect(mocks.cookies).toHaveBeenCalledTimes(1);
    expect(mocks.createServerSupabaseClient).toHaveBeenCalledWith(cookieStore);
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("bad-code");
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(cookieStore.delete).not.toHaveBeenCalled();
  });

  it("redirects to /login?reason=rate-limited when the exchange is rate-limited", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      error: { status: 429, message: "Too many requests" },
    });

    await expectRedirectTo(
      "?code=some-code&next=/organisations",
      "/login?reason=rate-limited&next=%2Forganisations",
    );

    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("some-code");
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(cookieStore.delete).not.toHaveBeenCalled();
  });

  it("redirects to /organisations after a successful exchange with no next", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });

    await expectRedirectTo("?code=good-code", "/organisations");

    expect(mocks.cookies).toHaveBeenCalledTimes(1);
    expect(mocks.createServerSupabaseClient).toHaveBeenCalledWith(cookieStore);
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("good-code");
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(cookieStore.delete).toHaveBeenCalledTimes(1);
    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
  });

  it("honours a safe next path after a successful exchange", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });

    await expectRedirectTo(
      "?code=good-code&next=/organisations/acme/tickets",
      "/organisations/acme/tickets",
    );

    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
  });

  it("falls back to /organisations for an unsafe next after a successful exchange", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });

    await expectRedirectTo(
      "?code=good-code&next=https://evil.example/phish",
      "/organisations",
    );

    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
  });

  it("redirects to the invite path and consumes the invite cookie after a successful exchange", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const invitePath = `/invite/${"a".repeat(43)}`;
    cookieStore.get.mockReturnValue({
      name: INVITE_RETURN_COOKIE,
      value: invitePath,
    });

    await expectRedirectTo("?code=good-code", invitePath);

    expect(cookieStore.get).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
    expect(cookieStore.delete).toHaveBeenCalledTimes(1);
    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
  });

  it("prefers the invite path over next and still consumes the invite cookie", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const invitePath = `/invite/${"b".repeat(43)}`;
    cookieStore.get.mockReturnValue({
      name: INVITE_RETURN_COOKIE,
      value: invitePath,
    });

    await expectRedirectTo(
      "?code=good-code&next=/organisations/acme/tickets",
      invitePath,
    );

    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
  });

  it("ignores a malformed invite cookie, deletes it, and keeps next", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    cookieStore.get.mockReturnValue({
      name: INVITE_RETURN_COOKIE,
      value: "/invite/short",
    });

    await expectRedirectTo(
      "?code=good-code&next=/organisations",
      "/organisations",
    );

    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
  });

  it("ignores an off-origin invite cookie, deletes it, and falls back to /organisations", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    cookieStore.get.mockReturnValue({
      name: INVITE_RETURN_COOKIE,
      value: `https://evil.example/invite/${"c".repeat(43)}`,
    });

    await expectRedirectTo("?code=good-code", "/organisations");

    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
  });

  it("keeps the locale cookie while consuming the invite-return cookie", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    const invitePath = `/invite/${"d".repeat(43)}`;
    cookieStore.get.mockImplementation((name: string) => {
      if (name === INVITE_RETURN_COOKIE) return { name, value: invitePath };
      if (name === LOCALE_COOKIE_NAME) return { name, value: "ar" };
      return undefined;
    });

    await expectRedirectTo("?code=good-code", invitePath);

    // Only the invite handoff is one-shot; the locale outlives the callback.
    expect(cookieStore.delete).toHaveBeenCalledTimes(1);
    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
    expect(cookieStore.delete).not.toHaveBeenCalledWith(LOCALE_COOKIE_NAME);
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("leaves the locale cookie untouched on the login callback path", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    cookieStore.get.mockImplementation((name: string) =>
      name === LOCALE_COOKIE_NAME ? { name, value: "ar" } : undefined,
    );

    await expectRedirectTo("?code=good-code", "/organisations");

    expect(cookieStore.delete).toHaveBeenCalledTimes(1);
    expect(cookieStore.delete).toHaveBeenCalledWith(INVITE_RETURN_COOKIE);
    expect(cookieStore.delete).not.toHaveBeenCalledWith(LOCALE_COOKIE_NAME);
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});
