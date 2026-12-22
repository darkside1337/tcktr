import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createTestTranslator } from "@/tests/support/i18n";

vi.mock("@/lib/i18n/actions", () => ({
  setLocaleAction: vi.fn(),
}));

import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { AccountView } from "@/features/account/components/account-view";
import { LanguageSectionView } from "@/features/account/components/language-section";

const en = createTestTranslator("en-GB");
const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

function render(locale: "en" | "ar", label = "Language") {
  return renderToStaticMarkup(<LocaleSwitcher locale={locale} label={label} />);
}

function inputFor(html: string, value: string) {
  return html.match(new RegExp(`<input[^>]*value="${value}"[^>]*>`))?.[0] ?? "";
}

describe("LocaleSwitcher", () => {
  it("renders both endonyms, each in its own language", () => {
    const html = render("en");

    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("English");
    expect(html).toContain("العربية");
    expect(html).toContain('lang="en"');
    expect(html).toContain('lang="ar"');
  });

  it("names the group from the caller's translated label", () => {
    const label = ar("Common.language.label");
    const html = render("ar", label);

    expect(html).toContain(`aria-label="${label}"`);
  });

  it("checks the option matching the current locale", () => {
    const english = render("en");
    expect(inputFor(english, "en")).toContain("checked");
    expect(inputFor(english, "ar")).not.toContain("checked");

    const arabic = render("ar");
    expect(inputFor(arabic, "en")).not.toContain("checked");
    expect(inputFor(arabic, "ar")).toContain("checked");
  });

  it("resolves the language label in both catalogs", () => {
    expect(en("Common.language.label")).toBe("Language");
    expect(ar("Common.language.label")).toBe("اللغة");
  });
});

describe("Account language section", () => {
  it("renders the Language section with the current locale selected", () => {
    const html = renderToStaticMarkup(<LanguageSectionView locale="ar" />);

    expect(html).toContain(">Language<");
    expect(html).toContain('role="radiogroup"');
    expect(inputFor(html, "ar")).toContain("checked");
    expect(inputFor(html, "en")).not.toContain("checked");
  });

  it("sits immediately after Appearance and before the other sections", () => {
    const html = renderToStaticMarkup(
      <AccountView
        profile={<i data-slot="profile" />}
        appearance={<i data-slot="appearance" />}
        language={<i data-slot="language" />}
        organisations={<i data-slot="organisations" />}
        account={<i data-slot="account" />}
      />,
    );

    const order = ["appearance", "language", "organisations", "account"].map(
      (slot) => html.indexOf(`data-slot="${slot}"`),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("renders no language markup when the page omits the section", () => {
    const html = renderToStaticMarkup(
      <AccountView
        profile={<i data-slot="profile" />}
        appearance={<i data-slot="appearance" />}
        organisations={<i data-slot="organisations" />}
        account={<i data-slot="account" />}
      />,
    );

    expect(html).not.toContain('data-slot="language"');
    expect(html).not.toContain('role="radiogroup"');
  });
});
