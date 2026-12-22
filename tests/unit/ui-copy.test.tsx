import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TcktrLogo } from "@/components/shared/tcktr-logo";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbList,
} from "@/components/ui/breadcrumb";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Spinner } from "@/components/ui/spinner";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");
const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

// The primitives are the English/LTR design-system island's building blocks and
// carry no copy of their own: the caller passes every label. These tests pin the
// catalog English to the primitives' retired defaults and prove a caller's
// Arabic reaches the rendered attribute.
describe("shared primitive copy", () => {
  it("keeps the English catalog byte-identical to the retired defaults", () => {
    expect(en("Common.loading")).toBe("Loading");
    expect(en("Common.breadcrumb.label")).toBe("breadcrumb");
    expect(en("Common.breadcrumb.more")).toBe("More");
    expect(en("Common.pagination.goToPrevious")).toBe("Go to previous page");
    expect(en("Common.pagination.goToNext")).toBe("Go to next page");
    expect(en("Common.pagination.morePages")).toBe("More pages");
  });

  it("translates every new shared label into Arabic", () => {
    for (const key of [
      "Common.loading",
      "Common.breadcrumb.label",
      "Common.breadcrumb.more",
      "Common.pagination.goToPrevious",
      "Common.pagination.goToNext",
      "Common.pagination.morePages",
    ] as const) {
      expect(ar(key), key).not.toBe(en(key));
      expect(ar(key).trim().length, key).toBeGreaterThan(0);
    }
  });

  it("renders the breadcrumb labels the caller passes, in both locales", () => {
    const english = renderToStaticMarkup(
      <Breadcrumb label={en("Common.breadcrumb.label")}>
        <BreadcrumbList>
          <BreadcrumbEllipsis moreLabel={en("Common.breadcrumb.more")} />
        </BreadcrumbList>
      </Breadcrumb>,
    );
    expect(english).toContain('aria-label="breadcrumb"');
    expect(english).toContain(">More<");

    const arabic = renderToStaticMarkup(
      <Breadcrumb label={ar("Common.breadcrumb.label")}>
        <BreadcrumbList>
          <BreadcrumbEllipsis moreLabel={ar("Common.breadcrumb.more")} />
        </BreadcrumbList>
      </Breadcrumb>,
    );
    expect(arabic).toContain(`aria-label="${ar("Common.breadcrumb.label")}"`);
    expect(arabic).toContain(`>${ar("Common.breadcrumb.more")}<`);
    expect(arabic).not.toContain(">More<");
  });

  it("renders the pagination labels the caller passes", () => {
    const html = renderToStaticMarkup(
      <Pagination label={en("Common.pagination.label")}>
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              href="#previous"
              text="Previous"
              label={en("Common.pagination.goToPrevious")}
            />
          </PaginationItem>
          <PaginationItem>
            <PaginationEllipsis label={en("Common.pagination.morePages")} />
          </PaginationItem>
          <PaginationItem>
            <PaginationNext
              href="#next"
              text="Next"
              label={en("Common.pagination.goToNext")}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>,
    );

    expect(html).toContain('aria-label="Pagination"');
    expect(html).toContain('aria-label="Go to previous page"');
    expect(html).toContain('aria-label="Go to next page"');
    expect(html).toContain(">More pages<");
    expect(html).toContain(">Previous<");
    expect(html).toContain(">Next<");
  });

  it("has no English spinner default", () => {
    expect(renderToStaticMarkup(<Spinner />)).not.toContain("aria-label");

    expect(
      renderToStaticMarkup(<Spinner label={en("Common.loading")} />),
    ).toContain('aria-label="Loading"');
    expect(
      renderToStaticMarkup(<Spinner label={ar("Common.loading")} />),
    ).toContain(`aria-label="${ar("Common.loading")}"`);
  });

  it("renders the logo title only from the caller's label", () => {
    expect(
      renderToStaticMarkup(<TcktrLogo arrangement="symbol" decorative />),
    ).not.toContain("<title");

    const named = renderToStaticMarkup(
      <TcktrLogo arrangement="symbol" label="Tcktr symbol" />,
    );
    expect(named).toContain("<title");
    expect(named).toContain("Tcktr symbol");
  });
});
