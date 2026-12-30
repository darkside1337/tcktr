import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRealVerifiedClaims: vi.fn(),
  getDemoVerifiedClaims: vi.fn(),
  redirect: vi.fn(),
  isDemoEnabled: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({
  getRealVerifiedClaims: mocks.getRealVerifiedClaims,
  getDemoVerifiedClaims: mocks.getDemoVerifiedClaims,
}));
vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
}));
vi.mock("@/lib/demo/sign-in-link", () => ({
  getDemoSignInHref: () => "/login",
}));
vi.mock("@/features/demo/components/lobby", () => ({
  Lobby: (props: unknown) => ({ type: "Lobby", props }),
  LobbyUnavailable: (props: unknown) => ({ type: "LobbyUnavailable", props }),
  parseLobbyState: (value: unknown) =>
    value === "expired" || value === "busy" || value === "paused"
      ? value
      : null,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import HomePage from "@/app/page";
import DemoLobbyPage from "@/app/demo/page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("root routing", () => {
  it("redirects an authenticated real user to /organisations even when demo is enabled", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.getRealVerifiedClaims.mockResolvedValue({
      sub: "real-user",
      claims: { sub: "real-user" },
    });

    await expect(
      HomePage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("REDIRECT:/organisations");
  });

  it("renders the showcase lobby for a visitor when demo is enabled", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.getRealVerifiedClaims.mockResolvedValue(null);

    await HomePage({ searchParams: Promise.resolve({}) });

    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("redirects a visitor to /login when demo is disabled", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);
    mocks.getRealVerifiedClaims.mockResolvedValue(null);

    await expect(
      HomePage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("REDIRECT:/login");
  });
});

describe("demo lobby route", () => {
  it("returns notFound for /demo when DEMO_ENABLED is off", async () => {
    mocks.isDemoEnabled.mockReturnValue(false);
    await expect(
      DemoLobbyPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NOT_FOUND");
  });

  it("renders the explicit demo lobby without reading the real session", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    await DemoLobbyPage({ searchParams: Promise.resolve({}) });
    expect(mocks.getRealVerifiedClaims).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("route namespace topology", () => {
  it("removes the legacy /api/demo/* handlers entirely", () => {
    for (const name of ["start", "switch", "reset", "exit"]) {
      expect(existsSync(`app/api/demo/${name}/route.ts`)).toBe(false);
      expect(existsSync(`app/demo/api/${name}/route.ts`)).toBe(true);
    }
    expect(existsSync("app/demo/api/notifications/route.ts")).toBe(true);
    expect(
      existsSync("app/demo/api/attachments/[attachmentId]/download/route.ts"),
    ).toBe(true);
    expect(existsSync("app/demo/api/avatars/[userId]/route.ts")).toBe(true);
    expect(existsSync("app/demo/o/[orgSlug]/layout.tsx")).toBe(true);
    expect(existsSync("app/demo/o/[orgSlug]/page.tsx")).toBe(true);
  });
});
