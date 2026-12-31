import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MemberListEntry } from "@/features/members/queries";
import type { OrganizationRole } from "@/lib/permissions/roles";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));

vi.mock("@/components/ui/sheet", async () => {
  const { createElement: element } = await import("react");
  const passthrough =
    (tag: string) =>
    ({ children }: { children?: ReactNode }) =>
      element(tag, null, children);

  return {
    Sheet: passthrough("div"),
    SheetTrigger: passthrough("div"),
    SheetContent: passthrough("div"),
    SheetHeader: passthrough("div"),
    SheetTitle: passthrough("h2"),
  };
});

vi.mock("@/components/shared/row-menu", async () => {
  const { createElement: element } = await import("react");
  return {
    RowMenu: ({ label, children }: { label: string; children?: ReactNode }) =>
      element(
        "div",
        { "data-row-menu": label },
        element("button", { type: "button", "aria-label": label }, "Menu"),
        children,
      ),
  };
});

vi.mock("@/components/ui/alert-dialog", async () => {
  const { createElement: element } = await import("react");
  const tag =
    (name: string) =>
    ({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) =>
      element(name, props, children);

  return {
    AlertDialog: ({
      open,
      children,
    }: {
      open?: boolean;
      children?: ReactNode;
    }) => (open ? element("div", { "data-alert-dialog": "" }, children) : null),
    AlertDialogContent: tag("div"),
    AlertDialogHeader: tag("div"),
    AlertDialogTitle: tag("h2"),
    AlertDialogDescription: tag("p"),
    AlertDialogFooter: tag("div"),
    AlertDialogCancel: ({
      children,
      disabled,
      variant,
    }: {
      children?: ReactNode;
      disabled?: boolean;
      variant?: string;
    }) =>
      element(
        "button",
        { type: "button", disabled, "data-variant": variant },
        children,
      ),
    AlertDialogAction: ({
      children,
      disabled,
      variant,
      onClick,
    }: {
      children?: ReactNode;
      disabled?: boolean;
      variant?: string;
      onClick?: () => void;
    }) =>
      element(
        "button",
        {
          type: "button",
          disabled,
          "data-variant": variant,
          onClick,
        },
        children,
      ),
  };
});

vi.mock("@/features/members/actions", () => ({
  changeMemberRoleAction: vi.fn(),
  changeMemberStatusAction: vi.fn(),
}));

import {
  memberActionPrompt,
  memberSuccessNotice,
} from "@/features/members/components/member-action-copy";
import { MemberActionDialog } from "@/features/members/components/member-action-dialog";
import { MemberNoticesView } from "@/features/members/components/member-notices";
import { MemberRow } from "@/features/members/components/member-row";
import {
  MemberToolbar,
  readMemberToolbarForm,
} from "@/features/members/components/member-toolbar";
import { MembersEmpty } from "@/features/members/components/members-empty";
import { MembersFailure } from "@/features/members/components/members-failure";
import { MembersLoading } from "@/features/members/components/members-loading";
import {
  MembersPanel,
  useMembersPanel,
} from "@/features/members/components/members-panel";
import { WorkspaceModeProvider } from "@/components/shared/workspace-mode";
import type { MemberListFilters } from "@/features/members/schemas";
import { createTestTranslator } from "@/tests/support/i18n";

const t = createTestTranslator("en-GB");
const OWNER_PROTECTION_COPY = t("Members.Errors.ownerProtection");
const REMOVED_RESTORE_COPY = t("Members.removedRestore");
const MEMBER_CHANGED_CONFLICT = {
  title: t("Members.Errors.memberChangedConflictTitle"),
  body: t("Members.Errors.memberChangedConflictBody"),
};

const MEMBERSHIP_ID = "9a500000-0000-4000-8000-000000000001";
const USER_ID = "9a600000-0000-4000-8000-000000000001";

function member(overrides: Partial<MemberListEntry> = {}): MemberListEntry {
  return {
    membershipId: MEMBERSHIP_ID,
    userId: USER_ID,
    displayName: "Tom Okafor",
    role: "agent",
    status: "active",
    createdAt: "2026-12-01T09:05:00.000Z",
    profileUpdatedAt: "2026-12-08T11:48:00.000Z",
    ...overrides,
  };
}

function renderRow(
  entry: MemberListEntry,
  viewerRole: OrganizationRole = "admin",
): string {
  return renderToStaticMarkup(
    createElement(
      MembersPanel,
      {
        organizationId: "org-1",
        organizationSlug: "acme",
        filters: { q: "", page: 1 },
      },
      createElement(MemberRow, { member: entry, viewerRole }),
    ),
  );
}

function renderToolbar(
  filters: MemberListFilters = { q: "", page: 1 },
): string {
  return renderToStaticMarkup(
    createElement(MemberToolbar, {
      organizationSlug: "acme",
      filters,
    }),
  );
}

function select(html: string, name: string): string {
  return (
    new RegExp(`<select[^>]*name="${name}"[^>]*>[\\s\\S]*?</select>`).exec(
      html,
    )?.[0] ?? ""
  );
}

function text(html: string): string {
  return html
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

describe("P-13 member row", () => {
  it("renders the six-column grid with a compact stacked-record card and visible date labels", () => {
    const html = renderRow(member());

    expect(html).toContain("data-member-row");
    expect(html).toContain("grid-template-columns:var(--admin-grid)");
    expect(html).toContain("min-[900px]:grid");
    expect(html).toContain("rounded-xl");
    expect(html).toContain("border-border");
    expect(html).toContain("bg-card");
    expect(html).toContain("Member: ");
    // The member name is user content: direction comes from the text itself in
    // every locale, with bidi isolation from the surrounding sentence.
    expect(html).toContain(
      '<span dir="auto" class="[unicode-bidi:isolate]">Tom Okafor</span>',
    );
    expect(html).toContain("Tom Okafor");
    expect(html).toContain("Agent");
    expect(html).toContain("Active");
    expect(html).toContain("min-[900px]:sr-only");
    expect(html).toContain(">Added </span>");
    expect(html).toContain(">Last active </span>");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('dateTime="2026-12-01T09:05:00.000Z"');
    expect(html).toContain('dateTime="2026-12-08T11:48:00.000Z"');
    expect(html).toContain("1 Dec 2026");
    expect(html).toContain("8 Dec 2026");
    expect(html).not.toContain("@");
    expect(html).not.toContain("Email");
  });

  it("shows only legal actions for every manageable status and role", () => {
    const adminAgents = renderRow(member({ role: "agent" }));
    expect(adminAgents).toContain('aria-label="Actions for Tom Okafor"');
    expect(adminAgents).toContain("Promote to admin");
    expect(adminAgents).toContain("Suspend member");
    expect(adminAgents).toContain("Remove member");
    expect(adminAgents).not.toContain("Demote to agent");
    expect(adminAgents).not.toContain("Reactivate member");

    const adminAdmin = renderRow(
      member({ role: "admin", displayName: "Ada Admin" }),
    );
    expect(adminAdmin).toContain("Demote to agent");
    expect(adminAdmin).not.toContain("Promote to admin");

    const suspended = renderRow(
      member({ status: "suspended", displayName: "Sam Suspended" }),
    );
    expect(suspended).toContain("Remove member");
    expect(suspended).toContain("Reactivate member");
    expect(suspended).not.toContain("Suspend member");
    expect(suspended).not.toContain("Promote to admin");

    const removed = renderRow(
      member({ status: "removed", displayName: "Daniel Mensah" }),
    );
    expect(removed).toContain("Reactivate member");
    expect(removed).not.toContain("Suspend member");
    expect(removed).not.toContain("Remove member");
    expect(removed).toContain("Removed");
    expect(removed).toContain(REMOVED_RESTORE_COPY);

    const customer = renderRow(
      member({ role: "customer", displayName: "Cara Customer" }),
    );
    expect(customer).toContain("Suspend member");
    expect(customer).toContain("Remove member");
    expect(customer).not.toContain("Promote to admin");
    expect(customer).not.toContain("Demote to agent");
  });

  it("protects the active owner with copy and no action cell", () => {
    const html = renderRow(member({ role: "owner", displayName: "Zed Owner" }));

    expect(html).toContain(OWNER_PROTECTION_COPY);
    expect(html).not.toContain("Actions for Zed Owner");
    expect(html).not.toContain("Suspend member");
    expect(html).not.toContain("Remove member");
    expect(html).not.toContain("Demote to agent");
  });

  it("renders a deleted member as Deleted User / Deleted with no actions or restore note", () => {
    const html = renderRow(
      member({
        displayName: "Original Name",
        status: "deleted_user",
        role: "customer",
      }),
    );

    expect(html).toContain("Deleted User");
    expect(html).not.toContain("Original Name");
    expect(html).toContain("Deleted");
    expect(html).toContain("text-disabled");
    expect(html).not.toContain("Actions for Deleted User");
    expect(html).not.toContain(REMOVED_RESTORE_COPY);
    expect(html).not.toContain("Reactivate member");
  });

  it("uses the documented status colours and text labels", () => {
    expect(renderRow(member({ status: "active" }))).toContain("text-success");
    expect(renderRow(member({ status: "suspended" }))).toContain("text-error");
    expect(renderRow(member({ status: "removed" }))).toContain("text-disabled");
    expect(renderRow(member({ status: "deleted_user" }))).toContain(
      "text-disabled",
    );
  });

  it("gives agents a read-only list with no actions or menus", () => {
    for (const entry of [
      member({ role: "agent", status: "active" }),
      member({ role: "admin", status: "active" }),
      member({ role: "customer", status: "active" }),
    ]) {
      const html = renderRow(entry, "agent");
      expect(html).not.toContain("Actions for ");
      expect(html).not.toContain("Suspend member");
      expect(html).not.toContain("Remove member");
      expect(html).not.toContain("Promote to admin");
      expect(html).not.toContain("Reactivate member");
    }

    const owner = renderRow(
      member({ role: "owner", displayName: "Zed Owner" }),
      "agent",
    );
    expect(owner).toContain(OWNER_PROTECTION_COPY);
    expect(owner).not.toContain("Actions for ");
  });
});

describe("P-13 member states", () => {
  it("announces one polite first load and renders skeleton rows at row height", () => {
    const html = renderToStaticMarkup(createElement(MembersLoading));

    expect(html).toContain('data-slot="members-loading"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html.match(/Loading members/g)).toHaveLength(1);
    expect(html).toContain("h-[106px]");
    expect(html).toContain("min-[900px]:h-16");
    expect(html).toContain("rounded-xl");
    expect(html).toContain("gap-2");
    expect(html.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(8);
  });

  it("renders the filtered empty copy and a clear-filters link", () => {
    const html = renderToStaticMarkup(
      createElement(MembersEmpty, { clearFiltersHref: "/o/acme/members" }),
    );

    expect(html).toContain("No members match");
    expect(html).toContain(
      "No one matches this search and filter. Clear them to see everyone.",
    );
    expect(html).toContain("Clear filters");
    expect(html).toContain('href="/o/acme/members"');
  });

  it("renders the load failure copy with retry preserving filters", () => {
    const html = renderToStaticMarkup(
      createElement(MembersFailure, {
        retryHref: "/o/acme/members?q=tom&page=2",
      }),
    );

    expect(html).toContain("Members could not be loaded");
    expect(html).toContain(
      "Nothing has changed. Your search and filters are still applied.",
    );
    expect(html).toContain('href="/o/acme/members?q=tom&amp;page=2"');
    expect(html).toContain("Try again");
  });

  it("renders the toolbar as one GET form with all filters and stable options", () => {
    const html = renderToolbar({
      q: "tom",
      role: "agent",
      status: "suspended",
      page: 2,
    });

    expect(html).toContain('method="get"');
    expect(html).toContain('action="/o/acme/members"');
    const search = /<input[^>]*type="search"[^>]*>/.exec(html)?.[0] ?? "";
    expect(search).toContain('name="q"');
    expect(search).toContain('aria-label="Search members"');
    expect(search).toContain('placeholder="Search members"');
    expect(search).toContain('value="tom"');
    expect(html).toContain("min-[900px]:w-80");
    expect(html).not.toContain("border-b");
    expect(html).not.toContain('name="page"');

    const role = select(html, "role");
    expect(role).toContain('aria-label="Filter by role"');
    expect(role).toMatch(/<option[^>]*value="agent"[^>]*selected/);
    for (const label of ["All roles", "Owner", "Admin", "Agent", "Customer"]) {
      expect(role).toContain(`>${label}</option>`);
    }

    const status = select(html, "status");
    expect(status).toContain('aria-label="Filter by status"');
    expect(status).toMatch(/<option[^>]*value="suspended"[^>]*selected/);
    for (const label of [
      "All statuses",
      "Active",
      "Suspended",
      "Removed",
      "Deleted",
    ]) {
      expect(status).toContain(`>${label}</option>`);
    }

    // Phone sheet options preserve the other filters and drop page 2.
    expect(html).toContain(
      'href="/o/acme/members?q=tom&amp;role=agent&amp;status=suspended"',
    );
  });

  it("canonicalizes toolbar submissions and resets to page one", () => {
    const data = new FormData();
    data.set("q", "  Grace  ");
    data.set("role", "agent");
    data.set("status", "");

    expect(readMemberToolbarForm(data)).toEqual({
      q: "Grace",
      role: "agent",
      status: undefined,
      page: 1,
    });
  });
});

describe("P-13 action copy and states", () => {
  const target = member({ displayName: "Tom Okafor", role: "agent" });

  it("locks every confirmation dialog copy and tone", () => {
    expect(
      memberActionPrompt(t, target, { type: "role", role: "admin" }),
    ).toEqual({
      title: "Change Tom Okafor's role?",
      description:
        "Tom Okafor becomes an admin. Admins can manage members, invitations, settings and the audit log, and assign any active staff.",
      confirmLabel: "Change to admin",
      destructive: false,
    });
    expect(
      memberActionPrompt(t, target, { type: "role", role: "agent" }),
    ).toEqual({
      title: "Change Tom Okafor's role?",
      description:
        "Agents see the queue and the staff list. They cannot invite, manage members, open settings or read the audit log.",
      confirmLabel: "Change to agent",
      destructive: false,
    });
    expect(
      memberActionPrompt(t, target, { type: "status", action: "suspend" }),
    ).toEqual({
      title: "Suspend Tom Okafor?",
      description:
        "Tom Okafor loses access immediately. Assigned open tickets become unassigned. History and past replies stay.",
      confirmLabel: "Suspend member",
      destructive: true,
    });
    expect(
      memberActionPrompt(t, member({ displayName: "Daniel Mensah" }), {
        type: "status",
        action: "remove",
      }),
    ).toEqual({
      title: "Remove Daniel Mensah?",
      description:
        "Daniel Mensah loses access immediately. Assigned tickets become unassigned. History and past replies stay. Inviting their email address again restores the record.",
      confirmLabel: "Remove Daniel Mensah",
      destructive: true,
    });
    expect(
      memberActionPrompt(
        t,
        member({ displayName: "Aisha Bello", status: "removed" }),
        { type: "status", action: "reactivate" },
      ),
    ).toEqual({
      title: "Reactivate Aisha Bello?",
      description:
        "Aisha Bello regains access immediately. Their history and past replies are unchanged.",
      confirmLabel: "Reactivate member",
      destructive: false,
    });
  });

  it("locks every success notice copy", () => {
    expect(
      memberSuccessNotice(t, "role_changed", {
        displayName: "Tom Okafor",
        role: "admin",
      }),
    ).toEqual({
      title: "Role changed",
      body: "Tom Okafor is now an admin. The change is in the audit log.",
    });
    expect(
      memberSuccessNotice(t, "role_changed", {
        displayName: "Tom Okafor",
        role: "agent",
      }),
    ).toEqual({
      title: "Role changed",
      body: "Tom Okafor is now an agent. The change is in the audit log.",
    });
    expect(
      memberSuccessNotice(t, "suspended", {
        displayName: "Tom Okafor",
        role: "agent",
      }),
    ).toEqual({
      title: "Member suspended",
      body: "Tom Okafor no longer has access. Assigned open tickets are unassigned; history and past replies stay.",
    });
    expect(
      memberSuccessNotice(t, "removed", {
        displayName: "Daniel Mensah",
        role: "agent",
      }),
    ).toEqual({
      title: "Member removed",
      body: "Daniel Mensah no longer has access. Assigned tickets are unassigned; history and past replies stay.",
    });
    expect(
      memberSuccessNotice(t, "reactivated", {
        displayName: "Aisha Bello",
        role: "agent",
      }),
    ).toEqual({
      title: "Member reactivated",
      body: "Aisha Bello now has access again. Their history and past replies are unchanged.",
    });
  });

  it("renders success notices with role status and the conflict panel with a plain reload link", () => {
    const success = renderToStaticMarkup(
      createElement(MemberNoticesView, {
        notice: {
          kind: "success",
          title: "Role changed",
          body: "Tom Okafor is now an admin. The change is in the audit log.",
        },
        reloadHref: "/o/acme/members?q=tom",
      }),
    );
    expect(success).toContain('role="status"');
    expect(success).toContain("Role changed");
    expect(success).toContain(
      "Tom Okafor is now an admin. The change is in the audit log.",
    );

    const conflict = renderToStaticMarkup(
      createElement(MemberNoticesView, {
        notice: { kind: "conflict" },
        reloadHref: "/o/acme/members?q=tom&role=agent&status=active&page=2",
      }),
    );
    expect(text(conflict)).toContain(MEMBER_CHANGED_CONFLICT.title);
    expect(text(conflict)).toContain(MEMBER_CHANGED_CONFLICT.body);
    expect(conflict).toContain("Review the latest");
    expect(conflict).toContain(
      'href="/o/acme/members?q=tom&amp;role=agent&amp;status=active&amp;page=2"',
    );
    expect(conflict).toContain('data-tone="warning"');
  });

  it("renders the action dialog copy, error and pending guards", () => {
    const prompt = memberActionPrompt(t, target, {
      type: "status",
      action: "suspend",
    });
    const html = renderToStaticMarkup(
      createElement(MemberActionDialog, {
        open: true,
        prompt,
        error: "Your session has expired. Sign in again and try again.",
        pending: true,
        onOpenChange: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toContain("Suspend Tom Okafor?");
    expect(html).toContain(
      "Tom Okafor loses access immediately. Assigned open tickets become unassigned. History and past replies stay.",
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain(
      "Your session has expired. Sign in again and try again.",
    );
    expect(html).toContain("Suspend member");
    expect(html).toContain("Cancel");
    expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('data-variant="destructive"');
  });
});
