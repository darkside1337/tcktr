import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nextConfig } from "@/next.config";

const ENV_KEYS = [
  "DEMO_ENABLED",
  "DEMO_SIGN_IN_URL",
  "NEXT_PUBLIC_APP_URL",
] as const;

const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  vi.resetModules();
});

async function evaluateConfig() {
  vi.resetModules();
  return import("@/next.config");
}

describe("next.config headers", () => {
  it("allows the 3 MB avatar server-action body limit", () => {
    expect(nextConfig.experimental?.serverActions?.bodySizeLimit).toBe("3mb");
  });

  it("applies security headers to all routes", async () => {
    const headers = await nextConfig.headers!();

    expect(headers).toEqual([
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ]);
  });
});

describe("next.config DEMO_SIGN_IN_URL validation", () => {
  it("throws at config evaluation when DEMO_ENABLED=1 and DEMO_SIGN_IN_URL is invalid", async () => {
    process.env.DEMO_ENABLED = "1";
    process.env.DEMO_SIGN_IN_URL = "javascript:alert(1)";
    process.env.NEXT_PUBLIC_APP_URL = "https://tcktr.example.com";

    await expect(evaluateConfig()).rejects.toThrow(/DEMO_SIGN_IN_URL|invalid/i);
  });

  it("throws for a missing-app-origin configuration", async () => {
    process.env.DEMO_ENABLED = "1";
    process.env.DEMO_SIGN_IN_URL = "/login";
    delete process.env.NEXT_PUBLIC_APP_URL;

    await expect(evaluateConfig()).rejects.toThrow(/DEMO_SIGN_IN_URL|invalid/i);
  });

  it("does not throw when DEMO_ENABLED=1 and a hosted /login value is valid", async () => {
    process.env.DEMO_ENABLED = "1";
    process.env.DEMO_SIGN_IN_URL = "/login";
    process.env.NEXT_PUBLIC_APP_URL = "https://tcktr.example.com";

    await expect(evaluateConfig()).resolves.toHaveProperty("nextConfig");
  });

  it("does not throw when DEMO_ENABLED=0 even with invalid DEMO_SIGN_IN_URL", async () => {
    process.env.DEMO_ENABLED = "0";
    process.env.DEMO_SIGN_IN_URL = "javascript:alert(1)";

    await expect(evaluateConfig()).resolves.toHaveProperty("nextConfig");
  });

  it("does not throw when DEMO_ENABLED=1 and DEMO_SIGN_IN_URL is unset", async () => {
    process.env.DEMO_ENABLED = "1";

    await expect(evaluateConfig()).resolves.toHaveProperty("nextConfig");
  });

  it("does not throw when DEMO_ENABLED=1 and a local /login value is valid", async () => {
    process.env.DEMO_ENABLED = "1";
    process.env.DEMO_SIGN_IN_URL = "/login";
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

    await expect(evaluateConfig()).resolves.toHaveProperty("nextConfig");
  });
});
