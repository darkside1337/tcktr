import { cn } from "cn";

import {
  CAP,
  FOCUS_RING,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import { Section } from "./shared";

const SPACING_SCALE = [
  { token: "space-1", px: 4, width: "w-1", use: "Dot-to-label gap" },
  { token: "space-2", px: 8, width: "w-2", use: "Inline icon gap" },
  { token: "space-3", px: 12, width: "w-3", use: "Control padding" },
  { token: "space-4", px: 16, width: "w-4", use: "Cell padding, stack gap" },
  { token: "space-6", px: 24, width: "w-6", use: "Panel padding" },
  { token: "space-8", px: 32, width: "w-8", use: "Region gap" },
  { token: "space-12", px: 48, width: "w-12", use: "Section gap" },
  { token: "space-16", px: 64, width: "w-16", use: "Guide rhythm only" },
];

const RADII = [
  {
    name: "Inline",
    value: "6px",
    className: "rounded-md",
    use: "Inputs, textarea, select, checkbox, code",
  },
  {
    name: "Surface",
    value: "12px",
    className: "rounded-xl",
    use: "Panels, dialogs, rails, table containers",
  },
  {
    name: "Pill",
    value: "9999px",
    className: "rounded-full",
    use: "Buttons, chips, status badges, avatars",
  },
];

export function Foundations() {
  return (
    <Section
      id="foundations"
      title="Foundations"
      description="Spacing, radius, depth and motion. Structure is a 1px line and a step on the surface stack; nothing here relies on a shadow."
    >
      <div className="space-y-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <div>
            <Subhead note="4px base · 8 steps">Spacing</Subhead>
            <div className="space-y-2 rounded-xl border border-border bg-card p-4">
              {SPACING_SCALE.map((space) => (
                <div key={space.token} className="flex items-center gap-3">
                  <code className={cn(CAP, "w-16 shrink-0 font-mono")}>
                    {space.token}
                  </code>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-1.5 shrink-0 rounded-full bg-muted-foreground",
                      space.width,
                    )}
                  />
                  <span
                    className={cn(
                      CAP,
                      "w-9 shrink-0 tabular-nums text-foreground",
                    )}
                  >
                    {space.px}px
                  </span>
                  <span className={cn(CAP, "min-w-0")}>{space.use}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <Subhead note="three radii, one job each">Radius</Subhead>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {RADII.map((radius) => (
                <div
                  key={radius.name}
                  className="rounded-xl border border-border bg-card p-3"
                >
                  <div
                    aria-hidden="true"
                    className={cn(
                      "h-14 border border-input bg-muted",
                      radius.className,
                    )}
                  />
                  <p className={cn(CAP, "mt-3 font-medium text-foreground")}>
                    {radius.name} · {radius.value}
                  </p>
                  <p className={cn(CAP, "font-mono")}>{radius.className}</p>
                  <p className={CAP}>{radius.use}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted p-3">
            <p className={cn(CAP, "font-medium text-foreground")}>
              No shadow scale.
            </p>
            <p className={cn(CAP, "mt-1")}>
              Depth is the surface stack: background → card → muted → hairline.
              A dialog is paper on the canvas, never a floating shadow.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-muted p-3">
            <p className={cn(CAP, "font-medium text-foreground")}>
              Quick, understated motion.
            </p>
            <p className={cn(CAP, "mt-1")}>
              Colour and border changes land in 150ms on a decelerating curve.
              Panels take 240ms and the spinner turns at 1000ms linear. The
              motion demo follows your OS reduced-motion setting.
            </p>
            <a
              href="#motion"
              className={cn(
                CAP,
                "mt-2 inline-flex rounded-md font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground",
                FOCUS_RING,
              )}
            >
              Motion in detail
            </a>
          </div>
        </div>
      </div>
    </Section>
  );
}
