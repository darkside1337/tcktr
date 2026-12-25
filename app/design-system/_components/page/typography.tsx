import { cn } from "cn";

import { CopyButton } from "@/app/design-system/_components/copy-button";
import {
  CAP,
  PANEL,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import { Section } from "./shared";
import { ArabicTypography } from "./arabic-typography";

const TYPE_SCALE = [
  {
    role: "Display",
    className: "text-[36px] leading-[44px] font-semibold",
    size: "36 / 44",
    sample: "No access",
  },
  {
    role: "Heading",
    className: "text-[22px] leading-[30px] font-semibold",
    size: "22 / 30",
    sample: "Queues",
  },
  {
    role: "Subheading",
    className: "text-lg leading-[26px] font-semibold",
    size: "18 / 26",
    sample: "Access denied",
  },
  {
    role: "Lead",
    className: "text-[19px] leading-[30px]",
    size: "19 / 30",
    sample: "Pale daylight",
  },
  {
    role: "Body",
    className: "text-base leading-[1.65]",
    size: "16 / 26.4",
    sample: "Export fails at 80%",
  },
  {
    role: "UI",
    className: "text-base leading-[1.5]",
    size: "16 / 24",
    sample: "TCK-1042",
  },
  {
    role: "Caption",
    className: "text-[13px] leading-5",
    size: "13 / 20",
    sample: "12 minutes ago",
  },
  {
    role: "Label",
    className: "text-[13px] leading-5 font-medium",
    size: "13 / 20",
    sample: "Assignee",
  },
];

export function Typography() {
  return (
    <Section
      id="typography"
      title="Typography"
      description="One typeface, normal tracking at every size. Four weights exist; a screen uses at most three."
    >
      <div>
        <Subhead note="normal tracking at every size">Type scale</Subhead>
        <div className={cn(PANEL, "px-4")}>
          {TYPE_SCALE.map((type) => (
            <div
              key={type.role}
              className="grid gap-1 border-b border-border py-3 last:border-b-0 sm:grid-cols-[140px_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4"
            >
              <div>
                <p className={cn(CAP, "font-medium text-foreground")}>
                  {type.role}
                </p>
                <p className={cn(CAP, "font-mono")}>{type.size}</p>
              </div>
              <p className={cn("min-w-0 text-foreground", type.className)}>
                {type.sample}
              </p>
              <div className="flex items-center gap-2">
                <code className={cn(CAP, "font-mono")}>{type.className}</code>
                <CopyButton
                  value={type.className}
                  label={`${type.role} class`}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      <ArabicTypography />
    </Section>
  );
}
