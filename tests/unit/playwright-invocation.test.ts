import { describe, expect, it } from "vitest";

import {
  selectedWebServers,
  type WebServerSelection,
} from "@/tests/support/playwright-invocation";

const BASE = ["node", "playwright", "test"] as const;

const CASES: ReadonlyArray<{
  name: string;
  args: readonly string[];
  expected: WebServerSelection;
}> = [
  {
    name: "unfiltered",
    args: [],
    expected: "both",
  },
  {
    name: "one production spec",
    args: ["tests/e2e/i18n-locale.spec.ts"],
    expected: "production",
  },
  {
    name: "one RTL spec",
    args: ["tests/e2e/i18n-rtl.spec.ts"],
    expected: "rtl",
  },
  {
    name: "one production spec and one RTL spec",
    args: ["tests/e2e/i18n-locale.spec.ts", "tests/e2e/i18n-rtl.spec.ts"],
    expected: "both",
  },
  {
    name: "--project=chromium",
    args: ["--project=chromium"],
    expected: "production",
  },
  {
    name: "--project=chromium-rtl",
    args: ["--project=chromium-rtl"],
    expected: "rtl",
  },
  {
    name: "--project mixed",
    args: ["--project=chromium", "--project=chromium-rtl"],
    expected: "both",
  },
  {
    name: "-g with no file filter",
    args: ["-g", "some test name"],
    expected: "both",
  },
  {
    name: "--grep with no file filter",
    args: ["--grep=some test name"],
    expected: "both",
  },
  {
    name: "--grep-invert",
    args: ["--grep-invert", "some test name"],
    expected: "both",
  },
  {
    name: "--last-failed",
    args: ["--last-failed"],
    expected: "both",
  },
  {
    name: "--only-changed",
    args: ["--only-changed"],
    expected: "both",
  },
  {
    name: "--shard=1/2",
    args: ["--shard=1/2"],
    expected: "both",
  },
  {
    name: "--list",
    args: ["--list"],
    expected: "both",
  },
  {
    name: "a directory path",
    args: ["tests/e2e"],
    expected: "both",
  },
  {
    name: "a file path given as a regex",
    args: ["tests/e2e/i18n-(locale|rtl)"],
    expected: "both",
  },
  {
    name: "--project=chromium with --grep",
    args: ["--project=chromium", "--grep=some test name"],
    expected: "production",
  },
  {
    name: "--project=chromium-rtl with --grep",
    args: ["--project=chromium-rtl", "-g", "some test name"],
    expected: "rtl",
  },
];

describe("Playwright server selection fail-safe", () => {
  it.each(CASES)("$name starts $expected server(s)", ({ args, expected }) => {
    expect(selectedWebServers([...BASE, ...args])).toBe(expected);
  });
});
