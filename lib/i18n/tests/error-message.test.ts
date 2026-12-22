import { describe, expect, it } from "vitest";

import { errorCodeOrFallback, resolveMessage } from "@/lib/i18n/error-message";
import type { MessageKey } from "@/lib/i18n/message-key";
import { ConflictError } from "@/lib/observability/errors";
import enMessages from "@/messages/en.json";
import {
  collectStrings,
  createTestTranslator,
  type JsonValue,
} from "@/tests/support/i18n";

const accountKeys = {
  displayNameRequired: "Account.Validation.displayNameRequired",
  displayNameTooLong: "Account.Validation.displayNameTooLong",
} as const satisfies Record<string, MessageKey>;

describe("message helper", () => {
  const t = createTestTranslator("en-GB");

  it("resolves a typed code through a message map", () => {
    expect(resolveMessage(t, accountKeys, "displayNameRequired")).toBe(
      "Enter a display name",
    );
  });

  it("passes ICU params through", () => {
    expect(
      resolveMessage(t, accountKeys, "displayNameTooLong", { max: 100 }),
    ).toBe("Keep the display name to 100 characters or fewer.");
  });

  it("renders plural messages exactly like the current English", () => {
    expect(
      resolveMessage(t, { key: "Attachments.Errors.dropped" }, "key", {
        count: 1,
      }),
    ).toBe("1 attachment expired and was removed, please re-add it.");
    expect(
      resolveMessage(t, { key: "Attachments.Errors.dropped" }, "key", {
        count: 3,
      }),
    ).toBe("3 attachments expired and were removed, please re-add them.");

    expect(
      resolveMessage(t, { key: "Organizations.Validation.fieldCount" }, "key", {
        count: 1,
      }),
    ).toBe("Check 1 field and try again.");
    expect(
      resolveMessage(t, { key: "Organizations.Validation.fieldCount" }, "key", {
        count: 4,
      }),
    ).toBe("Check 4 fields and try again.");
  });

  it("renders apostrophes inside ICU messages unchanged", () => {
    expect(
      resolveMessage(t, { key: "Conversations.Errors.rateLimit" }, "key", {
        minutes: 1,
      }),
    ).toBe("You've reached the reply limit. Try again in 1 minute.");
    expect(
      resolveMessage(t, { key: "Conversations.Errors.rateLimit" }, "key", {
        minutes: 5,
      }),
    ).toBe("You've reached the reply limit. Try again in 5 minutes.");
    expect(
      resolveMessage(t, { key: "Invitations.Errors.rateLimit" }, "key", {
        minutes: 2,
      }),
    ).toBe("You've reached the invitation limit. Try again in 2 minutes.");
  });

  it("renders plain English strings with apostrophes unchanged", () => {
    expect(
      resolveMessage(
        t,
        { key: "Account.Errors.avatarSignatureMismatch" },
        "key",
      ),
    ).toBe("This file's contents do not match its type.");
  });

  it("renders every catalog message with sample ICU values", () => {
    const values = {
      count: 3,
      max: 10,
      minutes: 3,
      status: "Open",
      priority: "High",
      label: "Status",
      slug: "acme-hq",
      organizationName: "Acme",
      email: "grace@example.test",
      signedInEmail: "grace@example.test",
      role: "agent",
      target: "RO",
      savedSlug: "acme-hq",
      loaded: "1.5 KB",
      total: "3 KB",
      name: "report.pdf",
      size: "1.5 KB",
      current: 2,
      start: 1,
      end: 20,
      page: 2,
      firstName: "Noah",
      noun: "tickets",
      day: "5 Dec",
      time: "15:04",
      ticket: "TCK-7",
      title: "New reply on TCK-7",
      names: "Northwind and Zulu Tickets",
      actor: "Rana Owner",
      event: "removed a member",
      suffix: "Clear the filters to see every event.",
      from: "Open",
      to: "Resolved",
    };
    for (const { key, value } of collectStrings(enMessages as JsonValue)) {
      // Rich tags are context variables to `t`; render them through `t.rich`
      // with each tag returning its children unchanged, as the product does.
      const tags = [
        ...new Set(
          [...value.matchAll(/<\/?([A-Za-z][\w-]*)>/g)].map((tag) => tag[1]),
        ),
      ].filter(Boolean);
      const render = () =>
        tags.length > 0
          ? t.rich(
              key as MessageKey,
              {
                ...values,
                ...Object.fromEntries(
                  tags.map((tag) => [tag, (chunks: string) => chunks]),
                ),
              } as never,
            )
          : t(key as MessageKey, values);
      expect(render, key).not.toThrow();
    }
  });
});

describe("errorCodeOrFallback", () => {
  const keys = {
    member_changed: "Members.Errors.conflict",
    slug: "Organizations.Errors.addressInUse",
    unknown: "Members.Errors.unknown",
  } as const satisfies Record<string, MessageKey>;

  it("maps a coded error to its code", () => {
    expect(
      errorCodeOrFallback(
        new ConflictError({ code: "member_changed" }),
        keys,
        "unknown",
      ),
    ).toBe("member_changed");
  });

  it("falls back for an unknown code or a non-coded error", () => {
    expect(
      errorCodeOrFallback(
        new ConflictError({ code: "other" }),
        keys,
        "unknown",
      ),
    ).toBe("unknown");
    expect(errorCodeOrFallback(new Error("plain"), keys, "unknown")).toBe(
      "unknown",
    );
  });

  it("never reads error.message", () => {
    const error = {
      code: "slug",
      params: {},
      get message(): string {
        throw new Error("message must not be read");
      },
    };

    expect(errorCodeOrFallback(error, keys, "unknown")).toBe("slug");
  });
});
