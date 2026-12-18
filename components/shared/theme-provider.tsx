"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

export const THEME_PROVIDER_OPTIONS = {
  attribute: "class",
  defaultTheme: "dark",
  enableSystem: false,
} as const;

// The reading is a per-browser preference set on <html> before first paint by
// BootScript; system preference is deliberately off and P-19's ThemeToggle
// writes the choice through useTheme.
export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider {...THEME_PROVIDER_OPTIONS} {...props}>
      {children}
    </NextThemesProvider>
  );
}
