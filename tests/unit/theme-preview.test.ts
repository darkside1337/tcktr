import { describe, expect, it } from "vitest";

import {
  applyPreviewMode,
  captureRoot,
  readRootMode,
  restoreRoot,
} from "../../app/design-system/_components/theme-preview";

function fakeRoot({
  light = false,
  colorScheme = "",
}: {
  light?: boolean;
  colorScheme?: string;
}) {
  const classes = new Set(light ? ["light"] : []);
  let scheme = colorScheme;

  return {
    classList: {
      contains: (token: string) => classes.has(token),
      toggle: (token: string, force?: boolean) => {
        const on = force ?? !classes.has(token);
        if (on) classes.add(token);
        else classes.delete(token);
        return on;
      },
    },
    style: {
      get colorScheme() {
        return scheme;
      },
      set colorScheme(value: string) {
        scheme = value;
      },
      removeProperty: (property: string) => {
        if (property === "color-scheme") scheme = "";
      },
    },
    hasClass: (token: string) => classes.has(token),
    get scheme() {
      return scheme;
    },
  };
}

describe("design-system theme preview", () => {
  it("starts from the stored reading instead of assuming dark", () => {
    expect(readRootMode(fakeRoot({ light: true }))).toBe("light");
    expect(readRootMode(fakeRoot({ light: false }))).toBe("dark");
  });

  it("moves the class and color-scheme together", () => {
    const root = fakeRoot({ light: false, colorScheme: "dark" });

    applyPreviewMode(root, "light");
    expect(root.hasClass("light")).toBe(true);
    expect(root.scheme).toBe("light");

    applyPreviewMode(root, "dark");
    expect(root.hasClass("light")).toBe(false);
    expect(root.scheme).toBe("dark");
  });

  it("restores a stored light preference and its color-scheme on unmount", () => {
    const root = fakeRoot({ light: true, colorScheme: "light" });
    const snapshot = captureRoot(root);

    applyPreviewMode(root, "dark");
    expect(root.hasClass("light")).toBe(false);
    expect(root.scheme).toBe("dark");

    restoreRoot(root, snapshot);
    expect(root.hasClass("light")).toBe(true);
    expect(root.scheme).toBe("light");
  });

  it("removes an inline color-scheme it did not originally have", () => {
    const root = fakeRoot({ light: false });
    const snapshot = captureRoot(root);

    applyPreviewMode(root, "light");
    restoreRoot(root, snapshot);

    expect(root.hasClass("light")).toBe(false);
    expect(root.scheme).toBe("");
  });
});
