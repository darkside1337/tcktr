import { afterEach, describe, expect, it, vi } from "vitest";

import { isArabicEnabled, isPseudoRtlEnabled } from "@/i18n/server-config";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isPseudoRtlEnabled", () => {
  it("is enabled outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(isPseudoRtlEnabled()).toBe(true);

    vi.stubEnv("NODE_ENV", "test");
    expect(isPseudoRtlEnabled()).toBe(true);
  });

  it("is disabled in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(isPseudoRtlEnabled()).toBe(false);
  });
});

describe("isArabicEnabled", () => {
  it("reads the boolean flag from the environment", () => {
    vi.stubEnv("I18N_ARABIC_ENABLED", "true");
    expect(isArabicEnabled()).toBe(true);

    vi.stubEnv("I18N_ARABIC_ENABLED", "1");
    expect(isArabicEnabled()).toBe(true);

    vi.stubEnv("I18N_ARABIC_ENABLED", "0");
    expect(isArabicEnabled()).toBe(false);

    vi.stubEnv("I18N_ARABIC_ENABLED", "");
    expect(isArabicEnabled()).toBe(false);
  });
});
