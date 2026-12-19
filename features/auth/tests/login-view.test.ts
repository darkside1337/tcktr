import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ACCOUNT_DELETED_LOGIN_REASON } from "@/features/account/domain";

vi.mock("@/components/shared/auth-card", async () => ({
  ...(await import("@/components/shared/auth-card")),
}));
vi.mock("@/components/shared/auth-shell", async () => ({
  ...(await import("@/components/shared/auth-shell")),
}));
vi.mock("@/components/shared/google-button", async () => {
  const React = await import("react");
  return {
    GoogleButton: ({ label = "Continue with Google" }: { label?: string }) =>
      React.createElement("button", null, label),
  };
});
vi.mock("@/components/shared/inline-notice", async () => ({
  ...(await import("@/components/shared/inline-notice")),
}));

import {
  LoginView,
  parseLoginReason,
} from "@/features/auth/components/login-view";

function renderLogin(reason?: Parameters<typeof LoginView>[0]["reason"]) {
  return renderToStaticMarkup(createElement(LoginView, { reason }));
}

describe("P-01 login notices", () => {
  it("accepts the account-deleted reason without changing the other reasons", () => {
    expect(parseLoginReason(ACCOUNT_DELETED_LOGIN_REASON)).toBe(
      "account-deleted",
    );
    expect(parseLoginReason("provider-error")).toBe("provider-error");
    expect(parseLoginReason("session-expired")).toBe("session-expired");
    expect(parseLoginReason("rate-limited")).toBe("rate-limited");
    expect(parseLoginReason("cancelled")).toBe("cancelled");
    expect(parseLoginReason("account_deleted")).toBeUndefined();
  });

  it("renders the account-deleted notice in the existing success slot", () => {
    const html = renderLogin("account-deleted");

    expect(html).toContain('data-tone="success"');
    expect(html).toContain('role="status"');
    expect(html).toContain("Account deleted");
    expect(html).toContain(
      "You have been signed out. Your history stays with your tickets, shown as Deleted User.",
    );
    expect(html).toContain("Continue with Google");
    expect(html).not.toContain("Delete account");
  });

  it("keeps the session-expired and provider-error notices unchanged", () => {
    const expired = renderLogin("session-expired");
    expect(expired).toContain("Your session expired.");
    expect(expired).toContain("Sign in again to continue where you left off.");
    expect(expired).not.toContain("Account deleted");

    const provider = renderLogin("provider-error");
    expect(provider).toContain("Google could not complete the sign-in.");
    expect(provider).toContain("Try again with Google");
    expect(provider).not.toContain("Account deleted");
  });
});
