import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AccessLedger } from "@/components/showcase/access-ledger";
import { AccessLedgerRow } from "@/components/showcase/access-ledger-row";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");

describe("AccessLedger", () => {
  it("renders the three people, their access lines and the withheld lock on Maya alone", () => {
    const html = renderToStaticMarkup(<AccessLedger />);

    expect(html).toContain("<section");
    expect(html).toContain('aria-labelledby="tk-ledger-title"');
    expect(html).toMatch(
      /<h2[^>]*id="tk-ledger-title"[^>]*>What each person sees<\/h2>/,
    );
    const heading = html.match(/<h2[^>]*id="tk-ledger-title"[^>]*>/)?.[0] ?? "";
    expect(heading).toContain("max-[720px]:text-[19px]");
    expect(heading).toContain("max-[720px]:leading-[30px]");
    expect(html).toContain(en("Demo.ledger.kicker"));
    expect(html).toContain("<ul");
    expect(html.match(/<li/g)).toHaveLength(3);

    expect(html).toContain("Maya Chen");
    expect(html).toContain("Jordan Blake");
    expect(html).toContain("Priya Nair");
    expect(html).toContain("Customer");
    expect(html).toContain("Agent");
    expect(html).toContain("Owner");
    expect(html).toContain("Public replies only");
    expect(html).toContain("All tickets and internal notes");
    expect(html).toContain("Everything staff see");
    expect(html).toContain("Internal notes not returned");
    expect(html).toContain("Queue, assignment and ticket history");
    expect(html).toContain("Dashboard, members and settings");
    expect(html).toContain(en("Demo.ledger.note").replace(/'/g, "&#x27;"));

    expect(html.match(/data-withheld="true"/g)).toHaveLength(1);
    expect(html.match(/data-withheld="false"/g)).toHaveLength(2);
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html).toContain("ps-6");
    expect(html).toContain("pe-6");
  });
});

describe("AccessLedgerRow", () => {
  it("shows the lock glyph only when withheld", () => {
    const withheld = renderToStaticMarkup(
      <ul>
        <AccessLedgerRow
          withheld
          initials="MC"
          name="Maya Chen"
          role="Customer"
          sees="Public replies only"
          note="Internal notes not returned"
        />
      </ul>,
    );

    expect(withheld).toContain('data-withheld="true"');
    expect(withheld).toContain('aria-hidden="true"');
    expect(withheld).toContain(">MC</span>");
    expect(withheld).toContain("Maya Chen");
    expect(withheld).toContain("Customer");
    expect(withheld).toContain("Public replies only");
    expect(withheld).toContain("Internal notes not returned");
    expect(withheld).toMatch(/<svg[^>]*aria-hidden="true"/);

    const visible = renderToStaticMarkup(
      <ul>
        <AccessLedgerRow
          initials="JB"
          name="Jordan Blake"
          role="Agent"
          sees="All tickets and internal notes"
          note="Queue, assignment and ticket history"
        />
      </ul>,
    );

    expect(visible).toContain('data-withheld="false"');
    expect(visible).not.toContain("<svg");
  });
});
