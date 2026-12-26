import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DoneStep } from "@/components/showcase/done-step";
import { EvidenceRow } from "@/components/showcase/evidence-row";
import { ProofItem } from "@/components/showcase/proof-item";
import { TourStop } from "@/components/showcase/tour-stop";
import { createTestTranslator } from "@/tests/support/i18n";
import { findPhysicalUtilities } from "@/tests/support/physical-utilities";

const en = createTestTranslator("en-GB");
const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

describe("showcase list and label elements", () => {
  it("renders DoneStep as a checked list item with a decorative glyph", () => {
    const html = renderToStaticMarkup(
      <ol>
        <DoneStep label="Assigned to yourself" />
        <DoneStep label="Replied publicly" />
        <DoneStep label="Added an internal note" />
      </ol>,
    );

    expect(html.match(/<li/g)).toHaveLength(3);
    expect(html.match(/<svg[^>]*aria-hidden="true"/g)).toHaveLength(3);
    expect(html.match(/text-success/g)).toHaveLength(3);
    expect(html).toContain("Assigned to yourself");
    expect(html).toContain("Replied publicly");
    expect(html).toContain("Added an internal note");
    expect(html).not.toContain("aria-label");
  });

  it("renders DoneStep pending and labelled statuses with visible text and aria-label", () => {
    const html = renderToStaticMarkup(
      <ol>
        <DoneStep label="Assigned to yourself" statusLabel="Done" />
        <DoneStep
          label="Added an internal note"
          done={false}
          statusLabel="Pending"
        />
      </ol>,
    );

    const items = html.match(/<li[^>]*>[\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(2);

    expect(items[0]).toContain('aria-label="Assigned to yourself: Done"');
    expect(items[0]).toContain("Assigned to yourself · Done");
    expect(items[0]).toContain("text-success");
    expect(items[0]).toContain("m5.25 8.1");

    expect(items[1]).toContain('aria-label="Added an internal note: Pending"');
    expect(items[1]).toContain("Added an internal note · Pending");
    expect(items[1]).not.toContain("text-success");
    expect(items[1]).not.toContain("m5.25 8.1");
    expect(items[1]).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>/);
    expect(items[1]).toContain("text-on-surface-variant");
  });

  it("renders EvidenceRow as a list item with source, detail and time in order", () => {
    const html = renderToStaticMarkup(
      <ul>
        <EvidenceRow
          source="Ticket history"
          detail="Jordan Blake assigned the ticket to Jordan Blake"
          when="Just now"
        />
      </ul>,
    );

    expect(html).toMatch(/<li[^>]*>/);
    const source = html.indexOf("Ticket history");
    const detail = html.indexOf(
      "Jordan Blake assigned the ticket to Jordan Blake",
    );
    const when = html.indexOf("Just now");
    expect(source).toBeGreaterThan(-1);
    expect(detail).toBeGreaterThan(source);
    expect(when).toBeGreaterThan(detail);
    expect(html).toContain("grid-cols-[104px_minmax(0,1fr)_auto]");
    expect(html).toContain("max-[720px]:grid-cols-[minmax(0,1fr)_auto]");
    expect(html).toContain("max-[720px]:col-span-2");
    expect(html).toContain("max-[720px]:col-start-1");
    expect(html).toContain("max-[720px]:col-start-2");
    expect(html).toContain("max-[720px]:row-start-1");
    expect(html).toContain("max-[720px]:row-start-2");
  });

  it("renders TourStop with its number and lead/strong/tail sentence", () => {
    const html = renderToStaticMarkup(
      <TourStop
        num="01"
        lead="Reply as "
        strong="Maya"
        tail=", the customer"
      />,
    );

    expect(html).toContain(">01</span>");
    expect(html).toContain(">Reply as </span>");
    expect(html).toContain(">Maya</strong>");
    expect(html).toContain(">, the customer</span>");
    expect(html).toContain("text-focus");
  });

  it("renders ProofItem with an h2 title and body", () => {
    const html = renderToStaticMarkup(
      <ProofItem
        title="Real sessions"
        body="Every persona is a separate Supabase Auth user with a real session. Nothing here is mocked."
      />,
    );

    expect(html).toContain(">Real sessions</h2>");
    expect(html).toContain(
      "Every persona is a separate Supabase Auth user with a real session. Nothing here is mocked.",
    );
    expect(html).toContain("max-w-[34ch]");
  });
});

describe("showcase kit constraints", () => {
  it("uses no physical directional utilities in any showcase component", () => {
    const directory = join(process.cwd(), "components/showcase");
    const files = readdirSync(directory)
      .filter((name) => name.endsWith(".tsx"))
      .sort();
    expect(files).toHaveLength(11);

    const violations = files.flatMap((file) =>
      findPhysicalUtilities(
        readFileSync(join(directory, file), "utf8"),
        `components/showcase/${file}`,
      ),
    );
    expect(violations).toEqual([]);
  });

  it("keeps every Demo catalog leaf translated and the locked uploads key exact", () => {
    expect(en("Demo.uploads.off")).toBe("Attachments are off in the demo.");
    expect(ar("Demo.uploads.off")).not.toBe(en("Demo.uploads.off"));
    expect(ar("Demo.uploads.off").trim().length).toBeGreaterThan(0);

    for (const key of [
      "Demo.bar.liveSandbox",
      "Demo.bar.reset",
      "Demo.bar.exit",
      "Demo.bar.resetConfirm.title",
      "Demo.bar.resetConfirm.confirm",
      "Demo.bar.exitConfirm.title",
      "Demo.bar.exitConfirm.confirm",
      "Demo.composer.formLabel",
      "Demo.composer.send",
      "Demo.tour.guided",
      "Demo.tour.steps.replyDone.title",
      "Demo.tour.steps.owner.evidence.history.source",
      "Demo.tour.steps.owner.title",
      "Demo.reveal.kicker",
      "Demo.reveal.title",
      "Demo.reveal.facts.filtered.value",
      "Demo.reveal.links.test",
      "Demo.ledger.title",
      "Demo.ledger.rows.maya.note",
    ] as const) {
      expect(en(key).trim().length, key).toBeGreaterThan(0);
      expect(ar(key).trim().length, key).toBeGreaterThan(0);
      expect(ar(key), key).not.toBe(en(key));
    }
  });
});
