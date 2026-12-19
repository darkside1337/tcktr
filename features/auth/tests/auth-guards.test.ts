import { describe, expect, it, vi } from "vitest";

// login-view imports its presentational pieces via "@/…", which Vitest cannot
// resolve; stub them only so the real guard helpers still run (same pattern as
// callback-route.test.ts). LoginView itself is never rendered here.
vi.mock("@/components/shared/auth-card", () => ({ AuthCard: () => null }));
vi.mock("@/components/shared/auth-shell", () => ({ AuthShell: () => null }));
vi.mock("@/components/shared/google-button", () => ({
  GoogleButton: () => null,
}));
vi.mock("@/components/shared/inline-notice", () => ({
  InlineNotice: () => null,
}));

import {
  parseLoginReason,
  resolveNextPath,
} from "@/features/auth/components/login-view";
import { inviteReturnPath } from "@/proxy";

type NextInput = string | string[] | null | undefined;

const acceptedNext: Array<[NextInput, string]> = [
  ["/", "/"],
  ["/organisations", "/organisations"],
  ["/o/acme/tickets", "/o/acme/tickets"],
  ["/o/acme/tickets?status=open&page=2", "/o/acme/tickets?status=open&page=2"],
  ["/o/acme/tickets/7#thread", "/o/acme/tickets/7#thread"],
  ["/account?tab=security", "/account?tab=security"],
  // Only the first array element is consulted; later elements never rescue
  // or replace it.
  [["/organisations"], "/organisations"],
  [["/organisations", "//evil.example"], "/organisations"],
];

const rejectedNext: NextInput[] = [
  undefined,
  null,
  "",
  [],
  [""],
  // Protocol-relative and scheme-relative forms.
  "//evil.example",
  "///evil.example",
  "//evil.example/phish?x=1",
  // Absolute and non-path URLs.
  "https://evil.example/phish",
  "http://evil.example",
  "https:evil.example",
  "javascript:alert(1)",
  "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
  // No leading slash.
  "evil.example",
  "relative/path",
  " organisations",
  // Backslash forms, anywhere in the value.
  "\\evil.example",
  "\\\\evil.example",
  "/\\evil.example",
  "/\\/evil.example",
  "/o\\acme\\tickets",
  // Literal C0 controls, including the tab/newline forms a URL parser strips
  // ("/\t/evil.example" parses as protocol-relative) and a trailing tab.
  "/\t/evil.example",
  "/\n/evil.example",
  "/\r/evil.example",
  "/\u0000/evil.example",
  "/\u000b/evil.example",
  "/\u001f/evil.example",
  "/o/acme\t",
  // An unsafe first array element is dropped, not skipped for a safe second.
  ["//evil.example", "/organisations"],
];

describe("resolveNextPath", () => {
  it.each(acceptedNext)("accepts %j as %j", (input, expected) => {
    expect(resolveNextPath(input)).toBe(expected);
  });

  it.each(rejectedNext)("rejects %j", (input) => {
    expect(resolveNextPath(input)).toBeUndefined();
  });

  // Encoded slash/backslash/control immediately after the leading slash
  // decode to the protocol-relative, backslash and stripped-control forms
  // above (e.g. "/%2f%2fevil.example" decodes to "//evil.example"), so they
  // must not survive either, in any letter case.
  it.each([
    "/%2f%2fevil.example",
    "/%2F%2Fevil.example",
    "/%2fevil.example",
    "/%2Fevil.example",
    "/%5cevil.example",
    "/%5C%5Cevil.example",
    "/%5c/evil.example",
    "/%09/evil.example",
    "/%0a/evil.example",
    "/%0D/evil.example",
    "/%00/evil.example",
  ])("rejects encoded leading form %j", (input) => {
    expect(resolveNextPath(input)).toBeUndefined();
  });
});

describe("parseLoginReason", () => {
  it.each(["provider-error", "session-expired", "rate-limited", "cancelled"])(
    "accepts the valid reason %j",
    (reason) => {
      expect(parseLoginReason(reason)).toBe(reason);
    },
  );

  it.each([
    undefined,
    "",
    "unknown",
    "provider_error",
    "session_expired",
    "Provider-Error",
    " provider-error",
    "provider-error ",
    "/provider-error",
    [],
    // Only the first array element is consulted.
    ["unknown", "cancelled"],
  ])("rejects %j", (input) => {
    expect(parseLoginReason(input)).toBeUndefined();
  });

  it("takes the first element of an array reason", () => {
    expect(parseLoginReason(["cancelled", "provider-error"])).toBe("cancelled");
  });
});

// 32 random bytes encode to 43 unpadded base64url characters (schemas.ts).
const VALID_TOKEN = "A".repeat(43);
const MIXED_TOKEN = "aB1_-".repeat(8) + "aB1";

describe("inviteReturnPath", () => {
  it.each([`/invite/${VALID_TOKEN}`, `/invite/${MIXED_TOKEN}`])(
    "accepts the valid invite path %j unchanged",
    (pathname) => {
      expect(inviteReturnPath(pathname)).toBe(pathname);
    },
  );

  it.each([
    undefined,
    null,
    "",
    // Not an /invite/<token> path at all.
    "/invite",
    "/invitations/abc",
    `/INVITE/${VALID_TOKEN}`,
    `/login?next=/invite/${VALID_TOKEN}`,
    `https://evil.example/invite/${VALID_TOKEN}`,
    `//evil.example/invite/${VALID_TOKEN}`,
    `/invite\\${VALID_TOKEN}`,
    "/o/acme/tickets",
    // Empty, nested or trailing-slash tokens.
    "/invite/",
    `/invite//${VALID_TOKEN}`,
    `/invite/${VALID_TOKEN}/extra`,
    `/invite/${VALID_TOKEN}/`,
    // Token-shape failures: length, charset, padding and separators.
    `/invite/${"A".repeat(42)}`,
    `/invite/${"A".repeat(44)}`,
    `/invite/${"A".repeat(42)}+`,
    `/invite/${"A".repeat(42)}=`,
    `/invite/${"A".repeat(42)}.`,
    `/invite/${"A".repeat(42)}\\`,
    `/invite/${"A".repeat(21)}\t${"A".repeat(21)}`,
    `/invite/${VALID_TOKEN} `,
    `/invite/ ${VALID_TOKEN}`,
    // Encoded separators and smuggled query/fragment suffixes never pass the
    // token schema.
    `/invite/${"%2f".repeat(15)}`,
    `/invite/${VALID_TOKEN}%2fextra`,
    `/invite/${VALID_TOKEN}?next=//evil.example`,
    `/invite/${VALID_TOKEN}#frag`,
  ])("rejects %j", (pathname) => {
    expect(inviteReturnPath(pathname)).toBeNull();
  });
});
