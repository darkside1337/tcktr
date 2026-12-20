// Selects only the web server(s) a Playwright invocation can use. Playwright
// starts top-level web servers regardless of test filters, so a production-only
// run (for example `playwright test tests/e2e/i18n-locale.spec.ts`) must not
// bind the forced-RTL dev server on 3101.
//
// Keep this independent of Playwright so unit tests can prove the selection
// without starting a browser or a server.

export const PRODUCTION_PROJECT_NAMES = [
  "setup",
  "auth",
  "chromium",
  "mobile-smoke",
] as const;
export const RTL_PROJECT_NAMES = ["chromium-rtl", "mobile-rtl"] as const;
export const FORCED_RTL_SPEC_NAMES = [
  "i18n-rtl.spec.ts",
  "mobile-i18n-rtl.spec.ts",
] as const;

export type WebServerSelection = "production" | "rtl" | "both";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function projectMatchesPattern(pattern: string, project: string): boolean {
  if (!pattern.includes("*")) return pattern === project;
  const regex = new RegExp(
    `^${pattern.split("*").map(escapeRegExp).join(".*")}$`,
  );
  return regex.test(project);
}

function selectionFromProjects(
  args: readonly string[],
): WebServerSelection | null {
  const patterns: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith("--project=")) {
      const value = arg.slice("--project=".length);
      if (value) patterns.push(value);
      continue;
    }
    if (arg !== "--project") continue;
    let next = index + 1;
    while (next < args.length && !args[next].startsWith("-")) {
      patterns.push(args[next]);
      next += 1;
    }
    index = next - 1;
  }
  if (patterns.length === 0) return null;

  let hasProduction = false;
  let hasRtl = false;
  let hasUnknown = false;
  const allProjects = [...PRODUCTION_PROJECT_NAMES, ...RTL_PROJECT_NAMES];
  for (const pattern of patterns) {
    const matches = allProjects.filter((project) =>
      projectMatchesPattern(pattern, project),
    );
    if (matches.length === 0) {
      hasUnknown = true;
      continue;
    }
    for (const project of matches) {
      if ((RTL_PROJECT_NAMES as readonly string[]).includes(project)) {
        hasRtl = true;
      } else {
        hasProduction = true;
      }
    }
  }
  if (hasUnknown || (hasProduction && hasRtl)) return "both";
  return hasRtl ? "rtl" : "production";
}

const SPEC_ARGUMENT = /(?:^|\/)([A-Za-z0-9._-]+\.spec\.ts)(?:[:#].*)?$/;

function selectionFromSpecs(
  args: readonly string[],
): WebServerSelection | null {
  let hasProduction = false;
  let hasRtl = false;
  for (const arg of args) {
    if (arg.startsWith("-")) continue;
    const match = SPEC_ARGUMENT.exec(arg);
    if (!match) continue;
    if ((FORCED_RTL_SPEC_NAMES as readonly string[]).includes(match[1])) {
      hasRtl = true;
    } else {
      hasProduction = true;
    }
  }
  if (!hasProduction && !hasRtl) return null;
  if (hasProduction && hasRtl) return "both";
  return hasRtl ? "rtl" : "production";
}

export function selectedWebServers(
  argv: readonly string[],
): WebServerSelection {
  return selectionFromProjects(argv) ?? selectionFromSpecs(argv) ?? "both";
}
