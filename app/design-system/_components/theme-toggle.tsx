"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

import {
  applyPreviewMode,
  captureRoot,
  readRootMode,
  restoreRoot,
  type RootSnapshot,
  type ThemeMode,
} from "./theme-preview";
import { FOCUS_RING } from "./vocabulary";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  for (const listener of listeners) listener();
}

function getSnapshot(): ThemeMode {
  return readRootMode(document.documentElement);
}

function getServerSnapshot(): ThemeMode {
  return "dark";
}

/**
 * Live polarity preview for the design-system page.
 *
 * Not persisted: it reads the root's current reading instead of assuming dark,
 * so a stored light preference is shown, not reset. The class and inline
 * color-scheme are applied only while mounted and both are restored on unmount.
 */
export function ThemeToggle() {
  const mode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const original = useRef<RootSnapshot | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    original.current = captureRoot(root);

    return () => {
      if (original.current) restoreRoot(root, original.current);
    };
  }, []);

  const next: ThemeMode = mode === "dark" ? "light" : "dark";
  const Icon = mode === "dark" ? Moon : Sun;

  function toggle() {
    applyPreviewMode(document.documentElement, next);
    notify();
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-pressed={mode === "light"}
      title={next === "light" ? "Switch to Slate Light" : "Switch to Slate"}
      onClick={toggle}
      className={FOCUS_RING}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} />
      <span>{mode === "light" ? "Slate Light" : "Slate"}</span>
    </Button>
  );
}
