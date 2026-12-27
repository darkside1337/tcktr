import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  DESIGN_TOKENS_CSS_PATH,
  DESIGN_TOKENS_GENERATED_PATH,
  designTokenDrift,
  parseTokenBlocks,
  renderTokensModule,
} from "../../scripts/design-tokens.mts";
import {
  ratio,
  ratioLight,
  TOKEN_BLOCKS,
  type TokenMap,
} from "@/app/design-system/_data/tokens";

const roots: string[] = [];

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "tcktr-design-tokens-"));
  roots.push(root);
  return root;
}

function writeRepoFile(root: string, relativePath: string, content: string) {
  const target = join(root, relativePath);
  mkdirSync(join(target, ".."), { recursive: true });
  writeFileSync(target, content);
}

const readRepoFile = (relativePath: string) =>
  readFileSync(join(process.cwd(), relativePath), "utf8");

const FIXTURE_CSS = `@theme inline {
  --ignored-theme: #ffffff;
}

:root {
  color-scheme: dark;
  --font-app-sans: var(--font-sen), ui-sans-serif, system-ui, sans-serif;
  /* comment removed */
  --surface: var(--card);
  --background: #101010;
  --multiline: first
    second;
}

.light {
  --background: #f7f7f7;
  --foreground: #111111;
}

:lang(ar) {
  --font-app-sans: "Noto Sans Arabic", sans-serif;
}

[data-design-system-island] {
  --background: #000000;
}
`;

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("parseTokenBlocks", () => {
  it("reproduces the legacy flat-block parser exactly", () => {
    expect(parseTokenBlocks(FIXTURE_CSS)).toEqual({
      dark: {
        "font-app-sans":
          "var(--font-sen), ui-sans-serif, system-ui, sans-serif",
        surface: "var(--card)",
        background: "#101010",
        multiline: "first\n    second",
      },
      light: {
        background: "#f7f7f7",
        foreground: "#111111",
      },
    });
    expect(Object.keys(parseTokenBlocks(FIXTURE_CSS).dark)).toEqual([
      "font-app-sans",
      "surface",
      "background",
      "multiline",
    ]);
  });

  it("throws the legacy error when a block is missing", () => {
    expect(() => parseTokenBlocks(":root { --a: #000; }")).toThrow(
      "No .light block in app/globals.css",
    );
    expect(() => parseTokenBlocks(".light { --a: #fff; }")).toThrow(
      "No :root block in app/globals.css",
    );
  });
});

describe("renderTokensModule", () => {
  it("renders a deterministic build-safe module in source order", () => {
    expect(renderTokensModule(FIXTURE_CSS)).toBe(
      `// Generated from app/globals.css by scripts/generate-design-tokens.mts.
// Do not edit by hand; run: pnpm run tokens:generate
import type { TokenMap, TokenMode } from "./contrast";

export const TOKEN_BLOCKS = {
  dark: {
    "font-app-sans": "var(--font-sen), ui-sans-serif, system-ui, sans-serif",
    surface: "var(--card)",
    background: "#101010",
    multiline: "first\\n    second",
  },
  light: {
    background: "#f7f7f7",
    foreground: "#111111",
  },
} as const satisfies Record<TokenMode, TokenMap>;
`,
    );
  });
});

describe("designTokenDrift", () => {
  it("returns null when the generated file matches app/globals.css", () => {
    const root = tempRoot();
    writeRepoFile(root, DESIGN_TOKENS_CSS_PATH, FIXTURE_CSS);
    writeRepoFile(
      root,
      DESIGN_TOKENS_GENERATED_PATH,
      renderTokensModule(FIXTURE_CSS),
    );

    expect(designTokenDrift(root)).toBeNull();
  });

  it("reports stale output when the stylesheet changes", () => {
    const root = tempRoot();
    writeRepoFile(root, DESIGN_TOKENS_CSS_PATH, FIXTURE_CSS);
    writeRepoFile(
      root,
      DESIGN_TOKENS_GENERATED_PATH,
      renderTokensModule(FIXTURE_CSS),
    );
    writeRepoFile(
      root,
      DESIGN_TOKENS_CSS_PATH,
      FIXTURE_CSS.replace("#101010", "#121212"),
    );

    const drift = designTokenDrift(root);
    expect(drift).toContain(DESIGN_TOKENS_GENERATED_PATH);
    expect(drift).toContain("pnpm run tokens:generate");
  });

  it("reports a missing generated file", () => {
    const root = tempRoot();
    writeRepoFile(root, DESIGN_TOKENS_CSS_PATH, FIXTURE_CSS);

    const drift = designTokenDrift(root);
    expect(drift).toContain(DESIGN_TOKENS_GENERATED_PATH);
    expect(drift).toContain("pnpm run tokens:generate");
  });
});

describe("real design tokens", () => {
  const css = readRepoFile(DESIGN_TOKENS_CSS_PATH);
  const parsed = parseTokenBlocks(css);

  it("keeps the committed generated module in parity with app/globals.css", () => {
    expect(renderTokensModule(css)).toBe(
      readRepoFile(DESIGN_TOKENS_GENERATED_PATH),
    );
  });

  it("exposes the legacy token maps with exact counts, order and raw values", () => {
    expect(TOKEN_BLOCKS.dark).toEqual(parsed.dark);
    expect(TOKEN_BLOCKS.light).toEqual(parsed.light);
    expect(Object.keys(TOKEN_BLOCKS.dark)).toHaveLength(52);
    expect(Object.keys(TOKEN_BLOCKS.light)).toHaveLength(43);
    expect(Object.keys(TOKEN_BLOCKS.dark)[0]).toBe("font-app-sans");
    expect(Object.keys(TOKEN_BLOCKS.light)[0]).toBe("background");
    expect(Object.keys(TOKEN_BLOCKS.light)).toEqual(Object.keys(parsed.light));
    expect(TOKEN_BLOCKS.dark.surface).toBe("var(--card)");
    expect((TOKEN_BLOCKS.dark as TokenMap)["font-app-sans"]).toBe(
      "var(--font-sen), ui-sans-serif, system-ui, sans-serif",
    );
    expect(TOKEN_BLOCKS.light.background).toBe("#f7f7f7");
    expect("font-app-sans" in TOKEN_BLOCKS.light).toBe(false);
    expect("radius" in TOKEN_BLOCKS.light).toBe(false);
    expect("surface" in TOKEN_BLOCKS.light).toBe(false);
  });

  it("computes ratios from the generated blocks", () => {
    expect(ratio("foreground", "background")).toBeCloseTo(17.453283, 5);
    expect(ratioLight("foreground", "background")).toBeCloseTo(17.626184, 5);
  });
});
