import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  redirect: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  exchangeCodeForSession: vi.fn(),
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
vi.mock("../../../lib/auth/server", () => ({
  createServerSupabaseClient: mocks.createServerSupabaseClient,
}));

import { GET } from "../../../app/auth/callback/route";

const cookieStore = {
  get: vi.fn(() => undefined),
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
  mocks.createServerSupabaseClient.mockReturnValue({
    auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
  });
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
});
