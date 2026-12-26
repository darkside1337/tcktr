import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  resolve: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("@/features/demo/server/assignments", () => ({
  resolveDemoAssignment: mocks.resolve,
}));

import {
  DEMO_ASSIGNMENT_COOKIE,
  DEMO_TOUR_COOKIE,
} from "@/features/demo/server/cookies";
import { DEMO_LIMITS } from "@/features/demo/domain";
import { hashDemoToken } from "@/features/demo/server/request";
import { setDemoTourModeAction } from "@/features/demo/server/tour-actions";

const TOKEN = "a".repeat(43);
const NOW = new Date("2026-12-25T12:00:00.000Z");

const assignment = {
  assignmentId: "8c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationId: "9c0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  organizationSlug: "harbour-supply",
  personaUserIds: {
    customer: "ac0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
    agent: "bc0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
    owner: "cc0f9a84-4b7c-4bb2-9eb3-2c4f1e4f7a10",
  },
  idleExpiresAt: "2026-12-25T12:05:00.000Z",
  expiresAt: "2026-12-25T12:30:00.000Z",
};

const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
};

const originalDemoEnabled = process.env.DEMO_ENABLED;

function stubAssignmentCookie(value?: string) {
  cookieStore.get.mockReturnValue(
    value === undefined ? undefined : { name: DEMO_ASSIGNMENT_COOKIE, value },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  process.env.DEMO_ENABLED = "1";
  cookieStore.get.mockReturnValue(undefined);
  mocks.cookies.mockResolvedValue(cookieStore);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  if (originalDemoEnabled === undefined) {
    delete process.env.DEMO_ENABLED;
  } else {
    process.env.DEMO_ENABLED = originalDemoEnabled;
  }
});

describe("setDemoTourModeAction", () => {
  it("sets the assignment-bound free cookie with the remaining server time", async () => {
    stubAssignmentCookie(TOKEN);
    mocks.resolve.mockResolvedValue(assignment);

    await expect(setDemoTourModeAction("free")).resolves.toEqual({ ok: true });

    expect(cookieStore.get).toHaveBeenCalledWith(DEMO_ASSIGNMENT_COOKIE);
    expect(mocks.resolve).toHaveBeenCalledWith({
      tokenHash: hashDemoToken(TOKEN),
      touch: false,
    });
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    expect(cookieStore.set).toHaveBeenCalledWith(
      DEMO_TOUR_COOKIE,
      `free:${assignment.assignmentId}`,
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 300,
        secure: false,
      },
    );
  });

  it("caps the maxAge at the absolute demo TTL and marks Secure in production", async () => {
    stubAssignmentCookie(TOKEN);
    mocks.resolve.mockResolvedValue({
      ...assignment,
      idleExpiresAt: "2030-01-01T00:00:00.000Z",
      expiresAt: "2030-01-01T00:00:00.000Z",
    });
    vi.stubEnv("NODE_ENV", "production");

    await expect(setDemoTourModeAction("free")).resolves.toEqual({ ok: true });

    expect(cookieStore.set).toHaveBeenCalledWith(
      DEMO_TOUR_COOKIE,
      `free:${assignment.assignmentId}`,
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: DEMO_LIMITS.absoluteTtlSeconds,
        secure: true,
      },
    );
  });

  it("clears the tour cookie on resume", async () => {
    stubAssignmentCookie(TOKEN);
    mocks.resolve.mockResolvedValue(assignment);

    await expect(setDemoTourModeAction("resume")).resolves.toEqual({
      ok: true,
    });

    expect(mocks.resolve).toHaveBeenCalledWith({
      tokenHash: hashDemoToken(TOKEN),
      touch: false,
    });
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    expect(cookieStore.set).toHaveBeenCalledWith(DEMO_TOUR_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      secure: false,
    });
  });

  it.each(["explore", "FREE", "resume ", "", undefined])(
    "rejects runtime mode %j without reading cookies or assigning",
    async (mode) => {
      await expect(
        setDemoTourModeAction(mode as "free" | "resume"),
      ).resolves.toEqual({ ok: false });

      expect(mocks.cookies).not.toHaveBeenCalled();
      expect(cookieStore.set).not.toHaveBeenCalled();
      expect(mocks.resolve).not.toHaveBeenCalled();
    },
  );

  it("rejects when demo mode is disabled without touching cookies", async () => {
    delete process.env.DEMO_ENABLED;
    stubAssignmentCookie(TOKEN);

    await expect(setDemoTourModeAction("free")).resolves.toEqual({
      ok: false,
    });

    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("rejects missing or malformed assignment tokens without writes", async () => {
    for (const value of [undefined, "", "short", "!".repeat(43)]) {
      cookieStore.set.mockClear();
      mocks.resolve.mockClear();
      stubAssignmentCookie(value);

      await expect(setDemoTourModeAction("free")).resolves.toEqual({
        ok: false,
      });
      await expect(setDemoTourModeAction("resume")).resolves.toEqual({
        ok: false,
      });

      expect(mocks.resolve).not.toHaveBeenCalled();
      expect(cookieStore.set).not.toHaveBeenCalled();
    }
  });

  it("rejects expired or unknown assignments without writes", async () => {
    stubAssignmentCookie(TOKEN);
    mocks.resolve.mockResolvedValue(null);

    await expect(setDemoTourModeAction("free")).resolves.toEqual({
      ok: false,
    });
    await expect(setDemoTourModeAction("resume")).resolves.toEqual({
      ok: false,
    });

    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("rejects a free write when the assignment has no remaining time", async () => {
    stubAssignmentCookie(TOKEN);
    mocks.resolve.mockResolvedValue({
      ...assignment,
      idleExpiresAt: "2026-12-25T11:59:00.000Z",
      expiresAt: "2026-12-25T11:59:00.000Z",
    });

    await expect(setDemoTourModeAction("free")).resolves.toEqual({
      ok: false,
    });

    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("never redirects and reads no URL, query or localStorage state", async () => {
    const source = await readFile(
      "features/demo/server/tour-actions.ts",
      "utf8",
    );

    expect(source.startsWith('"use server";')).toBe(true);
    expect(source).not.toContain("next/navigation");
    expect(source).not.toMatch(/\bredirect\s*\(/);
    expect(source).not.toContain("localStorage");
    expect(source).not.toContain("searchParams");
    expect(source).not.toContain("window.location");
  });
});
