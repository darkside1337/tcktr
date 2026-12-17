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
  // React 19 warns when next-themes recreates its inline script during a
  // client render (for example the root not-found surface). The server copy
  // stays executable for the pre-paint class; the client copy is inert.
  const scriptType =
    typeof window === "undefined" ? "text/javascript" : "application/json";

  return (
    <NextThemesProvider
      {...THEME_PROVIDER_OPTIONS}
      scriptProps={{ type: scriptType }}
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}
