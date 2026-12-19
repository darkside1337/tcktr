import fs from "node:fs";
import { describe, expect, it } from "vitest";

describe("Arabic font loader", () => {
  const source = fs.readFileSync("i18n/fonts.ts", "utf8");

  it("loads IBM Plex Sans Arabic self-hosted from next/font with the arabic subset", () => {
    expect(source).toContain("IBM_Plex_Sans_Arabic");
    expect(source).toContain('from "next/font/google"');
    expect(source).toContain('subsets: ["arabic"]');
    expect(source).toContain('variable: "--font-arabic"');
  });

  it("loads the 400/500/600/700 weights", () => {
    expect(source).toMatch(/weight: \["400", "500", "600", "700"\]/);
  });

  it("does not preload the Arabic files", () => {
    expect(source).toContain("preload: false");
  });
});

describe("Arabic font wiring", () => {
  it("carries both font variables on the root html element", () => {
    const layout = fs.readFileSync("app/layout.tsx", "utf8");
    expect(layout).toContain("sen.variable");
    expect(layout).toContain("arabic.variable");
  });

  it("scopes the Arabic font and typography tokens under :lang(ar)", () => {
    const css = fs.readFileSync("app/globals.css", "utf8");
    expect(css).toContain(":lang(ar)");
    expect(css).toContain("var(--font-arabic)");
    expect(css).toContain("--arabic-leading-body");
    expect(css).toContain("--arabic-leading-heading");
    expect(css).toContain("--arabic-leading-display");
    expect(css).toContain("--arabic-leading-lead");
    expect(css).toContain("--arabic-leading-caption");
  });

  it("keeps the default app font on Sen", () => {
    const css = fs.readFileSync("app/globals.css", "utf8");
    expect(css).toContain("--font-app-sans: var(--font-sen)");
  });
});
