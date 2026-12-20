import { dirtyGeneratedFiles } from "../tests/support/generated-files.ts";

const dirty = dirtyGeneratedFiles();
if (dirty.length > 0) {
  console.error(
    `Tracked generated files contain non-default Next dist paths (${dirty.join(", ")}). ` +
      `Restore them with: git checkout -- ${dirty.join(" ")}`,
  );
  process.exit(1);
}
