import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ProfileDeletedError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  ensureProfile: vi.fn(),
  createInvitation: vi.fn(),
  regenerateInvitation: vi.fn(),
  acceptInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
  requireRealUser: mocks.requireUser,
}));
vi.mock("@/lib/auth/action-session", () => ({
  requireRealActionSession: async () => {
    const user = await mocks.requireUser();
    return { mode: "real", claims: { sub: user.id, claims: { sub: user.id } } };
  },
  requireDemoActionSession: async () => {
    const user = await mocks.requireUser();
    return {
      mode: "demo",
      claims: { sub: user.id, claims: { sub: user.id } },
      assignmentId: "00000000-0000-4000-8000-000000000001",
      organizationId: "00000000-0000-4000-8000-000000000002",
      organizationSlug: "demo-org",
      persona: "owner",
    };
  },
  assertDemoOrganizationSlug: () => {},
  assertDemoOrganizationId: () => {},
}));
vi.mock("@/lib/auth/ensure-profile", () => ({
  ensureProfile: mocks.ensureProfile,
}));
vi.mock("@/features/invitations/mutations", () => ({
  createInvitation: mocks.createInvitation,
  regenerateInvitation: mocks.regenerateInvitation,
  acceptInvitation: mocks.acceptInvitation,
  revokeInvitation: mocks.revokeInvitation,
}));

import {
  acceptInvitationAction,
  createInvitationAction,
  regenerateInvitationAction,
  revokeInvitationAction,
} from "@/features/invitations/actions";

const user = {
  id: "98000000-0000-4000-8000-000000000001",
  email: "owner@example.test",
  user_metadata: { full_name: "Owner" },
};

const ORGANIZATION_ID = "9a800000-0000-4000-8000-000000000001";
const INVITATION_ID = "9a900000-0000-4000-8000-000000000001";
const TOKEN = "a".repeat(43);
const APP_URL = "http://localhost:3100";
const EMAIL = "grace.tan@northwind.co";

const idle = { status: "idle" } as const;

function form(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

function createForm(values: Partial<Record<string, string>> = {}): FormData {
  return form({
    organizationId: ORGANIZATION_ID,
    email: EMAIL,
    role: "customer",
    ...values,
  });
}

function regenerateForm(
  values: Partial<Record<string, string>> = {},
): FormData {
  return form({
    organizationId: ORGANIZATION_ID,
    invitationId: INVITATION_ID,
    ...values,
  });
}

function acceptForm(token = TOKEN): FormData {
  return form({ token });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", APP_URL);
  mocks.requireUser.mockResolvedValue(user);
  mocks.ensureProfile.mockResolvedValue(undefined);
  mocks.redirect.mockImplementation((href: string) => {
    // Server-action redirects use "push" in the digest.
    throw Object.assign(new Error("NEXT_REDIRECT"), {
      digest: `NEXT_REDIRECT;push;${href};307;`,
    });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createInvitationAction", () => {
  it("returns exactly one link and revalidates after the mutation", async () => {
    mocks.createInvitation.mockResolvedValue({
      invitationId: INVITATION_ID,
      email: EMAIL,
      role: "customer",
      token: TOKEN,
      expiresAt: new Date("2026-12-19T12:00:00.000Z"),
    });

    const state = await createInvitationAction(
      idle,
      createForm({ email: "  Grace.Tan@Northwind.CO " }),
    );

    expect(state.status).toBe("success");
    if (state.status !== "success") {
      throw new Error("expected a success state");
    }

    expect(state.invitation).toEqual({
      id: INVITATION_ID,
      email: EMAIL,
      role: "customer",
      expiresAt: "2026-12-19T12:00:00.000Z",
    });
    expect(state.link).toBe(`${APP_URL}/invite/${TOKEN}`);
    expect(JSON.stringify(state).match(/\/invite\//g)).toHaveLength(1);
    expect(JSON.stringify(state)).not.toContain(`invite/${TOKEN}/invite/`);

    expect(mocks.createInvitation).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      { email: EMAIL, role: "customer" },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/[orgSlug]/invitations",
      "page",
    );
    expect(mocks.ensureProfile).not.toHaveBeenCalled();
    expect(mocks.createInvitation.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.revalidatePath.mock.invocationCallOrder[0],
    );
  });

  it("maps a duplicate address to the email field and preserves the values", async () => {
    mocks.createInvitation.mockRejectedValue(
      new ConflictError({ code: "email_pending" }),
    );

    const state = await createInvitationAction(idle, createForm());

    expect(state).toMatchObject({
      status: "error",
      code: "conflict",
      values: {
        organizationId: ORGANIZATION_ID,
        email: EMAIL,
        role: "customer",
      },
    });
    expect(state.status === "error" && state.fieldErrors.email).toBe(
      "That address already has a pending invitation. Resend it instead.",
    );
    expect(state.status === "error" && state.fieldErrors.role).toBeUndefined();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [new ForbiddenError(), "forbidden"],
    [new NotFoundError(), "not-found"],
    [new UnauthenticatedError(), "unauthenticated"],
    [new RateLimitError("Too many requests", 61), "rate-limit"],
    [new Error("boom"), "unknown"],
  ] as const)(
    "maps forbidden, not found, session and unknown failures without losing the values: %s maps to %s",
    async (error, code) => {
      mocks.createInvitation.mockRejectedValue(error);

      const state = await createInvitationAction(idle, createForm());

      expect(state).toMatchObject({
        status: "error",
        code,
        values: {
          organizationId: ORGANIZATION_ID,
          email: EMAIL,
          role: "customer",
        },
      });
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("returns field errors and does not call the mutation for invalid input", async () => {
    const state = await createInvitationAction(
      idle,
      createForm({ email: "grace", role: "owner" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      values: {
        organizationId: ORGANIZATION_ID,
        email: "grace",
        role: "owner",
      },
    });
    expect(state.status === "error" && state.fieldErrors.email).toBe(
      "Enter an email address in the form name@example.com.",
    );
    expect(state.status === "error" && state.fieldErrors.role).toBe(
      "Choose admin, agent or customer.",
    );
    expect(state.status === "error" && state.notice).toBe(
      "Check the highlighted fields and try again.",
    );
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createInvitation).not.toHaveBeenCalled();
  });

  it("returns an unknown error when NEXT_PUBLIC_APP_URL is missing or invalid", async () => {
    for (const value of ["", "not-a-url", "ftp://localhost:3100"]) {
      vi.stubEnv("NEXT_PUBLIC_APP_URL", value);

      const state = await createInvitationAction(idle, createForm());

      expect(state).toMatchObject({
        status: "error",
        code: "unknown",
        values: {
          organizationId: ORGANIZATION_ID,
          email: EMAIL,
          role: "customer",
        },
      });
      expect(mocks.createInvitation).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    }
  });

  it.each([
    [0, "1 minute"],
    [60, "1 minute"],
    [61, "2 minutes"],
    [120, "2 minutes"],
    [3600, "60 minutes"],
  ])(
    "maps a %i-second rate limit to %s and preserves the values",
    async (seconds, minutes) => {
      mocks.createInvitation.mockRejectedValue(
        new RateLimitError("Too many requests", seconds),
      );

      const state = await createInvitationAction(idle, createForm());

      expect(state).toMatchObject({
        status: "error",
        code: "rate-limit",
        values: {
          organizationId: ORGANIZATION_ID,
          email: EMAIL,
          role: "customer",
        },
      });
      expect(state.status === "error" && state.notice).toBe(
        `You've reached the invitation limit. Try again in ${minutes}.`,
      );
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );
});

describe("regenerateInvitationAction", () => {
  const regenerated = {
    invitationId: "9a900000-0000-4000-8000-000000000002",
    previousInvitationId: INVITATION_ID,
    email: EMAIL,
    role: "customer" as const,
    token: TOKEN,
    expiresAt: new Date("2026-12-19T12:00:00.000Z"),
  };

  it("returns the new link once with the resent flag after revalidating", async () => {
    mocks.regenerateInvitation.mockResolvedValue(regenerated);

    const state = await regenerateInvitationAction(idle, regenerateForm());

    expect(state.status).toBe("success");
    if (state.status !== "success") {
      throw new Error("expected a success state");
    }

    expect(state.resent).toBe(true);
    expect(state.link).toBe(`${APP_URL}/invite/${TOKEN}`);
    expect(JSON.stringify(state).match(/\/invite\//g)).toHaveLength(1);
    expect(state.invitation.id).toBe(regenerated.invitationId);
    expect(mocks.regenerateInvitation).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      INVITATION_ID,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/[orgSlug]/invitations",
      "page",
    );
    expect(mocks.ensureProfile).not.toHaveBeenCalled();
  });

  it.each([
    [new NotFoundError(), "not-found"],
    [new ConflictError({ code: "invitation_conflict" }), "conflict"],
    [new ConflictError({ code: "email_pending" }), "conflict"],
    [new ForbiddenError(), "forbidden"],
    [new UnauthenticatedError(), "unauthenticated"],
    [new ValidationError({ code: "invalidInvitation" }), "validation"],
    [new RateLimitError("Too many requests", 120), "rate-limit"],
    [new Error("boom"), "unknown"],
  ] as const)(
    "maps absent, accepted and forbidden invitations to typed states: %s maps to %s",
    async (error, code) => {
      mocks.regenerateInvitation.mockRejectedValue(error);

      const state = await regenerateInvitationAction(idle, regenerateForm());

      expect(state).toMatchObject({
        status: "error",
        code,
        values: {
          organizationId: ORGANIZATION_ID,
          invitationId: INVITATION_ID,
        },
      });
      expect(state.status === "error" && state.notice).toBeTruthy();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("validates the ids before requiring a session", async () => {
    const state = await regenerateInvitationAction(
      idle,
      regenerateForm({ invitationId: "not-a-uuid" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      values: {
        organizationId: ORGANIZATION_ID,
        invitationId: "not-a-uuid",
      },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.regenerateInvitation).not.toHaveBeenCalled();
  });

  it("returns an unknown error without mutating when the app URL is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

    const state = await regenerateInvitationAction(idle, regenerateForm());

    expect(state).toMatchObject({ status: "error", code: "unknown" });
    expect(mocks.regenerateInvitation).not.toHaveBeenCalled();
  });

  it("maps the rate limit to whole minutes and preserves the values", async () => {
    mocks.regenerateInvitation.mockRejectedValue(
      new RateLimitError("Too many requests", 120),
    );

    const state = await regenerateInvitationAction(idle, regenerateForm());

    expect(state).toMatchObject({
      status: "error",
      code: "rate-limit",
      values: {
        organizationId: ORGANIZATION_ID,
        invitationId: INVITATION_ID,
      },
    });
    expect(state.status === "error" && state.notice).toBe(
      "You've reached the invitation limit. Try again in 2 minutes.",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("acceptInvitationAction", () => {
  const accepted = {
    organizationId: ORGANIZATION_ID,
    organizationSlug: "northwind",
    organizationName: "Northwind",
    role: "customer" as const,
    membershipId: "9ab00000-0000-4000-8000-000000000001",
    reactivated: false,
  };

  it("ensures the profile, accepts, revalidates the destination and redirects", async () => {
    mocks.acceptInvitation.mockResolvedValue(accepted);

    await expect(acceptInvitationAction(idle, acceptForm())).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(mocks.ensureProfile).toHaveBeenCalledTimes(1);
    expect(mocks.ensureProfile).toHaveBeenCalledWith(user);
    expect(mocks.acceptInvitation).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      TOKEN,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/northwind/tickets",
      "page",
    );
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/o/northwind/tickets?joined=1",
    );
    expect(mocks.acceptInvitation.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.revalidatePath.mock.invocationCallOrder[0],
    );
    expect(mocks.revalidatePath.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.redirect.mock.invocationCallOrder[0],
    );
  });

  it("redirects to the session-expired sign-in without the token when the session is gone", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const rejection = await acceptInvitationAction(idle, acceptForm()).catch(
      (error: unknown) => error,
    );

    const digest =
      rejection instanceof Error
        ? String((rejection as Error & { digest?: string }).digest)
        : "";
    expect(digest).toContain("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/login?reason=session-expired",
    );
    expect(mocks.acceptInvitation).not.toHaveBeenCalled();
    expect(mocks.ensureProfile).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [
      new ConflictError({ code: "invitation_expired" }),
      "expired",
      "Invitations last seven days. Ask an administrator to resend it.",
    ],
    [
      new ConflictError({ code: "invitation_revoked" }),
      "revoked",
      "The link no longer works. Ask an administrator for a new invitation.",
    ],
    [
      new ConflictError({ code: "invitation_already_accepted" }),
      "already-accepted",
      "Each invitation can be used once. Sign in to open your organisation.",
    ],
    [
      new ConflictError({ code: "membership_role_conflict" }),
      "role-conflict",
      "Your role cannot be changed by accepting an invitation. Ask an owner or admin to update your membership.",
    ],
    [
      new ConflictError({ code: "membership_has_assigned_tickets" }),
      "assigned-tickets",
      "This membership still has assigned tickets. Ask an admin to unassign them before accepting this invitation.",
    ],
  ] as const)(
    "maps the typed conflict %s to the %s state with its exact catalog body",
    async (error, code, notice) => {
      mocks.acceptInvitation.mockRejectedValue(error);

      const state = await acceptInvitationAction(idle, acceptForm());

      expect(state).toMatchObject({ status: "error", code, token: TOKEN });
      expect(state.status === "error" && state.notice).toBe(notice);
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it.each([
    [new ForbiddenError(), "forbidden"],
    [new NotFoundError(), "not-found"],
    [new ConflictError({ code: "invitation_conflict" }), "unknown"],
    [new Error("boom"), "unknown"],
  ] as const)(
    "maps %s to the %s state and preserves the token",
    async (error, code) => {
      mocks.acceptInvitation.mockRejectedValue(error);

      const state = await acceptInvitationAction(idle, acceptForm());

      expect(state).toMatchObject({ status: "error", code, token: TOKEN });
      expect(state.status === "error" && state.notice).toBeTruthy();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it("rejects a malformed token before authenticating or provisioning a profile", async () => {
    const state = await acceptInvitationAction(idle, acceptForm("not-a-token"));

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      token: "not-a-token",
    });
    expect(state.status === "error" && state.notice).toBe(
      "This invitation link is not valid. Check the link and try again.",
    );
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.ensureProfile).not.toHaveBeenCalled();
    expect(mocks.acceptInvitation).not.toHaveBeenCalled();
  });

  it("maps a deleted profile to its own notice and preserves the token", async () => {
    for (const reject of [
      () =>
        mocks.ensureProfile.mockRejectedValueOnce(new ProfileDeletedError()),
      () =>
        mocks.acceptInvitation.mockRejectedValueOnce(new ProfileDeletedError()),
    ]) {
      vi.clearAllMocks();
      mocks.requireUser.mockResolvedValue(user);
      mocks.ensureProfile.mockResolvedValue(undefined);
      reject();

      const state = await acceptInvitationAction(idle, acceptForm());

      expect(state).toMatchObject({
        status: "error",
        code: "profile-deleted",
        token: TOKEN,
      });
      expect(state.status === "error" && state.notice).toBe(
        "Account deletion is incomplete. Finish deleting your account before accepting an invitation.",
      );
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    }
  });

  it("provisions the profile only after a session exists and before the acceptance call", async () => {
    mocks.acceptInvitation.mockResolvedValue(accepted);

    await expect(acceptInvitationAction(idle, acceptForm())).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(mocks.ensureProfile.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.acceptInvitation.mock.invocationCallOrder[0],
    );
  });
});

describe("revokeInvitationAction", () => {
  it("revokes a pending invitation and returns its email", async () => {
    mocks.revokeInvitation.mockResolvedValue({
      invitationId: INVITATION_ID,
      email: EMAIL,
      role: "customer",
    });

    const state = await revokeInvitationAction(
      idle,
      form({ organizationId: ORGANIZATION_ID, invitationId: INVITATION_ID }),
    );

    expect(state).toEqual({ status: "success", email: EMAIL });
    expect(mocks.revokeInvitation).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      ORGANIZATION_ID,
      INVITATION_ID,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/o/[orgSlug]/invitations",
      "page",
    );
  });

  it("returns validation errors preserving the values without calling requireUser", async () => {
    for (const values of [
      { organizationId: "not-a-uuid", invitationId: INVITATION_ID },
      { organizationId: ORGANIZATION_ID, invitationId: "not-a-uuid" },
    ]) {
      const state = await revokeInvitationAction(idle, form(values));
      expect(state).toMatchObject({
        status: "error",
        code: "validation",
        values,
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.revokeInvitation).not.toHaveBeenCalled();
  });

  it.each([
    [new UnauthenticatedError(), "unauthenticated"],
    [new ForbiddenError(), "forbidden"],
    [new NotFoundError(), "not-found"],
    [new ConflictError({ code: "invitation_conflict" }), "conflict"],
    [new ValidationError({ code: "invalidInvitation" }), "validation"],
    [new Error("boom"), "unknown"],
  ] as const)(
    "maps %s to the %s state and preserves the values",
    async (error, code) => {
      mocks.revokeInvitation.mockRejectedValueOnce(error);
      const state = await revokeInvitationAction(
        idle,
        form({ organizationId: ORGANIZATION_ID, invitationId: INVITATION_ID }),
      );
      expect(state).toMatchObject({
        status: "error",
        code,
        values: {
          organizationId: ORGANIZATION_ID,
          invitationId: INVITATION_ID,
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
    const state = await revokeInvitationAction(
      idle,
      form({ organizationId: ORGANIZATION_ID, invitationId: INVITATION_ID }),
    );
    expect(state).toMatchObject({
      status: "error",
      code: "unauthenticated",
      values: {
        organizationId: ORGANIZATION_ID,
        invitationId: INVITATION_ID,
      },
    });
  });
});
