import { existsSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

// Selects only the web server(s) a Playwright invocation can use. Playwright
// starts top-level web servers regardless of test filters, so a production-only
// run (for example `playwright test tests/e2e/i18n-locale.spec.ts`) must not
// bind the forced-RTL dev server on 3101.
//
// Fail safe: only an explicit project selection or exact existing spec-file
// arguments can narrow a run to one server group. Any other filter (grep,
// last-failed, only-changed, shard, list, directories, regex paths, mixed
// files) starts both servers.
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

const UNCERTAIN_OPTIONS = new Set([
  "--grep",
  "-g",
  "--grep-invert",
  "-G",
  "--last-failed",
  "--only-changed",
  "--shard",
  "--list",
  "--test-list",
  "--test-list-invert",
  "--last-failed-file",
]);

const VALUE_OPTIONS = new Set([
  "--config",
  "-c",
  "--browser",
  "--global-timeout",
  "--max-failures",
  "--output",
  "--repeat-each",
  "--reporter",
  "--retries",
  "--run-agents",
  "--test-list",
  "--test-list-invert",
  "--timeout",
  "--trace",
  "--tsconfig",
  "--ui-host",
  "--ui-port",
  "--update-source-method",
  "--workers",
  "-j",
]);

function optionName(arg: string): string {
  const equals = arg.indexOf("=");
  return equals === -1 ? arg : arg.slice(0, equals);
}

function isUncertainOption(arg: string): boolean {
  if (!arg.startsWith("-")) return false;
  const name = optionName(arg);
  if (UNCERTAIN_OPTIONS.has(name)) return true;
  // Short grep options may be written attached (`-gfoo`, `-Gfoo`).
  return (
    !arg.startsWith("--") && (arg.startsWith("-g") || arg.startsWith("-G"))
  );
}

function testCommandArgs(argv: readonly string[]): readonly string[] {
  const commandIndex = argv.findIndex(
    (arg, index) => index > 0 && arg === "test",
  );
  return commandIndex === -1 ? argv : argv.slice(commandIndex + 1);
}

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
  let sawProjectOption = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith("--project=")) {
      sawProjectOption = true;
      const value = arg.slice("--project=".length);
      if (value) patterns.push(value);
      continue;
    }
    if (arg !== "--project") continue;
    sawProjectOption = true;
    let next = index + 1;
    while (next < args.length && !args[next].startsWith("-")) {
      patterns.push(args[next]);
      next += 1;
    }
    index = next - 1;
  }
  if (!sawProjectOption) return null;
  if (patterns.length === 0) return "both";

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

function positionalFilters(args: readonly string[]): string[] {
  const filters: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith("-")) {
      if (VALUE_OPTIONS.has(optionName(arg)) && !arg.includes("=")) {
        index += 1;
      }
      continue;
    }
    filters.push(arg);
  }
  return filters;
}

function classifyExactSpecPath(
  arg: string,
  root: string,
): "production" | "rtl" | null {
  // Anything with regex/glob metacharacters is a Playwright file filter, not
  // a provably single file.
  if (/[*?()[\]{}|^$\\]/.test(arg)) return null;
  const absolute = isAbsolute(arg) ? resolve(arg) : resolve(root, arg);
  if (!existsSync(absolute)) return null;
  let isFile = false;
  try {
    isFile = statSync(absolute).isFile();
  } catch {
    return null;
  }
  if (!isFile) return null;
  const normalized = relative(root, absolute).split(sep).join("/");
  if (
    !normalized.startsWith("tests/e2e/") ||
    !normalized.endsWith(".spec.ts")
  ) {
    return null;
  }
  const relativeSpec = normalized.slice("tests/e2e/".length);
  if ((FORCED_RTL_SPEC_NAMES as readonly string[]).includes(relativeSpec)) {
    return "rtl";
  }
  return "production";
}

function selectionFromSpecs(
  argv: readonly string[],
  root: string,
): WebServerSelection {
  const args = testCommandArgs(argv);
  if (args.some(isUncertainOption)) return "both";
  const filters = positionalFilters(args);
  if (filters.length === 0) return "both";

  let hasProduction = false;
  let hasRtl = false;
  for (const filter of filters) {
    const group = classifyExactSpecPath(filter, root);
    if (!group) return "both";
    if (group === "rtl") hasRtl = true;
    else hasProduction = true;
  }
  if (hasProduction && hasRtl) return "both";
  return hasRtl ? "rtl" : "production";
}

export function selectedWebServers(
  argv: readonly string[],
  root = process.cwd(),
): WebServerSelection {
  const projectSelection = selectionFromProjects(testCommandArgs(argv));
  if (projectSelection) return projectSelection;
  return selectionFromSpecs(argv, root);
}
