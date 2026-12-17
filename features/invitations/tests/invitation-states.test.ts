import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { InvitationListEntry } from "../queries";

vi.mock("../../../components/shared/row-menu", async () => {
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

vi.mock("../../../components/ui/alert-dialog", async () => {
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

vi.mock("../actions", () => ({
  regenerateInvitationAction: vi.fn(),
  revokeInvitationAction: vi.fn(),
}));

vi.mock("../../../components/shared/copy-field", () => ({
  CopyField: () => null,
}));

import {
  RevokeInvitationDialog,
  invitationRecipientName,
  revokeInvitationPrompt,
} from "../components/revoke-invitation-dialog";
import { InvitationRevokedNotice } from "../components/revoke-invitation-notice";
import { InvitationRow } from "../components/invitation-row";
import { InvitationsPanel } from "../components/invitations-panel";

function invitation(
  overrides: Partial<InvitationListEntry> = {},
): InvitationListEntry {
  return {
    id: "9a900000-0000-4000-8000-000000000001",
    email: "noah.klein@northwind.co",
    role: "customer",
    expiresAt: "2099-01-01T00:00:00.000Z",
    acceptedAt: null,
    revokedAt: null,
    createdAt: "2026-12-10T09:00:00.000Z",
    inviterDisplayName: "Owner",
    ...overrides,
  };
}

function renderRow(entry: InvitationListEntry): string {
  return renderToStaticMarkup(
    createElement(
      InvitationsPanel,
      { organizationId: "org-1" },
      createElement(InvitationRow, { invitation: entry }),
    ),
  );
}

describe("P-14 invitation row revoke states", () => {
  it("offers a live Revoke beside Resend on a pending row and no later-release copy", () => {
    const html = renderRow(invitation());

    expect(html).toContain("Resend invitation");
    expect(html).toContain(">Revoke</button>");
    expect(html).not.toContain("later release");
    expect(html).not.toContain("Revoking an invitation arrives");
    const revokeButton = /<button[^>]*>Revoke<\/button>/.exec(html)?.[0] ?? "";
    expect(revokeButton).not.toBe("");
    expect(revokeButton).not.toContain("aria-disabled");
    expect(revokeButton).not.toMatch(/\sdisabled=/);
  });

  it("offers only Resend on an expired row", () => {
    const html = renderRow(
      invitation({ expiresAt: "2020-01-01T00:00:00.000Z" }),
    );

    expect(html).toContain("Resend invitation");
    expect(html).not.toContain(">Revoke</button>");
    expect(html).not.toContain("later release");
  });

  it("offers no actions on revoked and accepted rows", () => {
    for (const entry of [
      invitation({ revokedAt: "2026-12-11T09:00:00.000Z" }),
      invitation({ acceptedAt: "2026-12-11T09:00:00.000Z" }),
    ]) {
      const html = renderRow(entry);
      expect(html).not.toContain('data-row-menu="');
      expect(html).not.toContain("Resend invitation");
      expect(html).not.toContain(">Revoke</button>");
      expect(html).not.toContain("later release");
    }
  });
});

describe("P-14 revoke confirmation and success copy", () => {
  it("derives the recipient's name from the email and locks the dialog copy", () => {
    expect(invitationRecipientName("noah.klein@northwind.co")).toEqual({
      fullName: "Noah Klein",
      firstName: "Noah",
    });

    expect(revokeInvitationPrompt("noah.klein@northwind.co")).toEqual({
      title: "Revoke Noah Klein's invitation?",
      description:
        "The link stops working immediately. The invitation stays in this list as revoked. Noah needs a new invitation to join.",
      confirmLabel: "Revoke invitation",
    });
  });

  it("announces revoke success politely with the exact copy", () => {
    const html = renderToStaticMarkup(
      createElement(InvitationRevokedNotice, {
        email: "noah.klein@northwind.co",
      }),
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('data-tone="success"');
    expect(html).toContain("Invitation revoked");
    expect(html).toContain(
      "The link for noah.klein@northwind.co no longer works. The invitation stays in the list.",
    );
  });

  it("renders the revoke dialog error, destructive tone and pending guards", () => {
    const html = renderToStaticMarkup(
      createElement(RevokeInvitationDialog, {
        open: true,
        email: "noah.klein@northwind.co",
        notice:
          "That invitation can no longer be revoked. Reload the page and try again.",
        pending: true,
        onOpenChange: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toContain("Revoke Noah Klein&#x27;s invitation?");
    expect(html).toContain(
      "The link stops working immediately. The invitation stays in this list as revoked. Noah needs a new invitation to join.",
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain(
      "That invitation can no longer be revoked. Reload the page and try again.",
    );
    expect(html).toContain("Revoke invitation");
    expect(html).toContain("Cancel");
    expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('data-variant="destructive"');
  });

  it("keeps the revoke dialog open and retryable on session failure", () => {
    const html = renderToStaticMarkup(
      createElement(RevokeInvitationDialog, {
        open: true,
        email: "noah.klein@northwind.co",
        notice: "Your session has expired. Sign in again and try again.",
        pending: false,
        onOpenChange: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toContain(
      "Your session has expired. Sign in again and try again.",
    );
    expect(html).not.toContain('disabled=""');
  });
});
