import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AcceptInvitationActionState } from "@/features/invitations/actions";

// The component reads its state from useActionState; the render test pins the
// returned state so the failure branch can be inspected without a browser.
const actionState = vi.hoisted(() => ({
  current: { status: "idle" } as { status: string },
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useActionState: () => [actionState.current, vi.fn(), false],
  };
});

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: ReactNode;
    [key: string]: unknown;
  }) => createElement("a", { href, ...props }, children),
}));

vi.mock("@/features/invitations/actions", () => ({
  acceptInvitationAction: vi.fn(),
}));

import { AcceptInvitation } from "@/features/invitations/components/accept-invitation";

function renderWithState(state: AcceptInvitationActionState): string {
  actionState.current = state as { status: string };
  return renderToStaticMarkup(
    createElement(AcceptInvitation, {
      token: "a".repeat(43),
      organizationName: "Northwind",
    }),
  );
}

describe("P-06 accept invitation failure states", () => {
  it("renders the deleted-profile terminal notice and deletion link without a retry form", () => {
    const html = renderWithState({
      status: "error",
      code: "profile-deleted",
      notice:
        "Account deletion is incomplete. Finish deleting your account before accepting an invitation.",
      token: "a".repeat(43),
    });

    expect(html).toContain("Account deletion is incomplete");
    expect(html).toContain(
      "Finish deleting your account before accepting an invitation.",
    );
    expect(html).toContain('href="/account/delete"');
    expect(html).toContain("Finish deleting your account");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("Try again");
  });

  it("keeps the organisations link and no retry form for a typed acceptance outcome", () => {
    const html = renderWithState({
      status: "error",
      code: "expired",
      notice: "Invitations last seven days. Ask an administrator to resend it.",
      token: "a".repeat(43),
    });

    expect(html).toContain("This invitation has expired");
    expect(html).toContain('href="/organisations"');
    expect(html).toContain("Go to organisations");
    expect(html).not.toContain("<form");
  });

  it("renders the retry form for an unknown failure", () => {
    const html = renderWithState({
      status: "error",
      code: "unknown",
      notice:
        "The invitation could not be accepted. Nothing was changed. Try again.",
      token: "a".repeat(43),
    });

    expect(html).toContain("The invitation could not be accepted");
    expect(html).toContain("Nothing was changed. Try again.");
    expect(html).toContain("<form");
    expect(html).toContain("Try again");
    expect(html).not.toContain('href="/account/delete"');
  });
});
