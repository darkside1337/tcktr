"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type CopyFieldProps = {
  label: string;
  value: string;
  id?: string;
  className?: string;
};

type CopyState = "idle" | "copied" | "manual";

// Long enough to read, short enough that a stale confirmation never lingers
// over the next link.
const STATUS_TIMEOUT_MS = 2500;

// The read-only one-time link. The copied confirmation is code-time: the frame
// draws no copied state, so the visible sentence and the polite announcement
// both live here rather than in the design tokens.
export function CopyField({ label, value, id, className }: CopyFieldProps) {
  const t = useTranslations("Common.copyField");
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<CopyState>("idle");
  // Each announcement gets a fresh sequence number: its timer restarts, and
  // the previous timer is cancelled instead of clearing the new confirmation.
  const [announced, setAnnounced] = useState(0);
  const [shownValue, setShownValue] = useState(value);

  const statusText: Record<CopyState, string> = {
    idle: "",
    copied: t("copied"),
    manual: t("manual"),
  };

  // A new link is a new value: the old confirmation must not describe it. This
  // is the render-phase adjustment React recommends over setState in an effect.
  if (shownValue !== value) {
    setShownValue(value);
    setState("idle");
    setAnnounced((count) => count + 1);
  }

  function announce(next: CopyState) {
    setState(next);
    setAnnounced((count) => count + 1);
  }

  useEffect(() => {
    if (announced === 0) return;
    const timer = setTimeout(() => setState("idle"), STATUS_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [announced]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      announce("copied");
      return;
    } catch {
      // A browser without the async clipboard still gets the select-and-copy
      // path; the input is selected so the link is never hidden from the user.
    }

    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
    try {
      announce(document.execCommand("copy") ? "copied" : "manual");
    } catch {
      announce("manual");
    }
  }

  return (
    <div className={cn("flex w-full flex-col gap-2", className)}>
      <Label htmlFor={fieldId}>{label}</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          ref={inputRef}
          id={fieldId}
          readOnly
          dir="ltr"
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          className="font-mono text-base [@media(pointer:coarse)]:h-11"
        />
        <Button
          type="button"
          variant="outline"
          onClick={copy}
          className="[@media(pointer:coarse)]:h-11"
        >
          {t("copy")}
        </Button>
      </div>
      <p
        role="status"
        aria-live="polite"
        className="min-h-5 text-[13px] leading-5 text-muted-foreground"
      >
        {statusText[state]}
      </p>
    </div>
  );
}
