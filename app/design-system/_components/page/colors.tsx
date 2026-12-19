import { cn } from "cn";

import { TOKEN_BLOCKS, type TokenKey } from "@/app/design-system/_data/tokens";
import { CopyButton } from "@/app/design-system/_components/copy-button";
import {
  CAP,
  PANEL,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import { Code, Section } from "./shared";

const COLOUR_ROLES: Array<{
  role: string;
  token: TokenKey;
  utility: string;
  use: string;
}> = [
  {
    role: "Canvas",
    token: "background",
    utility: "bg-background",
    use: "The page and the space between panels",
  },
  {
    role: "Paper",
    token: "card",
    utility: "bg-card",
    use: "Panels, rows, dialogs, popovers",
  },
  {
    role: "Inset",
    token: "muted",
    utility: "bg-muted",
    use: "Rails, chips, notes, table headers",
  },
  {
    role: "Hairline",
    token: "border",
    utility: "bg-border",
    use: "1px dividers; never a control boundary",
  },
  {
    role: "Control line",
    token: "input",
    utility: "bg-input",
    use: "The boundary a person must see and target",
  },
  {
    role: "Ink",
    token: "foreground",
    utility: "bg-foreground",
    use: "Body, headings, subjects",
  },
  {
    role: "Muted text",
    token: "muted-foreground",
    utility: "bg-muted-foreground",
    use: "Captions, placeholders, metadata",
  },
  {
    role: "Action",
    token: "primary",
    utility: "bg-primary",
    use: "The one heavy fill: the primary button",
  },
  {
    role: "On action",
    token: "primary-foreground",
    utility: "bg-primary-foreground",
    use: "The primary button label",
  },
  {
    role: "Focus",
    token: "ring",
    utility: "bg-ring",
    use: "Focus ring, links, active-nav marker",
  },
  {
    role: "Error",
    token: "destructive",
    utility: "bg-destructive",
    use: "Field errors and destructive actions",
  },
];

export function Colors() {
  return (
    <Section
      id="colors"
      title="Colors"
      description="Eleven semantic roles, each with a dark and a light value. Contrast is computed from those values rather than copied from a screenshot."
    >
      <div>
        <Subhead note="11 semantic roles · two polarities">
          Colour roles
        </Subhead>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLOUR_ROLES.map((role) => (
            <div key={role.token} className={cn(PANEL, "p-3")}>
              <div
                aria-hidden="true"
                className={cn(
                  "h-12 rounded-md border border-border",
                  role.utility,
                )}
              />
              <div className="mt-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={cn(CAP, "font-medium text-foreground")}>
                    {role.role}
                  </p>
                  <p className={cn(CAP, "font-mono")}>--{role.token}</p>
                </div>
                <CopyButton
                  value={`--${role.token}`}
                  label={`${role.token} custom property`}
                />
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className={cn(CAP, "tabular-nums text-foreground")}>
                  <span className="text-muted-foreground">Dark</span>{" "}
                  {TOKEN_BLOCKS.dark[role.token]}
                </p>
                <CopyButton
                  value={TOKEN_BLOCKS.dark[role.token]}
                  label={`${role.token} dark value`}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className={cn(CAP, "tabular-nums text-foreground")}>
                  <span className="text-muted-foreground">Light</span>{" "}
                  {TOKEN_BLOCKS.light[role.token]}
                </p>
                <CopyButton
                  value={TOKEN_BLOCKS.light[role.token]}
                  label={`${role.token} light value`}
                />
              </div>
              <p className={cn(CAP, "mt-1")}>{role.use}</p>
            </div>
          ))}
        </div>
        <p className={cn(CAP, "mt-3 max-w-[78ch]")}>
          Hairline and control line are different jobs. The first may be
          invisible; the second must be targetable. Inputs therefore use{" "}
          <Code>border-input</Code>, never <Code>border-border</Code>. Status
          and priority are separate foreground tokens: dots and labels, never
          tinted surfaces. Their ratios are in §11.
        </p>
      </div>
    </Section>
  );
}
