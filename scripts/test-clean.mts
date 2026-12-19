import { teardownRunIds } from "../tests/global-teardown.ts";
import { cleanStaleRunDirs } from "../tests/support/clean-run-dirs.ts";

// A crashed Playwright run leaves its marker directory, auth users and rows
// behind, and no later invocation's global teardown visits that directory.
// Sweep directories older than a day through the same teardown so the
// fixtures go with the markers.
const { cleaned, failed } = await cleanStaleRunDirs({
  teardown: teardownRunIds,
});

for (const dir of cleaned) {
  console.log(`Cleaned stale run directory ${dir}`);
}

if (failed.length > 0) {
  for (const failure of failed) {
    console.error(`Could not clean ${failure.dir}: ${failure.message}`);
  }
  process.exitCode = 1;
}
