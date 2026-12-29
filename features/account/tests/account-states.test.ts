import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AccountMembership } from "@/features/account/queries";
import { AccountBackLink } from "@/features/account/components/account-back-link";
import { AccountSectionView } from "@/features/account/components/account-section";
import { AccountView } from "@/features/account/components/account-view";
import { AppearanceSectionView } from "@/features/account/components/appearance-section";
import {
  AvatarField,
  avatarInitials,
} from "@/features/account/components/avatar-field";
import { DeleteAccountView } from "@/features/account/components/delete-account-view";
import { MembershipsSection } from "@/features/account/components/memberships-section";
import {
  AccountDeletionOwnerBlock,
  ownerDeletionSentence,
} from "@/features/account/components/owner-block";
import {
  ProfileSectionView,
  type ProfileSectionViewProps,
} from "@/features/account/components/profile-section";
import { ThemeToggleControl } from "@/features/account/components/theme-toggle";
import { AuthShell } from "@/components/shared/auth-shell";
import { THEME_PROVIDER_OPTIONS } from "@/components/shared/theme-provider";
import { isolateAuto } from "@/lib/i18n/bidi";
import { createTestTranslator } from "@/tests/support/i18n";

const EMAIL = "tom.okafor@northwind.co";

function render<P extends object>(
  component: ComponentType<P>,
  props: P,
): string {
  return renderToStaticMarkup(createElement(component, props));
}

function membership(
  overrides: Partial<AccountMembership> = {},
): AccountMembership {
  return {
    organizationId: "11111111-1111-4111-8111-111111111111",
    organizationName: "Northwind",
    organizationSlug: "northwind",
    role: "agent",
    status: "active",
    ...overrides,
  };
}

const idleProfile = { status: "idle" } as const;
const idleAvatar = { status: "idle" } as const;
const idleDelete = { status: "idle" } as const;

describe("P-19 account page composition", () => {
  it("renders the 560 AuthShell account landing and the four sections in order", () => {
    const html = render(AccountView, {
      profile: createElement("div", { "data-slot": "profile" }),
      appearance: createElement("div", { "data-slot": "appearance" }),
      organisations: createElement("div", { "data-slot": "organisations" }),
      account: createElement("div", { "data-slot": "account" }),
    });

    expect(html).toContain("max-w-[560px]");
    expect(html).toContain('href="#auth-card"');
    expect(html).toContain('id="auth-card"');
    expect(html).toContain("Profile and account");
    expect(html).toContain("Your profile and the organisations you belong to.");
    expect(html.indexOf("Back to organisations")).toBeLessThan(
      html.indexOf("Profile and account"),
    );

    const profile = html.indexOf('data-slot="profile"');
    const appearance = html.indexOf('data-slot="appearance"');
    const organisations = html.indexOf('data-slot="organisations"');
    const account = html.indexOf('data-slot="account"');
    expect(profile).toBeGreaterThan(-1);
    expect(appearance).toBeGreaterThan(profile);
    expect(organisations).toBeGreaterThan(appearance);
    expect(account).toBeGreaterThan(organisations);
  });

  it("renders the back link to /organisations with the coarse target and RTL arrow", () => {
    const html = render(AccountView, {
      profile: createElement("div", { "data-slot": "profile" }),
      appearance: createElement("div", { "data-slot": "appearance" }),
      organisations: createElement("div", { "data-slot": "organisations" }),
      account: createElement("div", { "data-slot": "account" }),
    });

    expect(html).toContain("Back to organisations");
    expect(html).toContain('href="/organisations"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("rtl:rotate-180");
    expect(html).toContain("focus-visible:outline-ring");
    expect(html).toContain("[@media(pointer:coarse)]:h-11");
  });

  it("keeps /organisations as the BackLink default and accepts a tenant href", () => {
    const fallback = render(AccountBackLink, {});
    expect(fallback).toContain('href="/organisations"');
    expect(fallback).toContain("Back to organisations");

    const tenant = render(AccountBackLink, {
      href: "/o/harbour-supply/tickets",
    });
    expect(tenant).toContain('href="/o/harbour-supply/tickets"');
    expect(tenant).toContain("Back to organisations");
  });

  it("renders the Profile section controls, read-only email and helper copy", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: null,
      profileState: idleProfile,
      avatarState: idleAvatar,
    });

    expect(html).toContain(">Profile</h2>");
    expect(html).toContain("Display name");
    expect(html).toContain('value="Tom Okafor"');
    expect(html).toContain("Use the name your colleagues will recognise.");
    expect(html).toContain("Verified email");
    expect(html).toContain(`value="${EMAIL}"`);
    expect(html).toMatch(/<input[^>]*\breadOnly=""/);
    expect(html).toContain("Upload photo");
    expect(html).toContain('accept="image/png,image/jpeg,image/webp"');
    expect(html).toContain("Save profile");
    expect(html).not.toContain(">Remove</button>");
    expect(html).not.toContain("data-error-summary");
  });

  it("shows the current avatar and the gated Remove control", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      profileState: idleProfile,
      avatarState: idleAvatar,
      onRemoveAvatar: () => undefined,
    });

    expect(html).toContain(
      'src="/api/avatars/98000000-0000-4000-8000-000000000001"',
    );
    expect(html).toContain(">Remove</button>");
  });

  it("announces the saved state after a profile or avatar save", () => {
    for (const props of [
      {
        profileState: { status: "success", displayName: "Tom Okafor" } as const,
        avatarState: idleAvatar,
      },
      {
        profileState: idleProfile,
        avatarState: {
          status: "success",
          avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
        } as const,
      },
    ]) {
      const html = render(ProfileSectionView, {
        displayName: "Tom Okafor",
        email: EMAIL,
        avatarUrl: null,
        ...props,
      });

      expect(html).toContain('role="status"');
      expect(html).toContain("Profile saved");
      expect(html).toContain("Your display name and avatar are up to date.");
    }
  });

  it("hides a stale saved notice while either action shows an error", () => {
    const profileSuccess = {
      status: "success",
      displayName: "Tom Okafor",
    } as const;
    const avatarSuccess = {
      status: "success",
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
    } as const;
    const cases: Array<
      Pick<ProfileSectionViewProps, "profileState" | "avatarState">
    > = [
      {
        profileState: profileSuccess,
        avatarState: {
          status: "error",
          code: "unknown",
          operation: "upload",
          notice: "Avatar could not be uploaded.",
        },
      },
      {
        profileState: {
          status: "error",
          code: "validation",
          fieldErrors: { displayName: "Enter a display name" },
          notice: "Check the highlighted fields and try again.",
          values: { displayName: "" },
        },
        avatarState: avatarSuccess,
      },
      {
        profileState: {
          status: "error",
          code: "unknown",
          fieldErrors: {},
          notice: "The profile could not be saved.",
          values: { displayName: "Tom Okafor" },
        },
        avatarState: avatarSuccess,
      },
    ];

    for (const props of cases) {
      const html = render(ProfileSectionView, {
        displayName: "Tom Okafor",
        email: EMAIL,
        avatarUrl: null,
        ...props,
      });

      expect(html).not.toContain("Profile saved");
      expect(html).toContain('role="alert"');
    }
  });

  it("announces saved when both the profile and avatar actions succeed", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      profileState: { status: "success", displayName: "Tom Okafor" },
      avatarState: {
        status: "success",
        avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      },
    });

    expect(html).toContain('role="status"');
    expect(html).toContain("Profile saved");
  });

  it("renders the validation summary and field error for an empty display name", () => {
    const html = render(ProfileSectionView, {
      displayName: "",
      email: EMAIL,
      avatarUrl: null,
      profileState: {
        status: "error",
        code: "validation",
        fieldErrors: { displayName: "Enter a display name" },
        notice: "Check the highlighted fields and try again.",
        values: { displayName: "" },
      },
      avatarState: idleAvatar,
    });

    expect(html).toContain("data-error-summary");
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("Enter a display name");
    expect(html).toContain("Use the name your colleagues will recognise.");
    expect(html).toContain('href="#account-display-name"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('id="account-display-name-error"');
    expect(html).not.toContain("Check the highlighted fields and try again.");
  });

  it("renders the avatar failure copy with Try again and keeps the current avatar", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      profileState: idleProfile,
      avatarState: {
        status: "error",
        code: "unknown",
        operation: "upload",
        notice: "Avatar could not be uploaded.",
      },
      onRetryAvatar: () => undefined,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain("Avatar could not be uploaded");
    expect(html).toContain(
      "Nothing has changed. Your current avatar is still in use.",
    );
    expect(html).toContain("Try again");
    expect(html).toContain(
      'src="/api/avatars/98000000-0000-4000-8000-000000000001"',
    );
  });

  it("renders the avatar removal failure copy with Try again", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      profileState: idleProfile,
      avatarState: {
        status: "error",
        code: "unknown",
        operation: "remove",
        notice: "Avatar could not be removed.",
      },
      onRetryAvatar: () => undefined,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain("Avatar could not be removed");
    expect(html).toContain(
      "Nothing has changed. Your current avatar is still in use.",
    );
    expect(html).toContain("Try again");
    expect(html).not.toContain("Avatar could not be uploaded");
  });

  it("suppresses retry for a forbidden avatar upload", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      profileState: idleProfile,
      avatarState: {
        status: "error",
        code: "forbidden",
        operation: "upload",
        notice: "Avatar could not be uploaded.",
      },
      onRetryAvatar: () => undefined,
    });

    expect(html).toContain('role="alert"');
    expect(html).toContain("Avatar could not be uploaded");
    expect(html).not.toContain("Try again");
  });

  it("hides avatar upload controls while keeping Remove when uploads are off", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      profileState: idleProfile,
      avatarState: idleAvatar,
      uploadsOff: true,
      onRemoveAvatar: () => undefined,
    });

    expect(html).not.toContain("Upload photo");
    expect(html).not.toContain('type="file"');
    expect(html).toContain(">Remove</button>");
  });

  it("maps an expired session to a warning with a sign-in link", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: null,
      profileState: {
        status: "error",
        code: "unauthenticated",
        fieldErrors: {},
        notice: "Your session has expired. Sign in again and try again.",
        values: { displayName: "Tom Okafor" },
      },
      avatarState: idleAvatar,
    });

    expect(html).toContain(
      "Your session has expired. Sign in again and try again.",
    );
    expect(html).toContain("Sign in");
    expect(html).toContain(
      'href="/login?reason=session-expired&amp;next=%2Faccount"',
    );
  });

  it("disables the profile and avatar controls while pending", () => {
    const html = render(ProfileSectionView, {
      displayName: "Tom Okafor",
      email: EMAIL,
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      profileState: idleProfile,
      avatarState: idleAvatar,
      profilePending: true,
      avatarPending: true,
      onRemoveAvatar: () => undefined,
    });

    expect(html).toMatch(
      /<button[^>]*\sdisabled=""[^>]*>Save profile<\/button>/,
    );
    expect(html).toMatch(/<input[^>]*type="file"[^>]*\sdisabled=""/);
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>Remove<\/button>/);
  });

  it("renders the Appearance copy and ThemeToggle control with no Save", () => {
    const html = render(AppearanceSectionView, {
      toggle: createElement(ThemeToggleControl, {
        value: "dark",
      }),
    });

    expect(html).toContain(">Appearance</h2>");
    expect(html).toContain("Remembered in this browser.");
    expect(html).toContain("Colour theme");
    expect(html).toContain(
      "Light keeps the same layout, type and action colour. Only the background changes.",
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("Dark");
    expect(html).toContain("Light");
    expect(html).not.toContain("Save");
  });

  it("lists only active membership rows with labels, role, Active status and note", () => {
    const html = render(MembershipsSection, {
      memberships: [
        membership(),
        membership({
          organizationId: "22222222-2222-4222-8222-222222222222",
          organizationName: "Zulu Tickets",
          organizationSlug: "zulu-tickets",
          role: "admin",
        }),
      ],
    });

    expect(html).toContain(">Organisations</h2>");
    expect(html.match(/data-membership-row/g)).toHaveLength(2);
    expect(html).toContain("Northwind");
    expect(html).toContain("Zulu Tickets");
    expect(html).toContain("Agent");
    expect(html).toContain("Admin");
    expect(html).toContain("Active");
    expect(html).toContain("Organisation:");
    expect(html).toContain("Role:");
    expect(html).toContain("Status:");
    expect(html).toContain("An owner or admin changes roles in Members.");
    expect(html).not.toContain("Suspended");
    expect(html).not.toContain("Removed");
    expect(html).not.toContain("Deleted");
  });

  it("renders the no-memberships state with the P-07 link", () => {
    const html = render(MembershipsSection, { memberships: [] });

    expect(html).toContain("No organisations yet");
    expect(html).toContain(
      "You are not a member of an organisation. Join one with an invitation or create your own.",
    );
    expect(html).toContain("Go to organisations");
    expect(html).toContain('href="/organisations"');
    expect(html).not.toContain("data-membership-row");
  });

  it("renders the account section with sign out, deletion entry and owner block", () => {
    const nonOwner = render(AccountSectionView, {
      ownerOrganizationNames: [],
      signOutControl: createElement("button", { type: "button" }, "Sign out"),
    });

    expect(nonOwner).toContain(">Account</h2>");
    expect(nonOwner).toContain("Sign out");
    expect(nonOwner).toContain("Delete account");
    expect(nonOwner).toContain("This cannot be undone.");
    expect(nonOwner).toContain('href="/account/delete"');

    const owner = render(AccountSectionView, {
      ownerOrganizationNames: ["Northwind", "Zulu Tickets"],
      signOutControl: createElement("button", { type: "button" }, "Sign out"),
    });

    expect(owner).toContain("Sign out");
    expect(owner).toContain("Account deletion is unavailable");
    expect(owner).toContain(
      "You are the owner of Northwind and Zulu Tickets. Ownership cannot be transferred in this version, so this account cannot be deleted.",
    );
    expect(owner).not.toContain('href="/account/delete"');
    expect(owner).not.toContain("This cannot be undone.");
  });
});

describe("AvatarField", () => {
  it("shows initials when there is no photo and gates Remove off", () => {
    const html = render(AvatarField, {
      displayName: "Tom Okafor",
      avatarUrl: null,
    });

    expect(html).toContain("TO");
    expect(html).not.toContain("<img");
    expect(html).toContain("Upload photo");
    expect(html).toContain('type="file"');
    expect(html).toContain('accept="image/png,image/jpeg,image/webp"');
    expect(html).not.toContain(">Remove</button>");
  });

  it("shows the photo and Remove control when a photo exists", () => {
    const html = render(AvatarField, {
      displayName: "Tom Okafor",
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
    });

    expect(html).toContain(
      'src="/api/avatars/98000000-0000-4000-8000-000000000001"',
    );
    expect(html).toContain(">Remove</button>");
    expect(html).not.toContain(">TO<");
  });

  it("hides the upload control but keeps Remove when uploads are off", () => {
    const html = render(AvatarField, {
      displayName: "Tom Okafor",
      avatarUrl: "/api/avatars/98000000-0000-4000-8000-000000000001",
      uploadsOff: true,
    });

    expect(html).not.toContain("Upload photo");
    expect(html).not.toContain('type="file"');
    expect(html).toContain(">Remove</button>");
  });

  it("derives initials from display names", () => {
    expect(avatarInitials("Tom Okafor")).toBe("TO");
    expect(avatarInitials("Northwind Owner")).toBe("NO");
    expect(avatarInitials("Cher")).toBe("CH");
    expect(avatarInitials("  ")).toBe("?");
  });
});

describe("ThemeToggle and reading preference", () => {
  it("uses the class strategy with dark default and system preference off", () => {
    expect(THEME_PROVIDER_OPTIONS).toEqual({
      attribute: "class",
      defaultTheme: "dark",
      enableSystem: false,
    });
    expect("forcedTheme" in THEME_PROVIDER_OPTIONS).toBe(false);
  });

  it("renders a two-option radiogroup with crescent Dark and sun Light", () => {
    const dark = render(ThemeToggleControl, { value: "dark" });

    expect(dark).toContain('role="radiogroup"');
    expect(dark).toContain('aria-labelledby="account-colour-theme-label"');
    expect(dark).toContain('type="radio"');
    expect(dark).toContain('name="theme"');
    expect(dark).toContain('value="dark"');
    expect(dark).toContain('value="light"');
    expect(dark).toMatch(/<input[^>]*checked=""[^>]*value="dark"/);
    expect(dark).not.toMatch(/<input[^>]*checked=""[^>]*value="light"/);
    expect(dark).toContain("Dark");
    expect(dark).toContain("Light");
    expect(dark).toContain("lucide-moon");
    expect(dark).toContain("lucide-sun");

    const light = render(ThemeToggleControl, { value: "light" });
    expect(light).toMatch(/<input[^>]*checked=""[^>]*value="light"/);
    expect(light).not.toMatch(/<input[^>]*checked=""[^>]*value="dark"/);
    expect(light).toContain("bg-secondary");
    expect(light).toContain("font-semibold");

    expect(dark).toContain("p-px");
    expect(dark).not.toContain("p-0.5");
    expect(dark).toContain("w-fit");
    expect(dark).toContain("pointer-coarse:min-h-11");
  });

  it("swaps the AuthShell lockup to primary under light while keeping 51x22", () => {
    const html = render(AuthShell, {
      width: "state",
      skipLabel: "Skip to content",
      children: createElement("div", { "data-slot": "child" }),
    });

    const svgs = [...html.matchAll(/<svg[^>]*>[\s\S]*?<\/svg>/g)].map(
      (match) => match[0],
    );
    expect(svgs).toHaveLength(2);

    const reverse = svgs.find((svg) => svg.includes('fill="#FFFFFF"'));
    const primary = svgs.find((svg) => svg.includes('fill="#0B1B35"'));
    expect(reverse).toBeDefined();
    expect(primary).toBeDefined();
    expect(reverse).toMatch(/class="[^"]*\bhidden\b[^"]*\bdark:block\b/);
    expect(reverse).toContain('width="51"');
    expect(reverse).toContain("h-[22px]");
    expect(reverse).toContain('aria-hidden="true"');
    expect(primary).toContain("dark:hidden");
    expect(primary).not.toContain("dark:block");
    expect(primary).toContain('width="51"');
    expect(primary).toContain("h-[22px]");
    expect(primary).toContain('aria-hidden="true"');
  });
});

describe("P-20 delete account route content", () => {
  it("renders the warning panel in the 560 column, not as an overlay", () => {
    const html = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: idleDelete,
      confirmation: "",
    });

    expect(html).toContain("max-w-[560px]");
    expect(html).not.toContain('role="dialog"');
    expect(html).toMatch(
      /<div class="flex flex-col gap-4 rounded-xl border border-border bg-card p-6">\s*<h1[^>]*>Delete account<\/h1>/,
    );
    expect(html).toContain(
      "Your sign-in, display name, avatar and memberships are deleted. Assigned tickets become unassigned, and invitations you sent are revoked.",
    );
    expect(html).toContain(
      "Tickets, replies, internal notes, attachments and audit history stay, with your name shown as Deleted User.",
    );
  });

  it("requires the exact typed address and holds Delete account until it matches", () => {
    const base = {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: idleDelete,
    };

    const empty = render(DeleteAccountView, { ...base, confirmation: "" });
    expect(empty).toContain(`Type ${EMAIL} to confirm`);
    expect(empty).toContain(
      "The address must match exactly. Delete account stays held until it does.",
    );
    expect(empty).toMatch(
      /<button[^>]*\sdisabled=""[^>]*>Delete account<\/button>/,
    );
    expect(empty).toContain("Cancel");
    expect(empty).toContain('href="/account"');
    expect(empty).toMatch(/<div class="flex justify-end gap-2">/);
    expect(empty.indexOf('href="/account"')).toBeLessThan(
      empty.indexOf(">Delete account</button>"),
    );

    const partial = render(DeleteAccountView, {
      ...base,
      confirmation: EMAIL.slice(0, -1),
    });
    expect(partial).toMatch(
      /<button[^>]*\sdisabled=""[^>]*>Delete account<\/button>/,
    );

    const exact = render(DeleteAccountView, {
      ...base,
      confirmation: EMAIL,
    });
    expect(exact).not.toMatch(
      /<button[^>]*\sdisabled=""[^>]*>Delete account<\/button>/,
    );
  });

  it("drops the editable field while pending and shows Deleting account", () => {
    const html = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: idleDelete,
      confirmation: EMAIL,
      pending: true,
    });

    expect(html).not.toContain('name="confirmation"');
    expect(html.split(EMAIL)).toHaveLength(2);
    expect(html).toContain("Deleting account");
    expect(html).toContain("This cannot be undone.");
    expect(html).toMatch(/<div class="flex justify-end gap-2">/);
    expect(html).toMatch(
      /<button[^>]*\sdisabled=""[^>]*>Deleting account<\/button>/,
    );
  });

  it("keeps retry copy on failure and maps an owner block without a field", () => {
    const failureNotice =
      "The result could not be confirmed, so reload the page to check your account before trying again.";
    const failure = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: {
        status: "error",
        code: "unknown",
        fieldErrors: {},
        notice: failureNotice,
      },
      confirmation: EMAIL,
    });

    expect(failure).toContain('role="alert"');
    expect(failure).toContain("Account could not be deleted");
    expect(failure).toContain(failureNotice);
    expect(failure).not.toContain("Nothing has changed");
    expect(failure).toContain("Try again");
    expect(failure).toContain(`value="${EMAIL}"`);

    const ownerProp = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: ["Northwind", "Zulu Tickets"],
      state: idleDelete,
    });
    expect(ownerProp).toContain("Account deletion is unavailable");
    expect(ownerProp).toContain(
      "You are the owner of Northwind and Zulu Tickets. Ownership cannot be transferred in this version, so this account cannot be deleted.",
    );
    expect(ownerProp).not.toContain('name="confirmation"');
    expect(ownerProp).not.toContain(">Delete account</button>");
    expect(ownerProp).toContain("Back to account");
    expect(ownerProp).toContain('href="/account"');
    expect(ownerProp).not.toContain(">Cancel</a>");

    const ownerRace = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: {
        status: "error",
        code: "owner-blocked",
        fieldErrors: {},
        organizationNames: ["Northwind"],
        notice:
          "Ownership cannot be transferred in this version, so this account cannot be deleted.",
      },
    });
    expect(ownerRace).toContain("Account deletion is unavailable");
    expect(ownerRace).toContain(
      "You are the owner of Northwind. Ownership cannot be transferred in this version, so this account cannot be deleted.",
    );
    expect(ownerRace).not.toContain('name="confirmation"');
    expect(ownerRace).toContain("Back to account");
    expect(ownerRace).toContain('href="/account"');
    expect(ownerRace).not.toContain(">Delete account</button>");
  });

  it("renders the finish-deleting recovery state for a deleted profile with a surviving sign-in", () => {
    const html = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      isDeleted: true,
      state: idleDelete,
      confirmation: "",
    });

    expect(html).toContain("Finish deleting your account");
    expect(html).toContain(
      "Your profile, memberships, sent invitations and ticket assignments are already cleared.",
    );
    expect(html).toContain(
      "Your sign-in still exists, so this account is not fully deleted yet.",
    );
    expect(html).toContain(`Type ${EMAIL} to confirm`);
    expect(html).toMatch(
      /<button[^>]*\sdisabled=""[^>]*>Finish deleting<\/button>/,
    );
  });

  it("keeps the recovery page and its retry control after an incomplete deletion", () => {
    const notice =
      "Your profile and memberships were deleted, but your sign-in still exists. Try again to finish deleting the account.";
    const html = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: {
        status: "error",
        code: "deletion-incomplete",
        fieldErrors: {},
        notice,
      },
      confirmation: EMAIL,
    });

    expect(html).toContain("Finish deleting your account");
    expect(html).toContain(notice);
    expect(html).toContain(`value="${EMAIL}"`);
    expect(html).toMatch(/<button[^>]*>Finish deleting<\/button>/);
  });

  it("reuses the owner block in recovery and offers no deletion control", () => {
    const html = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: ["Northwind"],
      isDeleted: true,
      state: idleDelete,
      confirmation: EMAIL,
    });

    expect(html).toContain("Account deletion is unavailable");
    expect(html).toContain(
      "You are the owner of Northwind. Ownership cannot be transferred in this version, so this account cannot be deleted.",
    );
    expect(html).not.toContain('name="confirmation"');
    expect(html).not.toContain(">Finish deleting</button>");
    expect(html).toContain("Go to organisations");
    expect(html).toContain('href="/organisations"');
    expect(html).not.toContain("Back to account");
  });

  it("renders validation and session-expiry states", () => {
    const invalid = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: {
        status: "error",
        code: "validation",
        fieldErrors: {
          confirmation:
            "The address must match exactly. Delete account stays held until it does.",
        },
        notice:
          "The address must match exactly. Delete account stays held until it does.",
      },
      confirmation: "wrong@example.test",
    });
    expect(invalid).toContain('aria-invalid="true"');
    expect(invalid).toContain(
      "The address must match exactly. Delete account stays held until it does.",
    );

    const expired = render(DeleteAccountView, {
      email: EMAIL,
      ownerOrganizationNames: [],
      state: {
        status: "error",
        code: "unauthenticated",
        fieldErrors: {},
        notice: "Your session has expired. Sign in again and try again.",
      },
      confirmation: EMAIL,
    });
    expect(expired).toContain(
      "Your session has expired. Sign in again and try again.",
    );
    expect(expired).toContain(
      'href="/login?reason=session-expired&amp;next=%2Faccount%2Fdelete"',
    );
  });
});

describe("owner deletion block sentence", () => {
  const en = createTestTranslator("en-GB");
  const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");
  const ARABIC = "ar-u-ca-gregory-nu-latn";

  it("names one or several active-owned organisations", () => {
    expect(ownerDeletionSentence(["Northwind"], en, "en-GB")).toBe(
      "You are the owner of Northwind. Ownership cannot be transferred in this version, so this account cannot be deleted.",
    );
    expect(
      ownerDeletionSentence(["Northwind", "Zulu Tickets"], en, "en-GB"),
    ).toBe(
      "You are the owner of Northwind and Zulu Tickets. Ownership cannot be transferred in this version, so this account cannot be deleted.",
    );
    expect(
      render(AccountDeletionOwnerBlock, {
        organizationNames: ["Northwind"],
      }),
    ).toContain("Account deletion is unavailable");
  });

  it("formats the Arabic list through the shared locale-aware layer", () => {
    const names = new Intl.ListFormat(ARABIC, {
      style: "long",
      type: "conjunction",
    }).format([isolateAuto("Northwind"), isolateAuto("Zulu Tickets")]);

    expect(
      ownerDeletionSentence(["Northwind", "Zulu Tickets"], ar, ARABIC),
    ).toBe(ar("Account.ownerBlock.sentence", { names }));
  });
});
