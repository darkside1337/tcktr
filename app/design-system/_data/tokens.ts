import { readFileSync } from "node:fs";
import path from "node:path";

import {
  contrast,
  type TokenKey,
  type TokenMap,
  type TokenMode,
} from "./contrast";

/**
 * The design-system page reads the real token declarations from
 * app/globals.css. Swatches, ratios and the token reference all come from
 * this one parse, so they cannot drift from the stylesheet that ships.
 *
 * The pure contrast helpers live in ./contrast so Client Components can use
 * them without importing this filesystem-backed module.
 */
const GLOBALS_CSS = readFileSync(
  path.join(process.cwd(), "app", "globals.css"),
  "utf8",
);

function declarationsFor(selector: string): TokenMap {
  const start = GLOBALS_CSS.indexOf(`${selector} {`);

  if (start === -1) {
    throw new Error(`No ${selector} block in app/globals.css`);
  }

  const open = GLOBALS_CSS.indexOf("{", start);
  const close = GLOBALS_CSS.indexOf("}", open);
  const block = GLOBALS_CSS.slice(open + 1, close).replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const declarations: TokenMap = {};

  for (const match of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    declarations[match[1]] = match[2].trim();
  }

  return declarations;
}

export const TOKEN_BLOCKS = {
  dark: declarationsFor(":root"),
  light: declarationsFor(".light"),
} as const satisfies Record<TokenMode, TokenMap>;

const tokenValue = (mode: TokenMode, key: TokenKey) => TOKEN_BLOCKS[mode][key];

export const ratio = (foreground: TokenKey, background: TokenKey) =>
  contrast(tokenValue("dark", foreground), tokenValue("dark", background));

export const ratioLight = (foreground: TokenKey, background: TokenKey) =>
  contrast(tokenValue("light", foreground), tokenValue("light", background));

export {
  contrast,
  formatRatio,
  TOKEN_KEYS,
  type TokenKey,
  type TokenMap,
  type TokenMode,
} from "./contrast";
