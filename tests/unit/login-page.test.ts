import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  getVerifiedClaims: vi.fn(),
  getVerifiedUser: vi.fn(),
  loginView: vi.fn(() => null),
  isLanguageSwitcherVisible: vi.fn(),
  getAppLocale: vi.fn(),
  LocaleSwitcher: vi.fn(() => null),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
  getVerifiedUser: mocks.getVerifiedUser,
}));

vi.mock("@/i18n/server-config", () => ({
  isLanguageSwitcherVisible: mocks.isLanguageSwitcherVisible,
}));

vi.mock("@/lib/i18n/request-locale", () => ({
  getAppLocale: mocks.getAppLocale,
}));

vi.mock("@/components/shared/locale-switcher", () => ({
  LocaleSwitcher: mocks.LocaleSwitcher,
}));

vi.mock("@/features/auth/components/login-view", () => ({
  LoginView: mocks.loginView,
  parseLoginReason: (value: string | string[] | undefined) =>
    (Array.isArray(value) ? value[0] : value) === "account-deleted"
      ? "account-deleted"
      : undefined,
  resolveNextPath: () => undefined,
}));

import LoginPage from "@/app/(auth)/login/page";

function props(searchParams: Record<string, string> = {}) {
  return { searchParams: Promise.resolve(searchParams) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.getVerifiedClaims.mockResolvedValue({ sub: "user-1" });
  mocks.getVerifiedUser.mockResolvedValue({ id: "user-1" });
  mocks.isLanguageSwitcherVisible.mockReturnValue(false);
  mocks.getAppLocale.mockResolvedValue("en");
});

describe("P-01 login redirect gate", () => {
  it("redirects a verified session to organisations", async () => {
    await expect(LoginPage(props())).rejects.toThrow("redirect:/organisations");
    expect(mocks.getVerifiedUser).toHaveBeenCalledTimes(1);
  });

  it("renders login when local claims verify but the Auth user is gone", async () => {
    mocks.getVerifiedUser.mockResolvedValue(null);

    const view = await LoginPage(props());

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(view).toMatchObject({ type: mocks.loginView });
  });

  it("keeps the account-deleted notice even when claims remain", async () => {
    mocks.getVerifiedUser.mockResolvedValue(null);

    const view = await LoginPage(props({ reason: "account-deleted" }));

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(view).toMatchObject({
      type: mocks.loginView,
      props: expect.objectContaining({ reason: "account-deleted" }),
    });
  });

  it("renders login without any claims", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    const view = await LoginPage(props());

    expect(mocks.getVerifiedUser).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(view).toMatchObject({ type: mocks.loginView });
  });

  it("shows the language switcher with the current locale when the flag is on", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);
    mocks.isLanguageSwitcherVisible.mockReturnValue(true);
    mocks.getAppLocale.mockResolvedValue("ar");

    const view = await LoginPage(props());

    const switcher = view.props.languageSwitcher as ReactElement<
      Record<string, unknown>
    >;
    expect(switcher.type).toBe(mocks.LocaleSwitcher);
    expect(switcher.props).toEqual({ locale: "ar", label: "Language" });
  });

  it("hides the language switcher when the flag is off", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    const view = await LoginPage(props());

    expect(view.props.languageSwitcher).toBeUndefined();
    expect(mocks.getAppLocale).not.toHaveBeenCalled();
  });
});
