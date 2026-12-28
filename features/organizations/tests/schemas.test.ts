import { describe, expect, it } from "vitest";
import {
  createOrganizationInputSchema,
  deriveSlug,
  fieldErrorsFromIssues,
  NAME_MAX_LENGTH,
  organizationIdSchema,
  organizationNameSchema,
  organizationSlugSchema,
  resolveFieldErrors,
  resolveOrganizationCode,
  RESERVED_SLUGS,
  SLUG_MAX_LENGTH,
  updateOrganizationInputSchema,
} from "@/features/organizations/schemas";
import {
  ORGANIZATIONS_MESSAGE_KEYS,
  type OrganizationsErrorCode,
} from "@/features/organizations/messages";
import { createTestTranslator } from "@/tests/support/i18n";

describe("deriveSlug", () => {
  it("lowercases and hyphenates words", () => {
    expect(deriveSlug("Northwind Support")).toBe("northwind-support");
    expect(deriveSlug("NorthWind")).toBe("northwind");
  });

  it("strips diacritics rather than dropping the letter", () => {
    expect(deriveSlug("Café Société")).toBe("cafe-societe");
  });

  it("replaces punctuation and collapses repeated separators", () => {
    expect(deriveSlug("ACME, Inc.")).toBe("acme-inc");
    expect(deriveSlug("Northwind -- Support")).toBe("northwind-support");
    expect(deriveSlug("  Northwind  ")).toBe("northwind");
  });

  it("trims hyphens at both ends", () => {
    expect(deriveSlug("--Northwind--")).toBe("northwind");
    expect(deriveSlug("! Northwind !")).toBe("northwind");
  });

  it("caps the length without leaving a trailing hyphen", () => {
    const slug = deriveSlug(`${"a".repeat(63)} bc`);

    expect(slug).toHaveLength(SLUG_MAX_LENGTH - 1);
    expect(slug).not.toMatch(/-$/);

    const longSlug = deriveSlug("word ".repeat(20));
    expect(longSlug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
    expect(longSlug).not.toMatch(/-$/);
  });

  it("returns an empty string for a name with no slug characters", () => {
    expect(deriveSlug("!!!")).toBe("");
  });
});

describe("organizationNameSchema", () => {
  it("trims and accepts a normal name", () => {
    const parsed = organizationNameSchema.safeParse("  Northwind  ");
    expect(parsed.success).toBe(true);
    expect(parsed.data).toBe("Northwind");
  });

  it("rejects a blank name", () => {
    for (const name of ["", "   ", "\n\t"]) {
      expect(organizationNameSchema.safeParse(name).success, name).toBe(false);
    }
  });

  it("rejects a name past the maximum", () => {
    expect(organizationNameSchema.safeParse("a".repeat(81)).success).toBe(
      false,
    );
    expect(organizationNameSchema.safeParse("a".repeat(80)).success).toBe(true);
  });
});

describe("organizationSlugSchema", () => {
  it("accepts lowercase letters, digits and single hyphens", () => {
    for (const slug of ["northwind", "northwind-2", "a1-b2-c3"]) {
      expect(organizationSlugSchema.safeParse(slug).success, slug).toBe(true);
    }
  });

  it("rejects spaces, uppercase, leading or trailing hyphens and doubles", () => {
    for (const slug of [
      "Northwind",
      "north wind",
      "-northwind",
      "northwind-",
      "north--wind",
      "",
    ]) {
      expect(organizationSlugSchema.safeParse(slug).success, slug).toBe(false);
    }
  });

  it("rejects a slug past the maximum", () => {
    expect(
      organizationSlugSchema.safeParse("a".repeat(SLUG_MAX_LENGTH)).success,
    ).toBe(true);
    expect(
      organizationSlugSchema.safeParse("a".repeat(SLUG_MAX_LENGTH + 1)).success,
    ).toBe(false);
  });

  it("rejects every reserved route word", () => {
    for (const slug of RESERVED_SLUGS) {
      expect(organizationSlugSchema.safeParse(slug).success, slug).toBe(false);
    }
  });

  it("rejects the minimum reserved set even if the set is edited elsewhere", () => {
    for (const slug of [
      "login",
      "auth",
      "organisations",
      "o",
      "api",
      "account",
      "invite",
      "design-system",
      "_next",
    ]) {
      expect(RESERVED_SLUGS.has(slug), slug).toBe(true);
      expect(organizationSlugSchema.safeParse(slug).success, slug).toBe(false);
    }
  });
});

describe("createOrganizationInputSchema", () => {
  it("returns trimmed values for a valid input", () => {
    const parsed = createOrganizationInputSchema.safeParse({
      name: "  Northwind Support ",
      slug: " northwind-support ",
    });

    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      name: "Northwind Support",
      slug: "northwind-support",
    });
  });

  it("reports the invalid field", () => {
    const parsed = createOrganizationInputSchema.safeParse({
      name: "Northwind",
      slug: "Northwind",
    });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(["slug"]);
  });
});

describe("updateOrganizationInputSchema", () => {
  it("accepts and trims the same values as creation plus expectedSlug and expectedName", () => {
    const parsed = updateOrganizationInputSchema.safeParse({
      name: "  Northwind Support ",
      slug: " northwind-support ",
      expectedSlug: " northwind ",
      expectedName: "  Old Northwind ",
    });

    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      name: "Northwind Support",
      slug: "northwind-support",
      expectedSlug: "northwind",
      expectedName: "Old Northwind",
    });
  });

  it("rejects a blank name, bad slug, reserved slug, over-length values and bad expected values", () => {
    const valid = {
      name: "Northwind",
      slug: "northwind",
      expectedSlug: "old-slug",
      expectedName: "Old Northwind",
    };
    const invalid = [
      { ...valid, name: "   " },
      { ...valid, slug: "Not A Slug" },
      { ...valid, slug: "login" },
      { ...valid, name: "a".repeat(81) },
      { ...valid, slug: "a".repeat(SLUG_MAX_LENGTH + 1) },
      { name: "Northwind", slug: "northwind" },
      { name: "Northwind", slug: "northwind", expectedSlug: "old-slug" },
      { ...valid, expectedSlug: "" },
      { ...valid, expectedSlug: "Not A Slug" },
      { ...valid, expectedSlug: "login" },
      { ...valid, expectedName: "   " },
      { ...valid, expectedName: "a".repeat(81) },
      {
        name: "Northwind",
        slug: "northwind",
        expectedName: "Old Northwind",
      },
    ];

    for (const input of invalid) {
      expect(updateOrganizationInputSchema.safeParse(input).success).toBe(
        false,
      );
    }
  });
});

describe("organizationIdSchema", () => {
  it("accepts a UUID organisation id", () => {
    expect(
      organizationIdSchema.safeParse("9a100000-0000-4000-8000-000000000002")
        .success,
    ).toBe(true);
  });

  it("rejects a non-UUID organisation id", () => {
    for (const organizationId of ["", "not-a-uuid", "1234"]) {
      expect(organizationIdSchema.safeParse(organizationId).success).toBe(
        false,
      );
    }
  });
});

describe("stable validation codes", () => {
  function codeFor(result: {
    error?: { issues: { message: string }[] };
  }): string | undefined {
    return result.error?.issues[0]?.message;
  }

  it("puts a code, never English, in each schema issue", () => {
    expect(codeFor(organizationNameSchema.safeParse("   "))).toBe(
      "nameRequired",
    );
    expect(
      codeFor(
        organizationNameSchema.safeParse("a".repeat(NAME_MAX_LENGTH + 1)),
      ),
    ).toBe("nameTooLong");
    expect(codeFor(organizationSlugSchema.safeParse(""))).toBe("slugRequired");
    expect(
      codeFor(
        organizationSlugSchema.safeParse("a".repeat(SLUG_MAX_LENGTH + 1)),
      ),
    ).toBe("slugTooLong");
    expect(codeFor(organizationSlugSchema.safeParse("Not A Slug"))).toBe(
      "slugInvalid",
    );
    expect(codeFor(organizationSlugSchema.safeParse("login"))).toBe(
      "slugReserved",
    );
    expect(codeFor(organizationIdSchema.safeParse("nope"))).toBe(
      "organizationIdInvalid",
    );
  });
});

describe("fieldErrorsFromIssues", () => {
  it("returns stable codes per known field", () => {
    const parsed = createOrganizationInputSchema.safeParse({
      name: "",
      slug: "login",
    });

    expect(parsed.success).toBe(false);
    expect(
      fieldErrorsFromIssues(parsed.success ? [] : parsed.error.issues),
    ).toEqual({ name: "nameRequired", slug: "slugReserved" });
  });

  it("ignores English text, default Zod messages and other paths", () => {
    expect(
      fieldErrorsFromIssues([
        { path: ["name"], message: "Enter an organisation name." },
        { path: ["slug"], message: "Invalid input: expected string" },
        { path: ["expectedSlug"], message: "slugRequired" },
      ]),
    ).toEqual({});
  });

  it("keeps the first code per field", () => {
    expect(
      fieldErrorsFromIssues([
        { path: ["slug"], message: "slugRequired" },
        { path: ["slug"], message: "slugReserved" },
      ]),
    ).toEqual({ slug: "slugRequired" });
  });
});

describe("client resolvers", () => {
  const t = createTestTranslator("en-GB");

  it("renders field codes with their schema params", () => {
    expect(
      resolveFieldErrors(t, { name: "nameTooLong", slug: "slugTooLong" }),
    ).toEqual({
      name: `Use ${NAME_MAX_LENGTH} characters or fewer.`,
      slug: `Use ${SLUG_MAX_LENGTH} characters or fewer.`,
    });
  });

  it("renders the fields-before-save summary with exact plurals", () => {
    expect(t("Organizations.Validation.fieldsBeforeSave", { count: 1 })).toBe(
      "Check 1 field before you save.",
    );
    expect(t("Organizations.Validation.fieldsBeforeSave", { count: 2 })).toBe(
      "Check 2 fields before you save.",
    );
  });

  it("resolves every map entry to non-empty English", () => {
    const codes = Object.keys(
      ORGANIZATIONS_MESSAGE_KEYS,
    ) as OrganizationsErrorCode[];

    for (const code of codes) {
      expect(
        resolveOrganizationCode(t, code, { slug: "acme-hq", count: 2 }),
        code,
      ).not.toBe("");
    }
  });
});
