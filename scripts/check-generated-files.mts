import { dirtyGeneratedFiles } from "../tests/support/generated-files.ts";
import { designTokenDrift } from "./design-tokens.mts";

const dirty = dirtyGeneratedFiles();
if (dirty.length > 0) {
  console.error(
    `Tracked generated files contain non-default Next dist paths (${dirty.join(", ")}). ` +
      `Restore them with: git checkout -- ${dirty.join(" ")}`,
  );
  process.exit(1);
}

const tokenDrift = designTokenDrift();
if (tokenDrift) {
  console.error(tokenDrift);
  process.exit(1);
}
