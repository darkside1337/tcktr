import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl";

describe("Node ICU spike (ar-u-ca-gregory-nu-latn)", () => {
  const locale = "ar-u-ca-gregory-nu-latn";

  it("resolves Arabic plural categories 0,1,2,3,11,100 with # placeholders", () => {
    const t = createTranslator({
      locale,
      messages: {
        items:
          "{count, plural, zero {لا عناصر} one {عنصر واحد} two {عنصران} few {# عناصر} many {# عنصرا} other {# عنصر}}",
      },
    } as any);

    expect(t("items", { count: 0 })).toBe("لا عناصر");
    expect(t("items", { count: 1 })).toBe("عنصر واحد");
    expect(t("items", { count: 2 })).toBe("عنصران");
    expect(t("items", { count: 3 })).toBe("3 عناصر");
    expect(t("items", { count: 11 })).toBe("11 عنصرا");
    expect(t("items", { count: 100 })).toBe("100 عنصر");
  });

  it("supports unnamed ICU plural placeholders", () => {
    const t = createTranslator({
      locale,
      messages: {
        items:
          "{count, plural, zero {لا عناصر} one {عنصر واحد} two {عنصران} few {{count} عناصر} many {{count} عنصرا} other {{count} عنصر}}",
      },
    } as any);

    expect(t("items", { count: 3 })).toBe("3 عناصر");
    expect(t("items", { count: 11 })).toBe("11 عنصرا");
    expect(t("items", { count: 100 })).toBe("100 عنصر");
  });

  it("keeps Latin digits and Gregorian dates under the Arabic Intl tag", () => {
    const number = new Intl.NumberFormat(locale).format(12345);
    expect(number).toBe("12,345");
    expect(number).not.toMatch(/[٠-٩]/);

    const date = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date("2026-12-05T15:04:05Z"));
    expect(date).toContain("2026");
    // Latin digits, not Arabic-Indic.
    expect(date).not.toMatch(/[٠-٩]/);
  });

  it("honors the tag in Intl.ListFormat and Intl.RelativeTimeFormat", () => {
    expect(
      new Intl.ListFormat(locale, {
        style: "long",
        type: "conjunction",
      }).format(["أ", "ب", "ج"]),
    ).toBe("أ وب وج");

    const relative = new Intl.RelativeTimeFormat(locale, {
      numeric: "always",
      style: "long",
    }).format(-3, "minute");
    expect(relative).toContain("3");
    expect(relative).not.toMatch(/[٠-٩]/);
  });

  it("keeps English date and list output byte-identical", () => {
    expect(
      new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date("2026-12-05T15:04:05Z")),
    ).toBe("5 Dec 2026");

    expect(
      new Intl.ListFormat("en-GB", {
        style: "long",
        type: "conjunction",
      }).format(["a", "b", "c"]),
    ).toBe("a, b and c");
  });
});
