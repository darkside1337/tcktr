"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { ThemeToggleControl, type ThemeChoice } from "./theme-toggle";

const subscribe = () => () => undefined;

// next-themes reads browser storage after the server render; the mounted
// snapshot keeps the first client render matching the server markup, while
// the html class itself is set before paint by the provider's script.
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  const value: ThemeChoice | null = mounted
    ? theme === "light"
      ? "light"
      : "dark"
    : null;

  return (
    <ThemeToggleControl value={value} onChange={(next) => setTheme(next)} />
  );
}
