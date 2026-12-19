export type ThemeMode = "dark" | "light";

/** The bits of <html> the preview reads and writes. */
export type RootLike = {
  classList: {
    contains(token: string): boolean;
    toggle(token: string, force?: boolean): boolean;
  };
  style: {
    colorScheme: string;
    removeProperty(property: string): void;
  };
};

export type RootSnapshot = {
  mode: ThemeMode;
  colorScheme: string;
};

export function readRootMode(root: Pick<RootLike, "classList">): ThemeMode {
  return root.classList.contains("light") ? "light" : "dark";
}

// The preview owns the root only while mounted: both the class and the inline
// color-scheme move together, so native controls never keep the old polarity.
export function applyPreviewMode(root: RootLike, mode: ThemeMode): void {
  root.classList.toggle("light", mode === "light");
  root.style.colorScheme = mode;
}

export function captureRoot(root: RootLike): RootSnapshot {
  return { mode: readRootMode(root), colorScheme: root.style.colorScheme };
}

export function restoreRoot(root: RootLike, snapshot: RootSnapshot): void {
  root.classList.toggle("light", snapshot.mode === "light");
  if (snapshot.colorScheme) {
    root.style.colorScheme = snapshot.colorScheme;
  } else {
    root.style.removeProperty("color-scheme");
  }
}
