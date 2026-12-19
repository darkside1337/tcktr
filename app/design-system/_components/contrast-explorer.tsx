"use client";

import { useState } from "react";
import { cn } from "cn";
import { CircleCheck, CircleX } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";

import {
  contrast,
  formatRatio,
  TOKEN_KEYS,
  type TokenKey,
  type TokenMap,
  type TokenMode,
} from "@/app/design-system/_data/contrast";
import { CAP, FOCUS_RING, PANEL } from "./vocabulary";

const MODES: { value: TokenMode; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

function Criterion({
  label,
  threshold,
  value,
}: {
  label: string;
  threshold: number;
  value: number;
}) {
  const passes = value >= threshold;

  return (
    <Badge
      variant="outline"
      className={cn("gap-1.5", passes ? "text-success" : "text-destructive")}
    >
      {passes ? (
        <CircleCheck aria-hidden="true" className="size-3.5" />
      ) : (
        <CircleX aria-hidden="true" className="size-3.5" />
      )}
      {label}
      <span className="text-muted-foreground">≥ {threshold}</span>
      <span className="sr-only">{passes ? "passes" : "fails"}</span>
    </Badge>
  );
}

function TokenSelect({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: TokenKey;
  onChange: (value: TokenKey) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as TokenKey)}
        className={cn(
          "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm text-foreground outline-none",
          FOCUS_RING,
        )}
      >
        {TOKEN_KEYS.map((key) => (
          <option key={key} value={key} className="bg-card text-foreground">
            {key}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ContrastExplorer({
  tokenBlocks,
}: {
  tokenBlocks: Record<TokenMode, TokenMap>;
}) {
  const [mode, setMode] = useState<TokenMode>("dark");
  const [foreground, setForeground] = useState<TokenKey>("foreground");
  const [background, setBackground] = useState<TokenKey>("card");

  const foregroundValue = tokenBlocks[mode][foreground];
  const backgroundValue = tokenBlocks[mode][background];
  const value = contrast(foregroundValue, backgroundValue);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TokenSelect
          id="contrast-foreground"
          label="Foreground"
          value={foreground}
          onChange={setForeground}
        />
        <TokenSelect
          id="contrast-background"
          label="Background"
          value={background}
          onChange={setBackground}
        />
      </div>

      <div
        role="group"
        aria-label="Colour mode"
        className="inline-flex rounded-full border border-border bg-muted p-0.5"
      >
        {MODES.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={mode === option.value}
            onClick={() => setMode(option.value)}
            className={cn(
              "rounded-full px-3 py-1 text-[13px] leading-5 font-medium transition-colors",
              mode === option.value
                ? "bg-card text-foreground"
                : "text-muted-foreground hover:text-foreground",
              FOCUS_RING,
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className={cn(PANEL, "flex flex-col gap-3 p-4")}>
          <div>
            <p className={CAP}>Contrast ratio</p>
            <p className="text-3xl font-semibold tabular-nums text-foreground">
              {formatRatio(value)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Criterion label="AA text" threshold={4.5} value={value} />
            <Criterion label="AAA text" threshold={7} value={value} />
            <Criterion label="Non-text" threshold={3} value={value} />
          </div>
          {foreground === background ? (
            <p className={CAP}>
              Same token on both sides, so the ratio is 1:1.
            </p>
          ) : null}
        </div>

        <div
          className="rounded-xl border border-border p-5"
          style={{
            color: foregroundValue,
            backgroundColor: backgroundValue,
          }}
        >
          <p className="text-2xl font-semibold">Aa</p>
          <p className="mt-2 text-sm leading-[1.65]">
            Sample copy rendered with{" "}
            <span className="font-mono">{foreground}</span> on{" "}
            <span className="font-mono">{background}</span>.
          </p>
          <p className="mt-4 font-mono text-[13px] leading-5 opacity-80">
            {foregroundValue} · {backgroundValue}
          </p>
        </div>
      </div>
    </div>
  );
}
