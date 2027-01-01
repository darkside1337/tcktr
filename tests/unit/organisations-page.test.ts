import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileDeletedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  getTranslations: vi.fn(),
  getVerifiedClaims: vi.fn(),
  getVerifiedUser: vi.fn(),
  ensureProfile: vi.fn(),
  listOrganizationsForClaims: vi.fn(),
  getUnreadCountForClaims: vi.fn(),
  AccountLine: vi.fn(() => null),
  AuthCard: vi.fn(() => null),
  AuthShell: vi.fn(() => null),
  NotificationBell: vi.fn(() => null),
  CreateOrganizationDialog: vi.fn(() => null),
  OrgPickerRow: vi.fn(() => null),
  SignOutAction: vi.fn(() => null),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
  getVerifiedUser: mocks.getVerifiedUser,
}));

vi.mock("@/lib/auth/ensure-profile", () => ({
  ensureProfile: mocks.ensureProfile,
}));

vi.mock("@/features/organizations/queries", () => ({
  listOrganizationsForClaims: mocks.listOrganizationsForClaims,
}));

vi.mock("@/features/notifications/queries", () => ({
  getUnreadCountForClaims: mocks.getUnreadCountForClaims,
}));

vi.mock("@/components/shared/account-line", () => ({
  AccountLine: mocks.AccountLine,
}));
vi.mock("@/components/shared/auth-card", () => ({
  AuthCard: mocks.AuthCard,
}));
vi.mock("@/components/shared/auth-shell", () => ({
  AuthShell: mocks.AuthShell,
}));
vi.mock("@/features/notifications/components/notification-bell", () => ({
  NotificationBell: mocks.NotificationBell,
}));
vi.mock(
  "@/features/organizations/components/create-organization-dialog",
  () => ({
    CreateOrganizationDialog: mocks.CreateOrganizationDialog,
  }),
);
vi.mock("@/features/organizations/components/org-picker-row", () => ({
  OrgPickerRow: mocks.OrgPickerRow,
}));
vi.mock("@/components/shared/sign-out-action", () => ({
  SignOutAction: mocks.SignOutAction,
}));

import OrganisationsPage from "@/app/organisations/page";

const USER = {
  id: "98000000-0000-4000-8000-000000000001",
  email: "tom.okafor@northwind.co",
  user_metadata: { full_name: "Tom Okafor" },
};

const ORGANIZATION = {
  id: "98000000-0000-4000-8000-000000000010",
  name: "Northwind",
  slug: "northwind",
  role: "admin",
};

function props(searchParams: Record<string, string> = {}) {
  return { searchParams: Promise.resolve(searchParams) };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolver) => {
    resolve = resolver;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.notFound.mockImplementation(() => {
    throw new Error("notFound");
  });
  mocks.getTranslations.mockImplementation(async () => (key: string) => key);
  mocks.getVerifiedClaims.mockResolvedValue({ sub: USER.id });
  mocks.getVerifiedUser.mockResolvedValue(USER);
  mocks.ensureProfile.mockResolvedValue(undefined);
  mocks.listOrganizationsForClaims.mockResolvedValue([]);
  mocks.getUnreadCountForClaims.mockResolvedValue(0);
});

describe("/organisations page profile provisioning", () => {
  it("sends a deleted profile to deletion recovery", async () => {
    mocks.ensureProfile.mockRejectedValue(new ProfileDeletedError());

    await expect(OrganisationsPage(props())).rejects.toThrow(
      "redirect:/account/delete",
    );

    expect(mocks.ensureProfile).toHaveBeenCalledWith(USER);
    expect(mocks.redirect).toHaveBeenCalledWith("/account/delete");
  });

  it("renders the picker when profile provisioning succeeds", async () => {
    const view = await OrganisationsPage(props());

    expect(mocks.ensureProfile).toHaveBeenCalledWith(USER);
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(view).toMatchObject({ type: mocks.AuthShell });
  });

  it("propagates provisioning failures other than a deleted profile", async () => {
    mocks.ensureProfile.mockRejectedValue(new Error("database unavailable"));

    await expect(OrganisationsPage(props())).rejects.toThrow(
      "database unavailable",
    );

    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("keeps the login redirect before any provisioning when claims are missing", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    await expect(OrganisationsPage(props())).rejects.toThrow("redirect:/login");

    expect(mocks.ensureProfile).not.toHaveBeenCalled();
  });

  it("keeps the login redirect before any provisioning when the user is missing", async () => {
    mocks.getVerifiedUser.mockResolvedValue(null);

    await expect(OrganisationsPage(props())).rejects.toThrow("redirect:/login");

    expect(mocks.ensureProfile).not.toHaveBeenCalled();
  });

  it("keeps the single-organisation straight-through redirect", async () => {
    mocks.listOrganizationsForClaims.mockResolvedValue([ORGANIZATION]);

    await expect(OrganisationsPage(props())).rejects.toThrow(
      "redirect:/o/northwind",
    );

    expect(mocks.ensureProfile).not.toHaveBeenCalled();
  });
});

describe("/organisations page independent awaits", () => {
  it("starts unread count and both translations before resolving any", async () => {
    const unread = deferred<number>();
    const picker = deferred<(key: string) => string>();
    const common = deferred<(key: string) => string>();
    mocks.getUnreadCountForClaims.mockReturnValue(unread.promise);
    mocks.getTranslations.mockImplementation((namespace: string) =>
      namespace === "Organizations.picker" ? picker.promise : common.promise,
    );

    const pending = OrganisationsPage(props());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mocks.getUnreadCountForClaims).toHaveBeenCalledWith({
      sub: USER.id,
    });
    expect(mocks.getTranslations).toHaveBeenCalledWith("Organizations.picker");
    expect(mocks.getTranslations).toHaveBeenCalledWith("Common");
    expect(mocks.getTranslations).toHaveBeenCalledTimes(2);

    const translate = (key: string) => key;
    unread.resolve(3);
    picker.resolve(translate);
    common.resolve(translate);

    const view = await pending;
    expect(view).toMatchObject({ type: mocks.AuthShell });
  });
});
