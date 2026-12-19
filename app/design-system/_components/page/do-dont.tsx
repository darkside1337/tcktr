import { cn } from "cn";
import { Check, X } from "lucide-react";

import { CAP, PANEL } from "@/app/design-system/_components/vocabulary";
import { Section } from "./shared";

const DOS = [
  "Use bg-background for the canvas and bg-card for paper. If two surfaces share a value, the boundary has failed.",
  "Use border-border for 1px dividers and border-input for anything a person must see and target.",
  "Use bg-primary for the single primary action in a view; every other action is outline or ghost.",
  "Use the focus colour for focus, links and the active-nav marker — exactly three jobs, never a hover tint.",
  "Keep status and priority chips neutral. State lives in a 6px dot, a 14px glyph and the label, in that order.",
  "Use rounded-md for fields, rounded-xl for panels and rounded-full for actions, chips and initials.",
  "Give an internal note the words “Internal note”, a lock glyph and bg-muted before any colour.",
];

const DONTS = [
  "Do not tint a surface. Colour enters through text, icons, focus and the primary fill.",
  "Do not use border-border as an input boundary; it is a divider, not a targetable edge.",
  "Do not add shadow, blur or glow. The token contract has no shadow scale.",
  "Do not place a light panel inside the dark shell. One polarity per canvas; switch <html>, not a card.",
  "Do not let colour be the only difference between two statuses or two priorities.",
  "Do not set letter-spacing. Atlas uses normal tracking at every size, including 13px captions.",
  "Do not build a landing page inside the app: 56px rows, 32–36px controls and 32–48px region gaps.",
];

export function DoDont() {
  return (
    <Section
      id="do-dont"
      title="Do / Don’t"
      description="Specific to Atlas. Each item names a token or a component; none of them would be true of every design system."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {[
          {
            title: "Do",
            icon: Check,
            items: DOS,
            tone: "text-foreground",
          },
          {
            title: "Don’t",
            icon: X,
            items: DONTS,
            tone: "text-muted-foreground",
          },
        ].map((column) => {
          const Icon = column.icon;

          return (
            <div key={column.title} className={cn(PANEL, "overflow-hidden")}>
              <div className="flex items-center gap-2 border-b border-border bg-muted px-4 py-3">
                <Icon
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className={cn("size-4", column.tone)}
                />
                <h3 className="text-base leading-[1.5] font-semibold text-foreground">
                  {column.title}
                </h3>
              </div>
              <ol className="divide-y divide-border">
                {column.items.map((item, index) => (
                  <li key={item} className="flex gap-3 px-4 py-3">
                    <span className={cn(CAP, "tabular-nums")}>
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="text-base leading-[1.5] text-foreground">
                      {item}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
