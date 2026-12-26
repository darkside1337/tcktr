import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RevealCard } from "@/components/showcase/reveal-card";
import { RevealFact } from "@/components/showcase/reveal-fact";
import { Button } from "@/components/ui/button";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");

const TEST_HREF =
  "https://github.com/darkside1337/tcktr/blob/eacc10c/features/conversations/tests/queries.integration.test.ts";
const ADR_HREF =
  "https://github.com/darkside1337/tcktr/blob/eacc10c/docs/adr/0006-derived-record-visibility.md";

describe("RevealCard", () => {
  it("renders the approved kicker, title, body, facts, proof links and action in order", () => {
    const html = renderToStaticMarkup(
      <RevealCard
        action={
          <Button variant="secondary" className="w-full">
            Continue as Priya
          </Button>
        }
      />,
    );

    expect(html).toContain("<section");
    expect(html).toContain('aria-labelledby="tk-reveal-title"');
    expect(html).toContain('id="tk-reveal-title"');
    expect(html).toMatch(/<h2[^>]*id="tk-reveal-title"[^>]*>/);
    expect(html).toMatch(/<h2[^>]*tabindex="-1"[^>]*>/);
    expect(html).toContain(en("Demo.reveal.kicker"));
    expect(html).toContain(en("Demo.reveal.title").replace(/'/g, "&#x27;"));
    expect(html).toContain(en("Demo.reveal.body").replace(/'/g, "&#x27;"));

    const visible = html.indexOf("Visible to Maya");
    const filtered = html.indexOf("Filtered by row-level security");
    const notSelected = html.indexOf("Not selected for customers");
    expect(visible).toBeGreaterThan(-1);
    expect(filtered).toBeGreaterThan(visible);
    expect(notSelected).toBeGreaterThan(filtered);

    expect(html).toContain("Public replies and status changes");
    expect(html).toContain("Internal notes");
    expect(html).toContain("Priority and assignee");

    expect(html).toContain(`href="${TEST_HREF}"`);
    expect(html).toContain(`href="${ADR_HREF}"`);
    expect(html).toContain("See the RLS policy test");
    expect(html).toContain("Read the visibility decision");
    expect(html).not.toContain("blob/main");

    expect(html).toContain("max-[900px]:min-h-11");
    expect(html).toContain("pointer-coarse:min-h-11");
    expect(html).toContain("ms-auto");
    expect(html).toContain("max-[720px]:ms-0");
    expect(html).toContain("max-[720px]:*:w-full");
    expect(html).toContain("max-[720px]:w-full");

    const sectionTag = html.match(/<section[^>]*>/)?.[0] ?? "";
    expect(sectionTag).toContain("gap-4");
    expect(sectionTag).toContain("max-[720px]:gap-2");
    expect(sectionTag).not.toContain("gap-3");
    const factsGrid = html.match(/<div class="grid[^"]*">/)?.[0] ?? "";
    expect(factsGrid).toContain("gap-4");
    expect(factsGrid).toContain("pt-4");
    expect(factsGrid).toContain("max-[720px]:gap-2");

    const testLink = html.indexOf("See the RLS policy test");
    const adrLink = html.indexOf("Read the visibility decision");
    const action = html.indexOf("Continue as Priya");
    expect(action).toBeGreaterThan(-1);
    expect(testLink).toBeGreaterThan(notSelected);
    expect(adrLink).toBeGreaterThan(testLink);
    expect(action).toBeGreaterThan(adrLink);
  });

  it("accepts title, body and facts overrides", () => {
    const html = renderToStaticMarkup(
      <RevealCard
        title="Custom reveal"
        body="Custom explanation"
        facts={[{ label: "Custom label", value: "Custom value" }]}
      />,
    );

    expect(html).toContain("Custom reveal");
    expect(html).toContain("Custom explanation");
    expect(html).toContain("Custom label");
    expect(html).toContain("Custom value");
    expect(html).not.toContain("Visible to Maya");
    expect(html).not.toContain("Continue as Priya");
  });

  it("renders aside before the action in the footer group", () => {
    const html = renderToStaticMarkup(
      <RevealCard
        aside={<button type="button">Skip tour</button>}
        action={<button type="button">Continue as Priya</button>}
      />,
    );

    const aside = html.indexOf("Skip tour");
    const action = html.indexOf("Continue as Priya");
    expect(aside).toBeGreaterThan(-1);
    expect(action).toBeGreaterThan(aside);
    expect(
      html.match(/max-\[720px\]:w-full/g)?.length ?? 0,
    ).toBeGreaterThanOrEqual(1);
    expect(html).toContain("ms-auto");
    expect(html).toContain("max-[720px]:ms-0");
  });

  it("renders exactly one polite visually hidden status region when status is truthy", () => {
    const html = renderToStaticMarkup(
      <RevealCard status="What just happened. Maya can't receive internal notes." />,
    );

    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
    expect(html).toMatch(
      /<p(?=[^>]*\brole="status")(?=[^>]*\baria-live="polite")(?=[^>]*\baria-atomic="true")(?=[^>]*\bclass="sr-only")[^>]*>What just happened\. Maya can&#x27;t receive internal notes\.<\/p>/,
    );
  });

  it("omits the status region when status is absent", () => {
    const html = renderToStaticMarkup(<RevealCard />);

    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('aria-live="polite"');
  });
});

describe("RevealFact", () => {
  it("renders a label and value pair", () => {
    const html = renderToStaticMarkup(
      <RevealFact
        label="Filtered by row-level security"
        value="Internal notes"
      />,
    );

    expect(html).toContain("Filtered by row-level security");
    expect(html).toContain("Internal notes");
    expect(html).toMatch(
      /<span[^>]*>Filtered by row-level security<\/span><span[^>]*>Internal notes<\/span>/,
    );
  });
});
