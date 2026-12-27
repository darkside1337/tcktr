import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  DESIGN_TOKENS_CSS_PATH,
  DESIGN_TOKENS_GENERATED_PATH,
  renderTokensModule,
} from "./design-tokens.mts";

const root = process.cwd();
const css = readFileSync(path.join(root, DESIGN_TOKENS_CSS_PATH), "utf8");
const output = path.join(root, DESIGN_TOKENS_GENERATED_PATH);

mkdirSync(path.dirname(output), { recursive: true });
writeFileSync(output, renderTokensModule(css));
console.log(`Generated ${DESIGN_TOKENS_GENERATED_PATH}`);
