import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  deleteAuthUser: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));
vi.mock("@/lib/auth/admin", () => ({
  deleteAuthUser: mocks.deleteAuthUser,
}));

import {
  createDemoAuthUser,
  deleteVerifiedDemoAuthUsers,
  DemoAuthUserError,
  verifyDemoAuthUser,
} from "@/features/demo/server/auth-users";

const ASSIGNMENT_ID = "11111111-1111-4111-8111-111111111111";

let createUser: ReturnType<typeof vi.fn>;
let getUserById: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret-key");
  createUser = vi.fn();
  getUserById = vi.fn();
  mocks.createClient.mockReturnValue({
    auth: { admin: { createUser, getUserById } },
  });
  mocks.deleteAuthUser.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createDemoAuthUser admin metadata", () => {
  it("sets the administrator-controlled demo marker at creation and keeps display metadata separate", async () => {
    createUser.mockResolvedValue({
      data: {
        user: {
          id: "user-1",
          email: `demo-${ASSIGNMENT_ID}-customer@demo.invalid`,
        },
      },
      error: null,
    });

    await expect(
      createDemoAuthUser({ assignmentId: ASSIGNMENT_ID, persona: "customer" }),
    ).resolves.toMatchObject({ id: "user-1" });

    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        app_metadata: {
          tcktr_demo: true,
          demo_assignment_id: ASSIGNMENT_ID,
          demo_persona: "customer",
        },
        user_metadata: { full_name: "Maya Chen" },
        email_confirm: true,
      }),
    );
  });

  it("surfaces a distinct duplicate-email error without touching an existing user", async () => {
    createUser.mockResolvedValue({
      data: { user: null },
      error: {
        code: "email_exists",
        status: 422,
        message: "A user with this email address has already been registered",
      },
    });

    const error = await createDemoAuthUser({
      assignmentId: ASSIGNMENT_ID,
      persona: "agent",
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(DemoAuthUserError);
    expect((error as DemoAuthUserError).code).toBe("duplicate_email");
    expect(mocks.deleteAuthUser).not.toHaveBeenCalled();
    expect(getUserById).not.toHaveBeenCalled();
  });
});

describe("verified demo Auth identity deletion", () => {
  it("treats a matching admin marker as verified and missing 404 as tolerated", async () => {
    getUserById.mockImplementation(async (id: string) => {
      if (id === "missing") {
        return {
          data: { user: null },
          error: { status: 404, message: "User not found" },
        };
      }
      return {
        data: {
          user: {
            id,
            app_metadata: {
              tcktr_demo: true,
              demo_assignment_id: ASSIGNMENT_ID,
              demo_persona: "customer",
            },
          },
        },
        error: null,
      };
    });

    await expect(
      verifyDemoAuthUser(ASSIGNMENT_ID, {
        userId: "verified",
        persona: "customer",
      }),
    ).resolves.toBe("verified");
    await expect(
      verifyDemoAuthUser(ASSIGNMENT_ID, {
        userId: "missing",
        persona: "customer",
      }),
    ).resolves.toBe("missing");
  });

  it("refuses to delete any identity when one identity marker disagrees", async () => {
    getUserById.mockImplementation(async (id: string) => ({
      data: {
        user: {
          id,
          app_metadata:
            id === "unverified"
              ? {
                  tcktr_demo: true,
                  demo_assignment_id: ASSIGNMENT_ID,
                  demo_persona: "owner",
                }
              : {
                  tcktr_demo: true,
                  demo_assignment_id: ASSIGNMENT_ID,
                  demo_persona: "customer",
                },
        },
      },
      error: null,
    }));

    await expect(
      deleteVerifiedDemoAuthUsers(ASSIGNMENT_ID, [
        { userId: "verified", persona: "customer" },
        { userId: "unverified", persona: "customer" },
      ]),
    ).resolves.toEqual({
      deleted: [],
      missing: [],
      unverified: [{ userId: "unverified", persona: "customer" }],
    });
    expect(mocks.deleteAuthUser).not.toHaveBeenCalled();
  });

  it("deletes only verified IDs and tolerates already-missing users", async () => {
    getUserById.mockImplementation(async (id: string) => {
      if (id === "missing") {
        return {
          data: { user: null },
          error: { status: 404, message: "User not found" },
        };
      }
      return {
        data: {
          user: {
            id,
            app_metadata: {
              tcktr_demo: true,
              demo_assignment_id: ASSIGNMENT_ID,
              demo_persona: "agent",
            },
          },
        },
        error: null,
      };
    });

    await expect(
      deleteVerifiedDemoAuthUsers(ASSIGNMENT_ID, [
        { userId: "verified", persona: "agent" },
        { userId: "missing", persona: "customer" },
      ]),
    ).resolves.toEqual({
      deleted: ["verified"],
      missing: ["missing"],
      unverified: [],
    });
    expect(mocks.deleteAuthUser).toHaveBeenCalledTimes(1);
    expect(mocks.deleteAuthUser).toHaveBeenCalledWith("verified");
  });
});

describe("demo Auth discovery removal", () => {
  it("contains no email-pattern Auth discovery or deletion helpers in demo server code", () => {
    for (const file of [
      "features/demo/server/auth-users.ts",
      "features/demo/server/purge.ts",
      "features/demo/server/service.ts",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toContain("listUsers");
      expect(source, file).not.toContain("findDemoAuthUsersForAssignment");
      expect(source, file).not.toContain("lookupAuthUsersByEmail");
    }
  });
});
