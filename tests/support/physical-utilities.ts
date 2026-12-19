import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

export type PhysicalUtility = {
  file: string;
  line: number;
  column: number;
  token: string;
};

// Findings §4 scans exactly the product source, never tests and never the
// English/LTR design-system island.
const SOURCE_ROOTS = ["app", "components", "features", "lib"] as const;
const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".js",
  ".jsx",
  ".css",
]);
const EXCLUDED_DIRECTORIES = new Set(["tests", "node_modules"]);
const EXCLUDED_PATHS = ["app/design-system"];
const TEST_FILE = /\.(?:test|spec|integration\.test)\.[cm]?[jt]sx?$/;

// The one documented centering exception (Findings §4): the symmetric pair
// "left-1/2 -translate-x-1/2" centres an element and has no direction-bearing
// meaning. Logical properties cannot express "half the container from either
// edge", so the pair is allowed only together and only for this reason.
const CENTERING_PAIR = ["left-1/2", "-translate-x-1/2"] as const;

// Tailwind utilities that encode a physical side. Logical counterparts
// (ms/me, ps/pe, start/end, text-start/end, border-s/e, rounded-s/e) are not
// matched. The trailing boundary keeps border-r from matching border-red-500.
const PHYSICAL_UTILITY = new RegExp(
  [
    "(?<![\\w-])",
    "(?:[^\\s:\"'`]+:)*",
    "(?:",
    "-?(?:ml|mr|pl|pr|space-x|translate-x)-[^\\s\"'`]+",
    "|-?(?:left|right)-[^\\s\"'`]+",
    "|text-(?:left|right)",
    "|border-[lr](?:-\\d+(?:\\.\\d+)?)?",
    "|rounded-(?:[lr]|t[lr]|b[lr])(?:-[^\\s\"'`]+)?",
    "|float-(?:left|right)",
    "|clear-(?:left|right)",
    "|object-(?:left|right)",
    ")",
    "(?![\\w-])",
  ].join(""),
  "g",
);

function isCommentLine(line: string): boolean {
  const trimmed = line.trimStart();
  return (
    trimmed.startsWith("//") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*")
  );
}

function isCenteringException(line: string, token: string): boolean {
  const utility = token.slice(token.lastIndexOf(":") + 1);
  return (
    (utility === CENTERING_PAIR[0] && line.includes(CENTERING_PAIR[1])) ||
    (utility === CENTERING_PAIR[1] && line.includes(CENTERING_PAIR[0]))
  );
}

export function findPhysicalUtilities(
  source: string,
  file = "<source>",
): PhysicalUtility[] {
  const found: PhysicalUtility[] = [];
  const lines = source.split(/\r?\n/);

  lines.forEach((line, index) => {
    if (isCommentLine(line)) return;
    for (const match of line.matchAll(PHYSICAL_UTILITY)) {
      const token = match[0];
      if (isCenteringException(line, token)) continue;
      found.push({
        file,
        line: index + 1,
        column: (match.index ?? 0) + 1,
        token,
      });
    }
  });

  return found;
}

function collectFiles(root: string, directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(join(root, directory), {
    withFileTypes: true,
  })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRECTORIES.has(entry.name)) continue;
      files.push(...collectFiles(root, path));
      continue;
    }
    const normalized = path.split(sep).join("/");
    if (EXCLUDED_PATHS.some((excluded) => normalized.startsWith(excluded))) {
      continue;
    }
    if (TEST_FILE.test(entry.name)) continue;
    const extension = entry.name.slice(entry.name.lastIndexOf("."));
    if (!SOURCE_EXTENSIONS.has(extension)) continue;
    files.push(normalized);
  }
  return files;
}

export function sourceFiles(root = process.cwd()): string[] {
  return SOURCE_ROOTS.flatMap((directory) => collectFiles(root, directory))
    .filter(
      (file) =>
        !EXCLUDED_PATHS.some((excluded) => file.startsWith(`${excluded}/`)),
    )
    .sort();
}

export function scanRepository(root = process.cwd()): {
  files: string[];
  violations: PhysicalUtility[];
} {
  const files = sourceFiles(root);
  const violations = files.flatMap((file) =>
    findPhysicalUtilities(readFileSync(join(root, file), "utf8"), file),
  );
  return { files, violations };
}

export function formatViolation(violation: PhysicalUtility): string {
  // Paths from scanRepository are already relative to the scanned root; do not
  // relativize them again against process.cwd().
  return `${violation.file}:${violation.line}:${violation.column} ${violation.token}`;
}
