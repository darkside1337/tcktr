import { readFileSync } from "node:fs";
import path from "node:path";

export const DESIGN_TOKENS_CSS_PATH = "app/globals.css";
export const DESIGN_TOKENS_GENERATED_PATH =
  "app/design-system/_data/tokens.generated.ts";

export type TokenMap = Record<string, string>;
export type TokenMode = "dark" | "light";
export type TokenBlocks = Record<TokenMode, TokenMap>;

function declarationsFor(css: string, selector: string): TokenMap {
  const start = css.indexOf(`${selector} {`);

  if (start === -1) {
    throw new Error(`No ${selector} block in app/globals.css`);
  }

  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const block = css.slice(open + 1, close).replace(/\/\*[\s\S]*?\*\//g, "");
  const declarations: TokenMap = {};

  for (const match of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    declarations[match[1]] = match[2].trim();
  }

  return declarations;
}

export function parseTokenBlocks(css: string): TokenBlocks {
  return {
    dark: declarationsFor(css, ":root"),
    light: declarationsFor(css, ".light"),
  };
}

const identifier = /^[A-Za-z_$][\w$]*$/;

const renderKey = (key: string) =>
  identifier.test(key) ? key : JSON.stringify(key);

export function renderTokensModule(css: string): string {
  const blocks = parseTokenBlocks(css);
  const modes: TokenMode[] = ["dark", "light"];
  const body = modes
    .map((mode) => {
      const entries = Object.entries(blocks[mode])
        .map(
          ([key, value]) => `    ${renderKey(key)}: ${JSON.stringify(value)},`,
        )
        .join("\n");
      return `  ${mode}: {\n${entries}\n  },`;
    })
    .join("\n");

  return `// Generated from ${DESIGN_TOKENS_CSS_PATH} by scripts/generate-design-tokens.mts.
// Do not edit by hand; run: pnpm run tokens:generate
import type { TokenMap, TokenMode } from "./contrast";

export const TOKEN_BLOCKS = {
${body}
} as const satisfies Record<TokenMode, TokenMap>;
`;
}

export function designTokenDrift(root = process.cwd()): string | null {
  const css = readFileSync(path.join(root, DESIGN_TOKENS_CSS_PATH), "utf8");
  const expected = renderTokensModule(css);
  let actual: string;

  try {
    actual = readFileSync(
      path.join(root, DESIGN_TOKENS_GENERATED_PATH),
      "utf8",
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return `Generated design tokens are missing: ${DESIGN_TOKENS_GENERATED_PATH}. Run: pnpm run tokens:generate`;
    }
    throw error;
  }

  if (actual !== expected) {
    return `Generated design tokens are stale: ${DESIGN_TOKENS_GENERATED_PATH}. Run: pnpm run tokens:generate`;
  }

  return null;
}
