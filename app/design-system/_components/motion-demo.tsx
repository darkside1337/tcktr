"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import { BODY, CAP, FOCUS_RING, PANEL } from "./vocabulary";

const ROW = "flex flex-wrap items-center justify-between gap-2";

function Tile({
  title,
  spec,
  children,
}: {
  title: string;
  spec: string;
  children: ReactNode;
}) {
  return (
    <div className={cn(PANEL, "flex flex-col gap-4 p-4")}>
      <div className={ROW}>
        <p className="text-[13px] leading-5 font-medium text-foreground">
          {title}
        </p>
        <p className={cn(CAP, "font-mono")}>{spec}</p>
      </div>
      <div className="flex min-h-24 flex-1 flex-col justify-center">
        {children}
      </div>
    </div>
  );
}

export function MotionDemo() {
  const [reduced, setReduced] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);

    sync();
    query.addEventListener("change", sync);

    return () => query.removeEventListener("change", sync);
  }, []);

  const duration = (milliseconds: number) =>
    reduced ? "0.01ms" : `${milliseconds}ms`;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <input
            id="motion-reduced"
            type="checkbox"
            checked={reduced}
            onChange={(event) => setReduced(event.target.checked)}
            className={cn(
              "size-4 rounded border-input accent-primary",
              FOCUS_RING,
            )}
          />
          <label
            htmlFor="motion-reduced"
            className="text-[13px] leading-5 font-medium text-foreground"
          >
            Simulate reduced motion
          </label>
        </div>
        <p className={CAP}>
          This switch only simulates the setting. The demo also follows the
          reduced-motion preference of your operating system, read from the{" "}
          <code className="font-mono">prefers-reduced-motion</code> media query.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Tile title="Button" spec="150ms · ease-out">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit hover:border-primary"
            style={{
              transitionProperty: "color, background-color, border-color",
              transitionDuration: duration(150),
              transitionTimingFunction: "ease-out",
            }}
          >
            Hover or press
          </Button>
        </Tile>

        <Tile title="Expandable panel" spec="240ms · ease-out">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="motion-panel"
            onClick={() => setExpanded((open) => !open)}
            className={cn(
              "flex w-fit items-center gap-1.5 rounded-md text-[13px] leading-5 font-medium text-foreground",
              FOCUS_RING,
            )}
          >
            {expanded ? "Hide details" : "Show details"}
            <ChevronDown
              aria-hidden="true"
              className="size-3.5"
              style={{
                transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
                transitionProperty: "transform",
                transitionDuration: duration(240),
                transitionTimingFunction: "ease-out",
              }}
            />
          </button>
          <div
            className="grid ease-out"
            style={{
              gridTemplateRows: expanded ? "1fr" : "0fr",
              transitionProperty: "grid-template-rows",
              transitionDuration: duration(240),
              transitionTimingFunction: "ease-out",
            }}
          >
            <div className="overflow-hidden">
              <p
                id="motion-panel"
                className={cn(BODY, "pt-2 text-[13px] leading-5")}
                style={{
                  opacity: expanded ? 1 : 0,
                  transitionProperty: "opacity",
                  transitionDuration: duration(240),
                  transitionTimingFunction: "ease-out",
                }}
              >
                The panel opens on a grid row transition, so it animates to its
                natural height without a hard-coded max-height.
              </p>
            </div>
          </div>
        </Tile>

        <Tile title="Spinner" spec="1000ms · linear">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-5 animate-spin rounded-full border-2 border-border border-t-primary"
              style={{
                animationDuration: duration(1000),
                animationIterationCount: reduced ? 1 : "infinite",
                animationTimingFunction: "linear",
              }}
            />
            <span className={CAP}>Loading</span>
          </div>
        </Tile>
      </div>
    </div>
  );
}
