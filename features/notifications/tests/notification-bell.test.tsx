import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { createTestTranslator } from "@/tests/support/i18n";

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

const SLATE = declarations(block(":root"));
const SLATE_LIGHT = new Map([...SLATE, ...declarations(block("\\.light"))]);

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

function renderBell(
  props: Partial<Parameters<typeof NotificationBell>[0]> = {},
): string {
  return renderToStaticMarkup(
    createElement(NotificationBell, {
      userId: "11111111-1111-4111-8111-111111111111",
      initialUnreadCount: 3,
      ...props,
    }),
  );
}

function badgeClass(html: string, count = 3): string {
  const match = new RegExp(
    `<span aria-hidden="true" class="([^"]*)">${count}</span>`,
  ).exec(html);
  return match?.[1] ?? "";
}

describe("NotificationBell unread chip", () => {
  it("keeps the default primary focus chip exactly as before", () => {
    const html = renderBell();

    expect(html).toContain('aria-label="Notifications, 3 unread"');
    expect(badgeClass(html)).toBe(
      "absolute -top-0.5 -end-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-focus px-1 text-[11px] leading-4 font-semibold text-background",
    );
  });

  it("treats the omitted and explicit default tones the same", () => {
    expect(renderBell({ countTone: "default" })).toBe(renderBell());
  });

  it("renders the neutral tone with a surface fill, on-surface ink and hairline border", () => {
    const html = renderBell({ countTone: "neutral" });

    expect(html).toContain('aria-label="Notifications, 3 unread"');
    const badge = badgeClass(html);
    expect(badge).toContain("bg-surface-container");
    expect(badge).toContain("text-on-surface");
    expect(badge).toContain("border border-border");
    expect(badge).not.toContain("bg-focus");
    expect(badge).not.toContain("text-background");
  });

  it("omits the chip at zero unread in both tones", () => {
    for (const countTone of ["default", "neutral"] as const) {
      const html = renderBell({ initialUnreadCount: 0, countTone });
      expect(html).toContain('aria-label="Notifications, no unread alerts"');
      expect(html).not.toContain("min-w-4");
    }
  });

  it("keeps the Arabic unread label containing the visible badge digit", () => {
    const ar = createTestTranslator("ar-u-ca-gregory-nu-latn");

    for (const count of [1, 2, 3, 11, 100]) {
      expect(
        ar("Notifications.bell.unread", { count }),
        `count ${count}`,
      ).toContain(String(count));
    }
    expect(ar("Notifications.bell.unread", { count: 0 })).toContain(
      "لا إشعارات غير مقروءة",
    );
  });

  it.each([
    ["Slate", SLATE],
    ["Slate Light", SLATE_LIGHT],
  ])("clears 4.5:1 for the neutral chip on %s", (_reading, tokens) => {
    const ink = resolve(tokens, "--on-surface");
    const surface = resolve(tokens, "--surface-container");

    expect(contrast(ink, surface)).toBeGreaterThanOrEqual(4.5);
  });
});
