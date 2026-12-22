import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PARITY_EXEMPT } from "../../lib/i18n/parity-config.ts";
import { collectReleaseViolations } from "../../lib/i18n/release-check.ts";

// Resolve from this file, not the caller's cwd, so the gate works from any
// directory and needs no environment or database.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function readCatalog(locale: "en" | "ar"): unknown {
  return JSON.parse(
    readFileSync(resolve(repoRoot, `messages/${locale}.json`), "utf8"),
  );
}

const violations = collectReleaseViolations(
  readCatalog("en"),
  readCatalog("ar"),
  PARITY_EXEMPT,
);

if (violations.length > 0) {
  for (const violation of violations) console.error(violation);
  process.exit(1);
}

console.log(
  "i18n release check passed: no equal Arabic values outside the allowlist and no parity exemptions.",
);
