import { afterEach, describe, expect, it, vi } from "vitest";

const ENV_KEY = "NEXT_DIST_DIR";
let saved: string | undefined;

afterEach(() => {
  if (saved === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = saved;
  }
  vi.resetModules();
});

async function loadConfig() {
  const mod = await import("../../next.config");
  return mod.nextConfig;
}

describe("next.config distDir", () => {
  it("defaults to .next when NEXT_DIST_DIR is not set", async () => {
    saved = process.env[ENV_KEY];
    delete process.env[ENV_KEY];
    vi.resetModules();

    const config = await loadConfig();

    expect(config.distDir).toBe(".next");
  });

  it("uses NEXT_DIST_DIR when set", async () => {
    saved = process.env[ENV_KEY];
    process.env[ENV_KEY] = ".next-prod";
    vi.resetModules();

    const config = await loadConfig();

    expect(config.distDir).toBe(".next-prod");
  });
});
