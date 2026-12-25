import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemoEnabled, isDemoUploadsEnabled } from "@/lib/demo/config";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("demo config", () => {
  it("keeps the flags server-only", () => {
    const source = readFileSync("lib/demo/config.ts", "utf8");
    expect(source).toContain('import "server-only"');
    expect(source).not.toContain("NEXT_PUBLIC_DEMO");
  });

  it("enables demo mode only for DEMO_ENABLED=1", () => {
    vi.stubEnv("DEMO_ENABLED", "1");
    expect(isDemoEnabled()).toBe(true);

    for (const value of ["0", "true", "", undefined]) {
      if (value === undefined) {
        vi.stubEnv("DEMO_ENABLED", "");
      } else {
        vi.stubEnv("DEMO_ENABLED", value);
      }
      expect(isDemoEnabled()).toBe(false);
    }
  });

  it("enables uploads only for DEMO_UPLOADS_ENABLED=1", () => {
    vi.stubEnv("DEMO_UPLOADS_ENABLED", "1");
    expect(isDemoUploadsEnabled()).toBe(true);

    for (const value of ["0", "true", "", undefined]) {
      if (value === undefined) {
        vi.stubEnv("DEMO_UPLOADS_ENABLED", "");
      } else {
        vi.stubEnv("DEMO_UPLOADS_ENABLED", value);
      }
      expect(isDemoUploadsEnabled()).toBe(false);
    }
  });
});
