import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { generateInvitationToken, hashInvitationToken } from "../domain/token";

describe("invitation tokens", () => {
  it("generates a 43-character base64url token and a stable sha256 hex hash", () => {
    const token = generateInvitationToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashInvitationToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashInvitationToken(token)).toBe(hashInvitationToken(token));
    expect(generateInvitationToken()).not.toBe(token);
  });
});

const repositoryRoot = resolve(
  fileURLToPath(new URL("../../..", import.meta.url)),
);
const scannedRoots = ["app", "components", "features"];
const sourcePattern = /\.(?:ts|tsx)$/;

function sourceFiles(directory: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return [];
  }

  return entries.flatMap((entry) => {
    const path = join(directory, entry);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      return entry === "tests" || entry === "node_modules"
        ? []
        : sourceFiles(path);
    }
    return sourcePattern.test(entry) ? [path] : [];
  });
}

function isClientComponent(source: string): boolean {
  const firstStatement = source
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "" && !line.startsWith("//"));

  return (
    firstStatement === '"use client";' ||
    firstStatement === "'use client';" ||
    firstStatement === '"use client"' ||
    firstStatement === "'use client'"
  );
}

function importsTokenModule(source: string): boolean {
  const specifiers = [
    ...source.matchAll(
      /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g,
    ),
  ].map((match) => match[1]);

  return specifiers.some((specifier) =>
    /(?:^|\/)domain\/token(?:\.ts)?$/.test(specifier),
  );
}

describe("token module boundary", () => {
  it("keeps node:crypto out of every Client Component", () => {
    const files = scannedRoots.flatMap((root) =>
      sourceFiles(join(repositoryRoot, root)),
    );
    const clientComponents = files.filter((path) =>
      isClientComponent(readFileSync(path, "utf8")),
    );

    // A vacuous scan would pass after a refactor moved every client file.
    expect(clientComponents.length).toBeGreaterThan(0);

    const offenders = clientComponents.filter((path) =>
      importsTokenModule(readFileSync(path, "utf8")),
    );

    expect(offenders).toEqual([]);
  });
});
