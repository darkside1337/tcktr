"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

export const THEME_PROVIDER_OPTIONS = {
  attribute: "class",
  defaultTheme: "dark",
  enableSystem: false,
} as const;

// The reading is a per-browser preference set on <html> before first paint.
// System preference is deliberately off; P-19's ThemeToggle writes the choice.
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
