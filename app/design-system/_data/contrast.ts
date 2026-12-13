/**
 * Pure contrast maths shared by server and client code. Nothing here touches
 * the filesystem, so a Client Component can import it without pulling in the
 * token parse from ./tokens.
 */
export type TokenMap = Record<string, string>;

export type TokenMode = "dark" | "light";

/**
 * The tokens whose values are concrete colours and take part in contrast
 * maths. Keeping the list typed keeps a mistyped pair a compile error even
 * though the parsed map itself is open-ended.
 */
export const TOKEN_KEYS = [
  "background",
  "card",
  "muted",
  "border",
  "input",
  "foreground",
  "muted-foreground",
  "primary",
  "primary-foreground",
  "ring",
  "destructive",
  "success",
  "status-open",
  "status-in-progress",
  "status-waiting-for-customer",
  "status-resolved",
  "status-closed",
  "priority-low",
  "priority-normal",
  "priority-high",
  "priority-urgent",
] as const;

export type TokenKey = (typeof TOKEN_KEYS)[number];

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((index) =>
    channel(Number.parseInt(clean.slice(index, index + 2), 16)),
  );

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (foreground: string, background: string) => {
  const [high, low] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );

  return (high + 0.05) / (low + 0.05);
};

export const formatRatio = (value: number) => `${value.toFixed(2)}:1`;
