"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

import { FOCUS_RING } from "./vocabulary";

type Mode = "dark" | "light";

/**
 * Live polarity preview for the design-system page.
 *
 * Not persisted: `light` lives on the global <html> element, so a stored
 * preference would leak into every other route. The class is applied only
 * while this toggle is mounted and removed on unmount.
 */
export function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("dark");

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("light", mode === "light");

    return () => root.classList.remove("light");
  }, [mode]);

  const next: Mode = mode === "dark" ? "light" : "dark";
  const Icon = mode === "dark" ? Moon : Sun;

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-pressed={mode === "light"}
      title={next === "light" ? "Switch to Slate Light" : "Switch to Slate"}
      onClick={() => setMode(next)}
      className={FOCUS_RING}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} />
      <span>{mode === "light" ? "Slate Light" : "Slate"}</span>
    </Button>
  );
}
