import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));

import { LOCALE_COOKIE_MAX_AGE_SECONDS } from "@/i18n/config";
import { setLocaleAction } from "@/lib/i18n/actions";

const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
};

const COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  maxAge: LOCALE_COOKIE_MAX_AGE_SECONDS,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cookies.mockResolvedValue(cookieStore);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("setLocaleAction", () => {
  it("accepts English and writes exactly the locale cookie", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("I18N_ARABIC_ENABLED", "1");

    await expect(setLocaleAction("en")).resolves.toEqual({ ok: true });

    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    expect(cookieStore.set).toHaveBeenCalledWith("tcktr_locale", "en", {
      ...COOKIE_OPTIONS,
      secure: false,
    });
  });

  it("marks the cookie Secure only in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("I18N_ARABIC_ENABLED", "1");

    await expect(setLocaleAction("en")).resolves.toEqual({ ok: true });

    expect(cookieStore.set).toHaveBeenCalledWith("tcktr_locale", "en", {
      ...COOKIE_OPTIONS,
      secure: true,
    });
  });

  it("accepts Arabic when the Arabic flag is on", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("I18N_ARABIC_ENABLED", "1");

    await expect(setLocaleAction("ar")).resolves.toEqual({ ok: true });

    expect(cookieStore.set).toHaveBeenCalledWith("tcktr_locale", "ar", {
      ...COOKIE_OPTIONS,
      secure: false,
    });
  });

  it.each(["0", ""])(
    "rejects Arabic without touching cookies when the flag is %j",
    async (flag) => {
      vi.stubEnv("I18N_ARABIC_ENABLED", flag);

      await expect(setLocaleAction("ar")).resolves.toEqual({ ok: false });

      expect(mocks.cookies).not.toHaveBeenCalled();
      expect(cookieStore.set).not.toHaveBeenCalled();
    },
  );

  it.each(["pseudo-rtl", "fr", "AR", "", "en-US"])(
    "rejects the unsupported locale %j without touching cookies",
    async (locale) => {
      vi.stubEnv("I18N_ARABIC_ENABLED", "1");

      await expect(setLocaleAction(locale)).resolves.toEqual({ ok: false });

      expect(mocks.cookies).not.toHaveBeenCalled();
      expect(cookieStore.set).not.toHaveBeenCalled();
    },
  );

  it("never redirects", async () => {
    const source = await readFile("lib/i18n/actions.ts", "utf8");

    expect(source).not.toContain("next/navigation");
    expect(source).not.toMatch(/\bredirect\s*\(/);
  });
});
