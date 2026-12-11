import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConflictError,
  UnauthenticatedError,
  ValidationError,
} from "../../../lib/observability/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  ensureProfile: vi.fn(),
  createOrganization: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("../../../lib/auth/server", () => ({
  requireUser: mocks.requireUser,
}));
vi.mock("../../../lib/auth/ensure-profile", () => ({
  ensureProfile: mocks.ensureProfile,
}));
vi.mock("../mutations", () => ({
  createOrganization: mocks.createOrganization,
}));

import { createOrganizationAction } from "../actions";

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
    mocks.createOrganization.mockRejectedValue(new ConflictError("slug"));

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
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("returns a mutation ValidationError as a validation notice", async () => {
    mocks.createOrganization.mockRejectedValue(
      new ValidationError("That organisation address is reserved."),
    );

    const state = await createOrganizationAction(
      idle,
      form({ name: "Northwind", slug: "northwind" }),
    );

    expect(state).toMatchObject({
      status: "error",
      code: "validation",
      notice: "That organisation address is reserved.",
      values: { name: "Northwind", slug: "northwind" },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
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
});
