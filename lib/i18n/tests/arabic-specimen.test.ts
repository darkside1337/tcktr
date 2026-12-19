import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ArabicTypography } from "@/app/design-system/_components/page/arabic-typography";

const ROLES = [
  "Display",
  "Heading",
  "Subheading",
  "Lead",
  "Body",
  "UI",
  "Caption",
  "Label",
];

const ROWS = [
  { row: "queue", height: "56" },
  { row: "nav", height: "36" },
  { row: "admin", height: "64" },
];

describe("Arabic typography specimen", () => {
  const html = renderToStaticMarkup(createElement(ArabicTypography));

  it("is a nested Arabic sub-island", () => {
    expect(html).toContain('data-specimen="arabic-typography"');
    expect(html).toContain('lang="ar"');
    expect(html).toContain('dir="rtl"');
  });

  it("covers every type role", () => {
    for (const role of ROLES) {
      expect(html).toContain(`data-type-role="${role}"`);
    }
  });

  it("includes mixed Latin tokens, an email and Latin digits", () => {
    expect(html).toContain("TCK-123");
    expect(html).toContain("@");
    expect(html).toMatch(/[0-9]/);
  });

  it("renders fixed-height row samples", () => {
    for (const { row, height } of ROWS) {
      expect(html).toContain(`data-specimen-row="${row}"`);
      expect(html).toContain(`data-row-height="${height}"`);
      expect(html).toContain(`height:${height}px`);
    }
  });

  it("keeps sample text hard-coded rather than in the message catalog", () => {
    const source = fs.readFileSync(
      "app/design-system/_components/page/arabic-typography.tsx",
      "utf8",
    );
    expect(source).not.toContain("next-intl");
    expect(source).not.toContain("messages/");
  });
});
