import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  OrganizationChangedError,
  ProfileDeletedError,
  UnauthenticatedError,
  ValidationError,
} from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  ensureProfile: vi.fn(),
  createOrganization: vi.fn(),
  updateOrganization: vi.fn(),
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
vi.mock("@/features/organizations/mutations", () => ({
  createOrganization: mocks.createOrganization,
  updateOrganization: mocks.updateOrganization,
}));

import {
  createOrganizationAction,
  updateOrganizationAction,
} from "@/features/organizations/actions";

const user = {
  id: "91000000-0000-4000-8000-000000000001",
  email: "owner@example.test",
  user_metadata: { full_name: "Owner" },
};

const idle = { status: "idle" } as const;

function form(values: { name?: string; slug?: string }): FormData {
  const formData = new FormData();
  if (values.name !== undefined) formData.set("name", values.name);
  if (values.slug !== undefined) formData.set("slug", values.slug);
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue(user);
  mocks.ensureProfile.mockResolvedValue(undefined);
  mocks.redirect.mockImplementation(() => {
    throw new Error("NEXT_REDIRECT");
  });
});

describe("createOrganizationAction", () => {
  it("revalidates the two paths and redirects to the new queue after success", async () => {
    mocks.createOrganization.mockResolvedValue({
      organizationId: "9a400000-0000-4000-8000-000000000001",
      slug: "northwind",
    });

    await expect(
      createOrganizationAction(
        idle,
        form({ name: "  Northwind ", slug: "northwind" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.ensureProfile).toHaveBeenCalledWith(user);
    expect(mocks.createOrganization).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      { name: "Northwind", slug: "northwind" },
    );
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/organisations"],
      ["/o/[orgSlug]/tickets", "page"],
    ]);
    expect(mocks.redirect).toHaveBeenCalledWith("/o/northwind/tickets");
    expect(mocks.redirect).toHaveBeenCalledTimes(1);
  });

  it("returns field errors for invalid input without mutating or redirecting", async () => {
    const state = await createOrganizationAction(
      idle,
      form({ name: "   ", slug: "login" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      values: { name: "   ", slug: "login" },
    });
    expect(state.status === "error" && state.fieldErrors.name).toBeTruthy();
    expect(state.status === "error" && state.fieldErrors.slug).toBeTruthy();
    expect(state.status === "error" && state.notice).toBeTruthy();
    expect(mocks.createOrganization).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("maps a slug conflict to a returned slug field error", async () => {
    mocks.createOrganization.mockRejectedValue(
      new ConflictError({ code: "slug" }),
    );

    const state = await createOrganizationAction(
      idle,
      form({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "conflict",
      values: { name: "Northwind", slug: "northwind" },
    });
    expect(state.status === "error" && state.fieldErrors.slug).toBeTruthy();
    expect(state.status === "error" && state.fieldErrors.name).toBeUndefined();
    expect(state.status === "error" && state.notice).toBe(
      "That address is not available. Choose another and try again.",
    );
    expect(state.status === "error" && state.fieldErrors.slug).toBe(
      "That organisation address is already in use. Choose another.",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "a coded name error",
      error: new ValidationError({ code: "nameTooLong", params: { max: 80 } }),
      notice: "Use 80 characters or fewer.",
    },
    {
      label: "a reserved slug",
      error: new ValidationError({ code: "slugReserved" }),
      notice: "That address is reserved. Choose another.",
    },
  ])(
    "maps $label through the typed map without redirecting",
    async ({ error, notice }) => {
      mocks.createOrganization.mockRejectedValue(error);

      const state = await createOrganizationAction(
        idle,
        form({ name: "Northwind", slug: "northwind" }),
      );

      expect(state).toMatchObject({
        status: "error",
        code: "validation",
        notice,
        values: { name: "Northwind", slug: "northwind" },
      });
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it("falls back to the generic organisation notice for an unknown code", async () => {
    mocks.createOrganization.mockRejectedValue(
      new ValidationError("legacy token"),
    );

    const state = await createOrganizationAction(
      idle,
      form({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice: "Invalid organisation",
    });
  });

  it("maps an expired session to returned state the UI can act on", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const state = await createOrganizationAction(
      idle,
      form({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({ status: "error", code: "unauthenticated" });
    expect(state.status === "error" && state.notice).toBeTruthy();
    expect(mocks.ensureProfile).not.toHaveBeenCalled();
    expect(mocks.createOrganization).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns a notice instead of throwing an unexpected failure", async () => {
    mocks.createOrganization.mockRejectedValue(new Error("boom"));

    const state = await createOrganizationAction(
      idle,
      form({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({ status: "error", code: "unknown" });
    expect(state.status === "error" && state.notice).toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("maps a deleted profile to its own notice without creating or redirecting", async () => {
    for (const reject of [
      () =>
        mocks.ensureProfile.mockRejectedValueOnce(new ProfileDeletedError()),
      () =>
        mocks.createOrganization.mockRejectedValueOnce(
          new ProfileDeletedError(),
        ),
    ]) {
      vi.clearAllMocks();
      mocks.requireUser.mockResolvedValue(user);
      mocks.ensureProfile.mockResolvedValue(undefined);
      reject();

      const state = await createOrganizationAction(
        idle,
        form({ name: "Northwind", slug: "northwind" }),
      );

      expect(state).toMatchObject({
        status: "error",
        code: "profile-deleted",
        values: { name: "Northwind", slug: "northwind" },
      });
      expect(state.status === "error" && state.notice).toBe(
        "Account deletion is incomplete. Finish deleting your account before creating an organisation.",
      );
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    }
  });
});

const organizationId = "9a100000-0000-4000-8000-000000000002";

function updateForm(values: {
  organizationId?: string;
  name?: string;
  slug?: string;
  expectedSlug?: string | null;
  expectedName?: string | null;
}): FormData {
  const formData = new FormData();
  formData.set("organizationId", values.organizationId ?? organizationId);
  if (values.name !== undefined) formData.set("name", values.name);
  if (values.slug !== undefined) formData.set("slug", values.slug);
  if (values.expectedSlug !== null) {
    formData.set("expectedSlug", values.expectedSlug ?? "northwind");
  }
  if (values.expectedName !== null) {
    formData.set("expectedName", values.expectedName ?? "Northwind");
  }
  return formData;
}

const revalidated = [
  ["/organisations"],
  ["/o/[orgSlug]", "layout"],
  ["/o/[orgSlug]/settings", "page"],
];

describe("updateOrganizationAction", () => {
  it("revalidates in order and redirects to ?saved=1 after a name-only save", async () => {
    mocks.updateOrganization.mockResolvedValue({
      organizationId,
      name: "Northwind",
      slug: "northwind",
      previousSlug: "northwind",
      slugChanged: false,
    });

    await expect(
      updateOrganizationAction(
        idle,
        updateForm({
          name: "  Northwind ",
          slug: "northwind",
          expectedSlug: "northwind",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.ensureProfile).not.toHaveBeenCalled();
    expect(mocks.updateOrganization).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      organizationId,
      {
        name: "Northwind",
        slug: "northwind",
        expectedSlug: "northwind",
        expectedName: "Northwind",
      },
    );
    expect(mocks.revalidatePath.mock.calls).toEqual(revalidated);
    expect(mocks.redirect).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/o/northwind/settings?saved=1",
    );
  });

  it("redirects to the new URL after a slug change", async () => {
    mocks.updateOrganization.mockResolvedValue({
      organizationId,
      name: "Northwind",
      slug: "northwind-hq",
      previousSlug: "northwind",
      slugChanged: true,
    });

    await expect(
      updateOrganizationAction(
        idle,
        updateForm({
          name: "Northwind",
          slug: "northwind-hq",
          expectedSlug: "northwind",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.revalidatePath.mock.calls).toEqual(revalidated);
    expect(mocks.redirect).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/o/northwind-hq/settings?saved=1",
    );
  });

  it("passes expectedSlug separately from the edited visible slug", async () => {
    mocks.updateOrganization.mockResolvedValue({
      organizationId,
      name: "Northwind",
      slug: "northwind-hq",
      previousSlug: "northwind-old",
      slugChanged: true,
    });

    await expect(
      updateOrganizationAction(
        idle,
        updateForm({
          name: "Northwind",
          slug: "northwind-hq",
          expectedSlug: "northwind-old",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.updateOrganization).toHaveBeenCalledWith(
      { sub: user.id, claims: { sub: user.id } },
      organizationId,
      {
        name: "Northwind",
        slug: "northwind-hq",
        expectedSlug: "northwind-old",
        expectedName: "Northwind",
      },
    );
  });

  it("rejects a missing expectedSlug without mutating", async () => {
    const state = await updateOrganizationAction(
      idle,
      updateForm({
        name: "Northwind",
        slug: "northwind",
        expectedSlug: null,
      }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice:
        "That organisation could not be identified. Reload the page and try again.",
    });
    expect(state.status === "error" && state.fieldErrors).toEqual({});
    expect(mocks.updateOrganization).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("rejects a missing expectedName without mutating", async () => {
    const state = await updateOrganizationAction(
      idle,
      updateForm({
        name: "Northwind",
        slug: "northwind",
        expectedName: null,
      }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice:
        "That organisation could not be identified. Reload the page and try again.",
    });
    expect(state.status === "error" && state.fieldErrors).toEqual({});
    expect(mocks.updateOrganization).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns field errors and a summary for invalid input without mutating", async () => {
    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "   ", slug: "login" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice: "Check 2 fields and try again.",
      values: { organizationId, name: "   ", slug: "login" },
    });
    expect(state.status === "error" && state.fieldErrors.name).toBeTruthy();
    expect(state.status === "error" && state.fieldErrors.slug).toBeTruthy();
    expect(mocks.updateOrganization).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("rejects an invalid organisation id without mutating", async () => {
    const state = await updateOrganizationAction(
      idle,
      updateForm({
        organizationId: "not-a-uuid",
        name: "Northwind",
        slug: "northwind",
      }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice:
        "That organisation could not be identified. Reload the page and try again.",
      values: {
        organizationId: "not-a-uuid",
        name: "Northwind",
        slug: "northwind",
      },
    });
    expect(state.status === "error" && state.fieldErrors).toEqual({});
    expect(mocks.updateOrganization).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("maps a slug conflict to a field error with an -hq suggestion", async () => {
    mocks.updateOrganization.mockRejectedValue(
      new ConflictError({ code: "slug" }),
    );

    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "conflict",
      values: { organizationId, name: "Northwind", slug: "northwind" },
    });
    expect(state.status === "error" && state.fieldErrors.slug).toBe(
      "That address is already in use. Try northwind-hq.",
    );
    expect(state.status === "error" && state.notice).toBe(
      "That address is already in use. Choose another and try again.",
    );
    expect(state.status === "error" && state.fieldErrors.name).toBeUndefined();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("omits the suggestion when -hq would exceed the slug limit", async () => {
    const slug = "a".repeat(64);
    mocks.updateOrganization.mockRejectedValue(
      new ConflictError({ code: "slug" }),
    );

    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "Northwind", slug }),
    );

    expect(state).toMatchObject({ status: "error", code: "conflict" });
    const fieldError =
      state.status === "error" ? state.fieldErrors.slug : undefined;
    expect(fieldError).toBe("That address is already in use.");
    expect(fieldError).not.toContain("Try");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("maps a stale organisation change to a visible stale state without a slug suggestion", async () => {
    mocks.updateOrganization.mockRejectedValue(new OrganizationChangedError());

    const state = await updateOrganizationAction(
      idle,
      updateForm({
        name: "Northwind",
        slug: "northwind",
        expectedSlug: "northwind-old",
      }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "stale",
      notice:
        "This organisation changed while you were working. Reload to see the latest details.",
      values: {
        organizationId,
        name: "Northwind",
        slug: "northwind",
        expectedSlug: "northwind-old",
        expectedName: "Northwind",
      },
    });
    expect(state.status === "error" && state.fieldErrors).toEqual({});
    expect(JSON.stringify(state)).not.toContain("-hq");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns a non-leaking notice when the caller is forbidden", async () => {
    mocks.updateOrganization.mockRejectedValue(new ForbiddenError());

    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "forbidden",
      notice: "You cannot change these settings.",
      values: { organizationId, name: "Northwind", slug: "northwind" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns the same non-leaking notice when the organisation is not found", async () => {
    mocks.updateOrganization.mockRejectedValue(new NotFoundError());

    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "not-found",
      notice: "You cannot change these settings.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("preserves the submitted values when the session has expired", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthenticatedError());

    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "unauthenticated",
      values: { organizationId, name: "Northwind", slug: "northwind" },
    });
    expect(state.status === "error" && state.notice).toBeTruthy();
    expect(mocks.ensureProfile).not.toHaveBeenCalled();
    expect(mocks.updateOrganization).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns a mutation ValidationError with the values preserved", async () => {
    mocks.updateOrganization.mockRejectedValue(
      new ValidationError({ code: "slugReserved" }),
    );

    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice: "That address is reserved. Choose another.",
      values: { organizationId, name: "Northwind", slug: "northwind" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns a notice instead of throwing an unexpected failure", async () => {
    mocks.updateOrganization.mockRejectedValue(new Error("boom"));

    const state = await updateOrganizationAction(
      idle,
      updateForm({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "unknown",
      values: { organizationId, name: "Northwind", slug: "northwind" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
