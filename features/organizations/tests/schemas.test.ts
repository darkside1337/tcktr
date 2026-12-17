import { describe, expect, it } from "vitest";
import {
  createOrganizationInputSchema,
  deriveSlug,
  organizationIdSchema,
  organizationNameSchema,
  organizationSlugSchema,
  RESERVED_SLUGS,
  SLUG_MAX_LENGTH,
  updateOrganizationInputSchema,
  updateOrganizationTargetSchema,
} from "../schemas";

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
  it("accepts and trims the same values as creation plus expectedSlug", () => {
    const parsed = updateOrganizationInputSchema.safeParse({
      name: "  Northwind Support ",
      slug: " northwind-support ",
      expectedSlug: " northwind ",
    });

    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      name: "Northwind Support",
      slug: "northwind-support",
      expectedSlug: "northwind",
    });
  });

  it("rejects a blank name, bad slug, reserved slug, over-length values and a bad expectedSlug", () => {
    const valid = {
      name: "Northwind",
      slug: "northwind",
      expectedSlug: "old-slug",
    };
    const invalid = [
      { ...valid, name: "   " },
      { ...valid, slug: "Not A Slug" },
      { ...valid, slug: "login" },
      { ...valid, name: "a".repeat(81) },
      { ...valid, slug: "a".repeat(SLUG_MAX_LENGTH + 1) },
      { name: "Northwind", slug: "northwind" },
      { ...valid, expectedSlug: "" },
      { ...valid, expectedSlug: "Not A Slug" },
      { ...valid, expectedSlug: "login" },
    ];

    for (const input of invalid) {
      expect(updateOrganizationInputSchema.safeParse(input).success).toBe(
        false,
      );
    }
  });
});

describe("updateOrganizationTargetSchema", () => {
  it("accepts a UUID organisation id", () => {
    const parsed = updateOrganizationTargetSchema.safeParse({
      organizationId: "9a100000-0000-4000-8000-000000000002",
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects a non-UUID organisation id", () => {
    for (const organizationId of ["", "not-a-uuid", "1234"]) {
      expect(organizationIdSchema.safeParse(organizationId).success).toBe(
        false,
      );
      expect(
        updateOrganizationTargetSchema.safeParse({ organizationId }).success,
      ).toBe(false);
    }
  });
});
