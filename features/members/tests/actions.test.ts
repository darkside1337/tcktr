import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  updateMemberRole: vi.fn(),
  updateMemberStatus: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
}));
vi.mock("@/features/members/mutations", () => ({
  updateMemberRole: mocks.updateMemberRole,
  updateMemberStatus: mocks.updateMemberStatus,
}));

import {
  changeMemberRoleAction,
  changeMemberStatusAction,
} from "@/features/members/actions";

const user = {
  id: "98000000-0000-4000-8000-000000000001",
  email: "owner@example.test",
};
const ORGANIZATION_ID = "9a800000-0000-4000-8000-000000000001";
const MEMBERSHIP_ID = "9a900000-0000-4000-8000-000000000001";
const TARGET_USER_ID = "9aa00000-0000-4000-8000-000000000001";

const changedMember = {
  membershipId: MEMBERSHIP_ID,
  userId: TARGET_USER_ID,
  displayName: "Tom Okafor",
  role: "admin" as const,
  status: "active" as const,
};

function form(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

function roleForm(overrides: Partial<Record<string, string>> = {}): FormData {
  return form({
    organizationId: ORGANIZATION_ID,
    membershipId: MEMBERSHIP_ID,
    role: "admin",
    expectedRole: "agent",
    ...overrides,
  });
}

function statusForm(overrides: Partial<Record<string, string>> = {}): FormData {
  return form({
    organizationId: ORGANIZATION_ID,
    membershipId: MEMBERSHIP_ID,
    action: "suspend",
    expectedStatus: "active",
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
});

describe("changeMemberRoleAction", () => {
  const idle = { status: "idle" } as const;

  it("changes a role and returns the role_changed success state", async () => {
    mocks.updateMemberRole.mockResolvedValue(changedMember);

    const state = await changeMemberRoleAction(
      idle,
      roleForm({ role: "admin", expectedRole: "agent" }),
    );

    expect(state).toEqual({
      status: "success",
      member: changedMember,
      message: "role_changed",
    });
    expect(mocks.updateMemberRole).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      {
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        role: "admin",
        expectedRole: "agent",
      },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/[orgSlug]/members",
      "page",
    );
  });

  it("returns validation errors preserving all form values without calling requireUser", async () => {
    for (const overrides of [
      { organizationId: "bad-id" },
      { membershipId: "bad-id" },
      { role: "owner" },
      { expectedRole: "customer" },
    ]) {
      const values = {
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        role: "admin",
        expectedRole: "agent",
        ...overrides,
      };
      const state = await changeMemberRoleAction(idle, form(values));
      expect(state).toMatchObject({
        status: "error",
        code: "validation",
        values,
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.updateMemberRole).not.toHaveBeenCalled();
  });

  it.each([
    [new UnauthenticatedError(), "unauthenticated"],
    [new ForbiddenError(), "forbidden"],
    [new NotFoundError(), "not-found"],
    [new ConflictError("member_changed"), "conflict"],
    [new ValidationError("Nope"), "validation"],
    [new Error("boom"), "unknown"],
  ] as const)(
    "maps mutation errors to the member action error code %s -> %s",
    async (error, code) => {
      mocks.updateMemberRole.mockRejectedValueOnce(error);
      const state = await changeMemberRoleAction(idle, roleForm());
      expect(state).toMatchObject({
        status: "error",
        code,
        values: {
          organizationId: ORGANIZATION_ID,
          membershipId: MEMBERSHIP_ID,
          role: "admin",
          expectedRole: "agent",
        },
      });
      if (state.status === "error") {
        expect(state.notice).toBeTruthy();
      }
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("maps requireUser session expiry to unauthenticated and preserves values", async () => {
    mocks.requireUser.mockRejectedValueOnce(new UnauthenticatedError());
    const state = await changeMemberRoleAction(idle, roleForm());
    expect(state).toMatchObject({
      status: "error",
      code: "unauthenticated",
      values: {
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        role: "admin",
        expectedRole: "agent",
      },
    });
  });
});

describe("changeMemberStatusAction", () => {
  const idle = { status: "idle" } as const;

  it.each([
    ["suspend", "suspended", "suspended"],
    ["remove", "removed", "removed"],
    ["reactivate", "suspended", "reactivated"],
  ] as const)(
    "maps the %s action to its success message",
    async (action, expectedStatus, message) => {
      const member = { ...changedMember, status: expectedStatus };
      mocks.updateMemberStatus.mockResolvedValueOnce(member);

      const state = await changeMemberStatusAction(
        idle,
        statusForm({ action, expectedStatus }),
      );

      expect(state).toEqual({
        status: "success",
        member,
        message,
      });
      expect(mocks.updateMemberStatus).toHaveBeenCalledWith(
        { sub: user.id, claims: { sub: user.id } },
        {
          organizationId: ORGANIZATION_ID,
          membershipId: MEMBERSHIP_ID,
          action,
          expectedStatus,
        },
      );
      expect(mocks.revalidatePath).toHaveBeenCalledWith(
        "/o/[orgSlug]/members",
        "page",
      );
    },
  );

  it("returns validation errors preserving values for invalid action or status", async () => {
    for (const overrides of [
      { action: "delete" },
      { expectedStatus: "gone" },
      { organizationId: "bad" },
    ]) {
      const values = {
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        action: "suspend",
        expectedStatus: "active",
        ...overrides,
      };
      const state = await changeMemberStatusAction(idle, form(values));
      expect(state).toMatchObject({
        status: "error",
        code: "validation",
        values,
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.updateMemberStatus).not.toHaveBeenCalled();
  });

  it("maps forbidden, not-found, conflict and unknown failures and session expiry", async () => {
    for (const [error, code] of [
      [new ForbiddenError(), "forbidden"],
      [new NotFoundError(), "not-found"],
      [new ConflictError("member_changed"), "conflict"],
      [new Error("boom"), "unknown"],
    ] as const) {
      mocks.updateMemberStatus.mockRejectedValueOnce(error);
      const state = await changeMemberStatusAction(idle, statusForm());
      expect(state).toMatchObject({
        status: "error",
        code,
        values: {
          organizationId: ORGANIZATION_ID,
          membershipId: MEMBERSHIP_ID,
          action: "suspend",
          expectedStatus: "active",
        },
      });
    }
    mocks.requireUser.mockRejectedValueOnce(new UnauthenticatedError());
    expect(await changeMemberStatusAction(idle, statusForm())).toMatchObject({
      status: "error",
      code: "unauthenticated",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
