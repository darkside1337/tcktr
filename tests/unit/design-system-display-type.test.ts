import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

// The display role is owned by DESIGN.md; these guards keep the two copies of
// it in the design-system page (the specimen and the hero) from drifting.
describe("display type role", () => {
  it("keeps DESIGN.md's 34/44 as the normative value", () => {
    const design = read("docs/DESIGN.md");

    expect(design).toContain("**Display** (34/44, 600)");
    expect(design).toMatch(/fontSize: 34px[\s\S]*?lineHeight: 44px/);
  });

  it("renders the specimen at 34/44 and labels it 34 / 44", () => {
    const typography = read(
      "app/design-system/_components/page/typography.tsx",
    );

    expect(typography).toContain(
      'className: "text-[34px] leading-[44px] font-semibold"',
    );
    expect(typography).toContain('size: "34 / 44"');
    expect(typography).not.toContain("text-4xl");
  });

  it("renders the page hero at the same display size", () => {
    const page = read("app/design-system/page.tsx");

    expect(page).toContain("text-[34px] leading-[44px]");
    expect(page).not.toContain("text-4xl");
  });
});
