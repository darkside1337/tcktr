import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  signOutCurrentSession: vi.fn(),
  updateOwnProfile: vi.fn(),
  uploadOwnAvatar: vi.fn(),
  removeOwnAvatar: vi.fn(),
  deleteOwnAccount: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/server", () => ({
  requireUser: mocks.requireUser,
  requireRealUser: mocks.requireUser,
  signOutCurrentSession: mocks.signOutCurrentSession,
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
vi.mock("@/features/account/mutations", () => ({
  updateOwnProfile: mocks.updateOwnProfile,
  uploadOwnAvatar: mocks.uploadOwnAvatar,
  removeOwnAvatar: mocks.removeOwnAvatar,
  deleteOwnAccount: mocks.deleteOwnAccount,
}));

import {
  deleteAccountAction,
  removeAvatarAction,
  updateProfileAction,
  uploadAvatarAction,
} from "@/features/account/actions";
import { AccountDeletionIncompleteError } from "@/features/account/domain";
const user = {
  id: "98000000-0000-4000-8000-000000000001",
  email: "tom.okafor@northwind.co",
};
const EMAIL = "tom.okafor@northwind.co";
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);

function form(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

function redirectError(href: string) {
  return Object.assign(new Error("NEXT_REDIRECT"), {
    digest: `NEXT_REDIRECT;push;${href};303;`,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.signOutCurrentSession.mockResolvedValue(undefined);
  mocks.redirect.mockImplementation((href: string) => {
    throw redirectError(href);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("updateProfileAction", () => {
  const idle = { status: "idle" } as const;

  it("saves the trimmed display name and revalidates the account path", async () => {
    mocks.updateOwnProfile.mockResolvedValue({ displayName: "Tom Okafor" });

    const state = await updateProfileAction(
      idle,
      form({ displayName: "  Tom Okafor  " }),
    );

    expect(state).toEqual({ status: "success", displayName: "Tom Okafor" });
    expect(mocks.updateOwnProfile).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      { displayName: "Tom Okafor" },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account");
  });

  it("returns field errors and preserves values without calling requireUser or the mutation", async () => {
    for (const [displayName, message] of [
      ["", "Enter a display name"],
      ["   ", "Enter a display name"],
      ["a".repeat(101), "Keep the display name to 100 characters or fewer."],
    ] as const) {
      const state = await updateProfileAction(idle, form({ displayName }));

      expect(state).toMatchObject({
        status: "error",
        code: "validation",
        fieldErrors: { displayName: message },
        values: { displayName },
      });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.updateOwnProfile).not.toHaveBeenCalled();
  });

  it("maps session expiry from requireUser and the mutation while preserving values", async () => {
    mocks.requireUser.mockRejectedValueOnce(new UnauthenticatedError());
    const fromRequire = await updateProfileAction(
      idle,
      form({ displayName: "Tom" }),
    );
    expect(fromRequire).toMatchObject({
      status: "error",
      code: "unauthenticated",
      values: { displayName: "Tom" },
    });

    mocks.updateOwnProfile.mockRejectedValueOnce(new UnauthenticatedError());
    const fromMutation = await updateProfileAction(
      idle,
      form({ displayName: "Tom" }),
    );
    expect(fromMutation).toMatchObject({
      status: "error",
      code: "unauthenticated",
      values: { displayName: "Tom" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps validation, not-found, forbidden and unknown mutation failures preserving values", async () => {
    const cases = [
      [new ValidationError({ code: "display_name_invalid" }), "validation"],
      [new NotFoundError(), "unknown"],
      [new ForbiddenError(), "unknown"],
      [new Error("boom"), "unknown"],
    ] as const;
    for (const [error, code] of cases) {
      mocks.updateOwnProfile.mockRejectedValueOnce(error);
      const state = await updateProfileAction(
        idle,
        form({ displayName: "Tom" }),
      );
      expect(state).toMatchObject({
        status: "error",
        code,
        values: { displayName: "Tom" },
      });
      if (code === "validation" && state.status === "error") {
        expect(state.fieldErrors.displayName).toBe("Enter a display name");
      }
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("avatar actions", () => {
  const idle = { status: "idle" } as const;
  const avatarForm = () => {
    const file = new File([PNG_BYTES], "avatar.png", { type: "image/png" });
    const formData = new FormData();
    formData.set("avatar", file);
    return formData;
  };

  it("denies a demo identity at the avatar upload action boundary", async () => {
    mocks.requireUser.mockRejectedValueOnce(new ForbiddenError());

    expect(await uploadAvatarAction(idle, avatarForm())).toEqual({
      status: "error",
      code: "forbidden",
      operation: "upload",
      notice:
        "Avatar could not be uploaded. Nothing has changed. Your current avatar is still in use.",
    });
    expect(mocks.uploadOwnAvatar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("allows real avatar uploads while the Showcase demo is enabled", async () => {
    vi.stubEnv("DEMO_ENABLED", "1");
    mocks.uploadOwnAvatar.mockResolvedValue({
      avatarUrl: `/api/avatars/${user.id}`,
    });

    expect(await uploadAvatarAction(idle, avatarForm())).toEqual({
      status: "success",
      avatarUrl: `/api/avatars/${user.id}`,
    });
    expect(mocks.uploadOwnAvatar).toHaveBeenCalledTimes(1);
  });

  it("leaves normal avatar uploads allowed when demo is off", async () => {
    vi.stubEnv("DEMO_ENABLED", "0");
    mocks.uploadOwnAvatar.mockResolvedValue({
      avatarUrl: `/api/avatars/${user.id}`,
    });

    expect(await uploadAvatarAction(idle, avatarForm())).toEqual({
      status: "success",
      avatarUrl: `/api/avatars/${user.id}`,
    });
    expect(mocks.uploadOwnAvatar).toHaveBeenCalledTimes(1);
  });

  it("uploads a valid file and returns the new avatar URL", async () => {
    const file = new File([PNG_BYTES], "avatar.png", { type: "image/png" });
    const formData = new FormData();
    formData.set("avatar", file);
    mocks.uploadOwnAvatar.mockResolvedValue({
      avatarUrl: `/api/avatars/${user.id}`,
    });

    const state = await uploadAvatarAction(idle, formData);

    expect(state).toEqual({
      status: "success",
      avatarUrl: `/api/avatars/${user.id}`,
    });
    expect(mocks.uploadOwnAvatar).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      expect.any(File),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account");
  });

  it("accepts the file field named file as an alias", async () => {
    const file = new File([PNG_BYTES], "avatar.png", { type: "image/png" });
    const formData = new FormData();
    formData.set("file", file);
    mocks.uploadOwnAvatar.mockResolvedValue({ avatarUrl: "/api/avatars/u" });

    const state = await uploadAvatarAction(idle, formData);
    expect(state.status).toBe("success");
  });

  it("returns validation state for a missing or non-file field before requireUser", async () => {
    for (const formData of [new FormData(), form({ avatar: "not-a-file" })]) {
      const state = await uploadAvatarAction(idle, formData);
      expect(state).toMatchObject({ status: "error", code: "validation" });
    }
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.uploadOwnAvatar).not.toHaveBeenCalled();
  });

  it("maps validation, session and unknown upload failures", async () => {
    const file = new File([PNG_BYTES], "avatar.png", { type: "image/png" });
    const formData = new FormData();
    formData.set("avatar", file);

    mocks.uploadOwnAvatar.mockRejectedValueOnce(
      new ValidationError({ code: "avatar_too_large" }),
    );
    expect(await uploadAvatarAction(idle, formData)).toMatchObject({
      status: "error",
      code: "validation",
      notice: "Avatar must be 2 MB or smaller.",
    });

    mocks.requireUser.mockRejectedValueOnce(new UnauthenticatedError());
    expect(await uploadAvatarAction(idle, formData)).toMatchObject({
      status: "error",
      code: "unauthenticated",
    });

    mocks.uploadOwnAvatar.mockRejectedValueOnce(new Error("storage down"));
    expect(await uploadAvatarAction(idle, formData)).toMatchObject({
      status: "error",
      code: "unknown",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("removes the avatar and returns a null URL on success", async () => {
    mocks.removeOwnAvatar.mockResolvedValue(undefined);
    const state = await removeAvatarAction();
    expect(state).toEqual({ status: "success", avatarUrl: null });
    expect(mocks.removeOwnAvatar).toHaveBeenCalledWith({
      sub: user.id,
      claims: { sub: user.id },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account");
  });

  it("maps remove session and unknown failures", async () => {
    mocks.requireUser.mockRejectedValueOnce(new UnauthenticatedError());
    expect(await removeAvatarAction()).toMatchObject({
      status: "error",
      code: "unauthenticated",
    });

    mocks.removeOwnAvatar.mockRejectedValueOnce(new UnauthenticatedError());
    expect(await removeAvatarAction()).toMatchObject({
      status: "error",
      code: "unauthenticated",
    });

    mocks.removeOwnAvatar.mockRejectedValueOnce(new Error("boom"));
    expect(await removeAvatarAction()).toMatchObject({
      status: "error",
      code: "unknown",
      notice:
        "Avatar could not be removed. Nothing has changed. Your current avatar is still in use.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteAccountAction", () => {
  const idle = { status: "idle" } as const;

  it("validates the typed confirmation before requiring a session", async () => {
    const state = await deleteAccountAction(idle, form({ confirmation: "" }));
    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      fieldErrors: { confirmation: "Type your email address to confirm." },
    });
    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.deleteOwnAccount).not.toHaveBeenCalled();
  });

  it("maps a missing session and a user without a verified email to unauthenticated", async () => {
    mocks.requireUser.mockRejectedValueOnce(new UnauthenticatedError());
    expect(
      await deleteAccountAction(idle, form({ confirmation: EMAIL })),
    ).toMatchObject({ status: "error", code: "unauthenticated" });

    mocks.requireUser.mockResolvedValue({ ...user, email: undefined });
    expect(
      await deleteAccountAction(idle, form({ confirmation: EMAIL })),
    ).toMatchObject({ status: "error", code: "unauthenticated" });
    expect(mocks.deleteOwnAccount).not.toHaveBeenCalled();
  });

  it("maps an exact-mismatch coded ValidationError to the confirmation field and notice", async () => {
    mocks.deleteOwnAccount.mockRejectedValueOnce(
      new ValidationError({ code: "confirmation_mismatch" }),
    );
    const state = await deleteAccountAction(
      idle,
      form({ confirmation: "wrong@example.test" }),
    );
    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      fieldErrors: {
        confirmation:
          "The address must match exactly. Delete account stays held until it does.",
      },
      notice:
        "The address must match exactly. Delete account stays held until it does.",
    });
    expect(mocks.signOutCurrentSession).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns owner-blocked with organisation names and no sign-out or redirect", async () => {
    mocks.deleteOwnAccount.mockResolvedValueOnce({
      status: "owner_blocked",
      organizationNames: ["Alpha Support", "Zulu Tickets"],
    });
    const state = await deleteAccountAction(
      idle,
      form({ confirmation: EMAIL }),
    );
    expect(state).toMatchObject({
      status: "error",
      code: "owner-blocked",
      organizationNames: ["Alpha Support", "Zulu Tickets"],
      notice:
        "Ownership cannot be transferred in this version, so this account cannot be deleted.",
    });
    expect(mocks.deleteOwnAccount).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      { confirmation: EMAIL },
      EMAIL,
    );
    expect(mocks.signOutCurrentSession).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("signs out and redirects to the account-deleted login notice only after deletion succeeds", async () => {
    mocks.deleteOwnAccount.mockResolvedValueOnce({ status: "deleted" });

    await expect(
      deleteAccountAction(idle, form({ confirmation: EMAIL })),
    ).rejects.toMatchObject({
      digest: expect.stringContaining(
        "NEXT_REDIRECT;push;/login?reason=account-deleted;",
      ),
    });
    expect(mocks.signOutCurrentSession).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/login?reason=account-deleted",
    );
    expect(mocks.deleteOwnAccount.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.signOutCurrentSession.mock.invocationCallOrder[0],
    );
    expect(
      mocks.signOutCurrentSession.mock.invocationCallOrder[0],
    ).toBeLessThan(mocks.redirect.mock.invocationCallOrder[0]);
  });

  it("still redirects to the account-deleted notice when sign-out throws after deletion", async () => {
    mocks.deleteOwnAccount.mockResolvedValueOnce({ status: "deleted" });
    mocks.signOutCurrentSession.mockRejectedValueOnce(
      new Error("sign out failed"),
    );

    await expect(
      deleteAccountAction(idle, form({ confirmation: EMAIL })),
    ).rejects.toMatchObject({
      digest: expect.stringContaining(
        "NEXT_REDIRECT;push;/login?reason=account-deleted;",
      ),
    });
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/login?reason=account-deleted",
    );
  });

  it("returns the failure state and does not sign out when the mutation or auth deletion fails", async () => {
    for (const error of [
      new Error("auth admin unavailable"),
      new UnauthenticatedError(),
    ]) {
      mocks.deleteOwnAccount.mockRejectedValueOnce(error);
      const state = await deleteAccountAction(
        idle,
        form({ confirmation: EMAIL }),
      );
      expect(state.status).toBe("error");
      if (state.status === "error") {
        expect(["unauthenticated", "unknown"]).toContain(state.code);
        expect(state.notice).toBeTruthy();
        expect(state.notice).not.toContain("Nothing has changed");
      }
      expect(mocks.signOutCurrentSession).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    }
  });

  it("maps a committed-but-incomplete deletion to its own code with no sign-out or redirect", async () => {
    mocks.deleteOwnAccount.mockRejectedValueOnce(
      new AccountDeletionIncompleteError(),
    );

    const state = await deleteAccountAction(
      idle,
      form({ confirmation: EMAIL }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "deletion-incomplete",
      notice:
        "Your profile and memberships were deleted, but your sign-in still exists. Try again to finish deleting the account.",
    });
    expect(state.status === "error" && state.notice).toMatch(/sign-in/i);
    expect(state.status === "error" && state.notice).not.toContain(
      "Nothing has changed",
    );
    expect(mocks.signOutCurrentSession).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
