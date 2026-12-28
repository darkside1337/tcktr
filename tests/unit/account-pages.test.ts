import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileDeletedError } from "@/lib/observability/errors";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  notFound: vi.fn(),
  getVerifiedClaims: vi.fn(),
  getVerifiedUser: vi.fn(),
  ensureProfile: vi.fn(),
  getAccountOverviewForClaims: vi.fn(),
  AccountView: vi.fn(() => null),
  AppearanceSectionView: vi.fn(() => null),
  LanguageSectionView: vi.fn(() => null),
  AccountSectionView: vi.fn(() => null),
  MembershipsSection: vi.fn(() => null),
  ProfileSectionLive: vi.fn(() => null),
  SignOutButton: vi.fn(() => null),
  ThemeToggle: vi.fn(() => null),
  DeleteAccountForm: vi.fn(() => null),
  isLanguageSwitcherVisible: vi.fn(),
  getAppLocale: vi.fn(),
  isDemoEnabled: vi.fn(),
  isDemoUploadsEnabled: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
}));

vi.mock("@/lib/auth/server", () => ({
  getVerifiedClaims: mocks.getVerifiedClaims,
  getVerifiedUser: mocks.getVerifiedUser,
}));

vi.mock("@/lib/auth/ensure-profile", () => ({
  ensureProfile: mocks.ensureProfile,
}));

vi.mock("@/features/account/queries", () => ({
  getAccountOverviewForClaims: mocks.getAccountOverviewForClaims,
}));

vi.mock("@/features/account/components/account-view", () => ({
  AccountView: mocks.AccountView,
}));
vi.mock("@/features/account/components/appearance-section", () => ({
  AppearanceSectionView: mocks.AppearanceSectionView,
}));
vi.mock("@/features/account/components/language-section", () => ({
  LanguageSectionView: mocks.LanguageSectionView,
}));
vi.mock("@/i18n/server-config", () => ({
  isLanguageSwitcherVisible: mocks.isLanguageSwitcherVisible,
}));
vi.mock("@/lib/i18n/request-locale", () => ({
  getAppLocale: mocks.getAppLocale,
}));
vi.mock("@/lib/demo/config", () => ({
  isDemoEnabled: mocks.isDemoEnabled,
  isDemoUploadsEnabled: mocks.isDemoUploadsEnabled,
}));
vi.mock("@/features/account/components/account-section", () => ({
  AccountSectionView: mocks.AccountSectionView,
}));
vi.mock("@/features/account/components/memberships-section", () => ({
  MembershipsSection: mocks.MembershipsSection,
}));
vi.mock("@/features/account/components/profile-section-live", () => ({
  ProfileSectionLive: mocks.ProfileSectionLive,
}));
vi.mock("@/features/account/components/sign-out-button", () => ({
  SignOutButton: mocks.SignOutButton,
}));
vi.mock("@/features/account/components/theme-toggle-live", () => ({
  ThemeToggle: mocks.ThemeToggle,
}));
vi.mock("@/features/account/components/delete-account-form", () => ({
  DeleteAccountForm: mocks.DeleteAccountForm,
}));

import AccountPage from "@/app/account/page";
import DeleteAccountPage from "@/app/account/delete/page";

const USER = {
  id: "98000000-0000-4000-8000-000000000001",
  email: "tom.okafor@northwind.co",
};

const OVERVIEW = {
  profileId: USER.id,
  displayName: "Tom Okafor",
  avatarPath: null,
  avatarUrl: null,
  isDeleted: false,
  memberships: [],
  activeOwnedOrganizationNames: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`redirect:${url}`);
  });
  mocks.notFound.mockImplementation(() => {
    throw new Error("notFound");
  });
  mocks.getVerifiedClaims.mockResolvedValue({ sub: USER.id });
  mocks.getVerifiedUser.mockResolvedValue(USER);
  mocks.ensureProfile.mockResolvedValue(undefined);
  mocks.getAccountOverviewForClaims.mockResolvedValue(OVERVIEW);
  mocks.isLanguageSwitcherVisible.mockReturnValue(false);
  mocks.getAppLocale.mockResolvedValue("en");
  mocks.isDemoEnabled.mockReturnValue(false);
  mocks.isDemoUploadsEnabled.mockReturnValue(false);
});

describe("/account page profile provisioning", () => {
  it("provisions a missing profile before reading the overview", async () => {
    await AccountPage();

    expect(mocks.ensureProfile).toHaveBeenCalledWith(USER);
    expect(mocks.getAccountOverviewForClaims).toHaveBeenCalledTimes(1);
    expect(mocks.ensureProfile.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.getAccountOverviewForClaims.mock.invocationCallOrder[0] as number,
    );
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("sends a deleted profile to deletion recovery without reading the overview", async () => {
    mocks.ensureProfile.mockRejectedValue(new ProfileDeletedError());

    await expect(AccountPage()).rejects.toThrow("redirect:/account/delete");

    expect(mocks.redirect).toHaveBeenCalledWith("/account/delete");
    expect(mocks.getAccountOverviewForClaims).not.toHaveBeenCalled();
  });

  it("keeps redirecting when the overview reports a deleted profile", async () => {
    mocks.getAccountOverviewForClaims.mockResolvedValue({
      ...OVERVIEW,
      isDeleted: true,
      displayName: "Deleted User",
    });

    await expect(AccountPage()).rejects.toThrow("redirect:/account/delete");
  });

  it("keeps the safe not-found when the Auth user has no email", async () => {
    mocks.getVerifiedUser.mockResolvedValue({ ...USER, email: undefined });

    await expect(AccountPage()).rejects.toThrow("notFound");

    expect(mocks.ensureProfile).not.toHaveBeenCalled();
  });

  it("propagates provisioning failures other than a deleted profile", async () => {
    mocks.ensureProfile.mockRejectedValue(new Error("database unavailable"));

    await expect(AccountPage()).rejects.toThrow("database unavailable");

    expect(mocks.getAccountOverviewForClaims).not.toHaveBeenCalled();
  });

  it("keeps the login redirect before any provisioning", async () => {
    mocks.getVerifiedClaims.mockResolvedValue(null);

    await expect(AccountPage()).rejects.toThrow(
      "redirect:/login?next=%2Faccount",
    );

    expect(mocks.ensureProfile).not.toHaveBeenCalled();
  });

  it("shows the language section with the current locale when the flag is on", async () => {
    mocks.isLanguageSwitcherVisible.mockReturnValue(true);
    mocks.getAppLocale.mockResolvedValue("ar");

    const view = await AccountPage();

    const props = view.props as {
      language?: ReactElement<{ locale: string }>;
    };
    expect(props.language?.type).toBe(mocks.LanguageSectionView);
    expect(props.language?.props).toEqual({ locale: "ar" });
  });

  it("omits the language section and never reads the locale when the flag is off", async () => {
    const view = await AccountPage();

    const props = view.props as { language?: unknown };
    expect(props.language).toBeUndefined();
    expect(mocks.getAppLocale).not.toHaveBeenCalled();
  });

  it("passes demo uploads-off state into the profile section", async () => {
    mocks.isDemoEnabled.mockReturnValue(true);
    mocks.isDemoUploadsEnabled.mockReturnValue(false);

    const offView = await AccountPage();
    const offProps = offView.props as {
      profile: ReactElement<{ uploadsOff: boolean }>;
    };
    expect(offProps.profile.type).toBe(mocks.ProfileSectionLive);
    expect(offProps.profile.props.uploadsOff).toBe(true);

    mocks.isDemoUploadsEnabled.mockReturnValue(true);
    const onView = await AccountPage();
    const onProps = onView.props as {
      profile: ReactElement<{ uploadsOff: boolean }>;
    };
    expect(onProps.profile.props.uploadsOff).toBe(false);
  });
});

describe("/account/delete page profile provisioning", () => {
  it("provisions a missing profile and renders the normal delete form", async () => {
    const view = await DeleteAccountPage();

    expect(mocks.ensureProfile).toHaveBeenCalledWith(USER);
    expect(view).toMatchObject({
      type: mocks.DeleteAccountForm,
      props: expect.objectContaining({ email: USER.email, isDeleted: false }),
    });
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("keeps the recovery form for a deleted profile and never un-deletes it", async () => {
    mocks.ensureProfile.mockRejectedValue(new ProfileDeletedError());
    mocks.getAccountOverviewForClaims.mockResolvedValue({
      ...OVERVIEW,
      isDeleted: true,
      displayName: "Deleted User",
      avatarPath: null,
      avatarUrl: null,
    });

    const view = await DeleteAccountPage();

    expect(view).toMatchObject({
      type: mocks.DeleteAccountForm,
      props: expect.objectContaining({ email: USER.email, isDeleted: true }),
    });
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("propagates provisioning failures other than a deleted profile", async () => {
    mocks.ensureProfile.mockRejectedValue(new Error("database unavailable"));

    await expect(DeleteAccountPage()).rejects.toThrow("database unavailable");

    expect(mocks.getAccountOverviewForClaims).not.toHaveBeenCalled();
  });

  it("keeps the safe not-found when the Auth user has no email", async () => {
    mocks.getVerifiedUser.mockResolvedValue({ ...USER, email: undefined });

    await expect(DeleteAccountPage()).rejects.toThrow("notFound");

    expect(mocks.ensureProfile).not.toHaveBeenCalled();
  });
});
