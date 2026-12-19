import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const SOURCE_ROOTS = ["app", "features", "lib", "components", "i18n", "tests"];
const EXTENSIONS = new Set([".ts", ".tsx", ".mts"]);

// Plain `node` entrypoints under scripts/ load these files without tsconfig
// path-alias support, so they must stay on relative imports.
const SKIP_FILES = new Set([
  "tests/global-teardown.ts",
  "tests/support/clean-run-dirs.ts",
  "tests/support/run-dir.ts",
  "lib/db/local-url.ts",
]);

const VI_MODULE_METHODS = new Set([
  "mock",
  "doMock",
  "unmock",
  "doUnmock",
  "importActual",
  "importMock",
]);

const WRITE = process.argv.includes("--write");

type Edit = { start: number; end: number; from: string; to: string };

function collectFiles(root: string, out: string[]): void {
  const absolute = path.join(REPO_ROOT, root);
  if (!fs.existsSync(absolute)) return;

  const entries = fs.readdirSync(absolute, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(absolute, entry.name);
    if (entry.isDirectory()) {
      collectFiles(path.relative(REPO_ROOT, fullPath), out);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!EXTENSIONS.has(path.extname(entry.name))) continue;
    if (SKIP_FILES.has(toPosix(path.relative(REPO_ROOT, fullPath)))) continue;
    out.push(fullPath);
  }
}

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join("/");
}

function isParentRelative(specifier: string): boolean {
  return specifier === ".." || specifier.startsWith("../");
}

function rewriteSpecifier(
  specifier: string,
  filePath: string,
  warnings: string[],
): string | null {
  if (!isParentRelative(specifier)) return null;

  const resolved = path.resolve(path.dirname(filePath), specifier);
  const relative = path.relative(REPO_ROOT, resolved);
  if (
    relative === "" ||
    relative.startsWith("..") ||
    path.isAbsolute(relative)
  ) {
    warnings.push(
      `${toPosix(path.relative(REPO_ROOT, filePath))}: skipped ${specifier} (escapes repo root)`,
    );
    return null;
  }

  return `@/${toPosix(relative)}`;
}

function collectSpecifierNodes(sourceFile: ts.SourceFile): ts.StringLiteral[] {
  const nodes: ts.StringLiteral[] = [];
  const seen = new Set<string>();

  const add = (node: ts.Node | undefined): void => {
    if (!node || !ts.isStringLiteral(node)) return;
    const key = `${node.pos}:${node.end}`;
    if (seen.has(key)) return;
    seen.add(key);
    nodes.push(node);
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      add(node.moduleReference.expression);
    } else if (ts.isImportTypeNode(node)) {
      if (ts.isLiteralTypeNode(node.argument)) add(node.argument.literal);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        add(node.arguments[0]);
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === "require"
      ) {
        add(node.arguments[0]);
      } else if (
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        (node.expression.expression.text === "vi" ||
          node.expression.expression.text === "jest") &&
        VI_MODULE_METHODS.has(node.expression.name.text)
      ) {
        add(node.arguments[0]);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return nodes;
}

function scriptKind(filePath: string): ts.ScriptKind {
  return filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

function processFile(filePath: string, warnings: string[]): { edits: Edit[] } {
  const text = fs.readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(filePath),
  );

  const edits: Edit[] = [];
  for (const node of collectSpecifierNodes(sourceFile)) {
    const from = node.text;
    const to = rewriteSpecifier(from, filePath, warnings);
    if (!to || from === to) continue;

    const start = node.getStart(sourceFile);
    const end = node.getEnd();
    edits.push({ start: start + 1, end: end - 1, from, to });
  }

  if (WRITE && edits.length > 0) {
    let updated = text;
    for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
      updated =
        updated.slice(0, edit.start) + edit.to + updated.slice(edit.end);
    }
    fs.writeFileSync(filePath, updated, "utf8");
  }

  return { edits };
}

function main(): void {
  const files: string[] = [];
  for (const root of SOURCE_ROOTS) collectFiles(root, files);
  files.sort();

  const warnings: string[] = [];
  let changedFiles = 0;
  let changedSpecifiers = 0;

  for (const filePath of files) {
    const relativePath = toPosix(path.relative(REPO_ROOT, filePath));
    const { edits } = processFile(filePath, warnings);
    if (edits.length === 0) continue;

    changedFiles += 1;
    changedSpecifiers += edits.length;

    if (WRITE) {
      console.log(`${relativePath} (${edits.length} rewritten)`);
    } else {
      console.log(relativePath);
      for (const edit of edits) {
        console.log(`  ${edit.from} -> ${edit.to}`);
      }
    }
  }

  for (const warning of warnings) console.warn(`warning: ${warning}`);

  const verb = WRITE ? "Rewrote" : "Would rewrite";
  console.log(
    `\n${verb} ${changedSpecifiers} specifier(s) in ${changedFiles} file(s).`,
  );
  if (!WRITE && changedSpecifiers > 0) {
    console.log("Dry run only. Re-run with --write to apply.");
  }
}

main();
