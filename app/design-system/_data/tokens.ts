import {
  contrast,
  type TokenKey,
  type TokenMap,
  type TokenMode,
} from "./contrast";
import { TOKEN_BLOCKS } from "./tokens.generated";

/**
 * The design-system page reads the generated token declarations produced from
 * app/globals.css. Swatches, ratios and the token reference all come from the
 * committed generated module, so they cannot drift from the stylesheet that
 * ships without the drift check failing.
 *
 * The pure contrast helpers live in ./contrast so Client Components can use
 * them without importing this module.
 */
export { TOKEN_BLOCKS };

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
