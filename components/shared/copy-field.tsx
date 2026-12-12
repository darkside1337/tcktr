"use client";

import { useId, useRef, useState } from "react";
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

// The read-only one-time link. The copied confirmation is code-time: the frame
// draws no copied state, so the visible sentence and the polite announcement
// both live here rather than in the design tokens.
export function CopyField({ label, value, id, className }: CopyFieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      return;
    } catch {
      // A browser without the async clipboard still gets the select-and-copy
      // path; the input is selected so the link is never hidden from the user.
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.select();
      setCopied(document.execCommand("copy"));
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
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          className="font-mono text-[13px] [@media(pointer:coarse)]:h-11"
        />
        <Button
          type="button"
          variant="outline"
          onClick={copy}
          className="[@media(pointer:coarse)]:h-11"
        >
          Copy link
        </Button>
      </div>
      <p
        role="status"
        aria-live="polite"
        className="min-h-5 text-[13px] leading-5 text-muted-foreground"
      >
        {copied ? "Link copied." : ""}
      </p>
    </div>
  );
}
