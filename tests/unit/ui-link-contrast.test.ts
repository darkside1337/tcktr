import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { badgeVariants } from "../../components/ui/badge";
import { buttonVariants } from "../../components/ui/button";

const CSS = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");

function declarations(block: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(match[1]!, match[2]!.trim());
  }
  return tokens;
}

function block(selector: string): string {
  const match = CSS.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`Missing ${selector} block in app/globals.css`);
  return match[1]!;
}

// `:root` holds Slate (the default reading) and `.light` overrides it, exactly
// as the browser resolves the tokens: merge the blocks, then follow var().
const SLATE = declarations(block(":root"));
const SLATE_LIGHT = new Map([...SLATE, ...declarations(block("\\.light"))]);

const SURFACES = ["--background", "--card", "--muted"] as const;

function resolve(tokens: Map<string, string>, name: string): string {
  const value = tokens.get(name);
  if (!value) throw new Error(`Missing token ${name}`);
  const reference = value.match(/^var\((--[\w-]+)\)$/);
  return reference ? resolve(tokens, reference[1]!) : value;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );
  return (lighter! + 0.05) / (darker! + 0.05);
}

describe("link variant contrast", () => {
  it("uses the checked reading-aware token in Button and Badge", () => {
    for (const classes of [
      buttonVariants({ variant: "link" }),
      badgeVariants({ variant: "link" }),
    ]) {
      expect(classes).toContain("text-focus");
      expect(classes).not.toContain("text-primary");
    }
  });

  it.each([
    ["Slate", SLATE],
    ["Slate Light", SLATE_LIGHT],
  ])("clears 4.5:1 on every %s surface", (reading, tokens) => {
    const ink = resolve(tokens, "--focus");

    for (const surface of SURFACES) {
      expect(
        contrast(ink, resolve(tokens, surface)),
        `${reading} ${ink} on ${surface}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("shows why the old primary ink was wrong on Slate", () => {
    const primary = resolve(SLATE, "--primary");

    // Primary is a fill token: as text on the dark canvas it is far below AA,
    // while on Slate Light the same value passes. The failure is the reading.
    expect(contrast(primary, resolve(SLATE, "--background"))).toBeLessThan(4.5);
    expect(contrast(primary, resolve(SLATE, "--card"))).toBeLessThan(4.5);
    expect(
      contrast(
        resolve(SLATE_LIGHT, "--primary"),
        resolve(SLATE_LIGHT, "--background"),
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
