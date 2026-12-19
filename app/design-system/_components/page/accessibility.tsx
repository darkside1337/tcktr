import { cn } from "cn";

import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  formatRatio,
  ratio,
  ratioLight,
  TOKEN_BLOCKS,
  type TokenKey,
} from "@/app/design-system/_data/tokens";
import { ContrastExplorer } from "@/app/design-system/_components/contrast-explorer";
import {
  CAP,
  PANEL,
  PriorityIndicator,
  StatusBadge,
  Subhead,
} from "@/app/design-system/_components/vocabulary";
import { Section } from "./shared";

type ContrastPair = {
  pair: string;
  fg: TokenKey;
  bg: TokenKey;
  threshold: number | "decorative";
  use: string;
};

const CONTRAST_PAIRS: ContrastPair[] = [
  {
    pair: "Ink on canvas",
    fg: "foreground",
    bg: "background",
    threshold: 4.5,
    use: "Body text directly on the page",
  },
  {
    pair: "Ink on paper",
    fg: "foreground",
    bg: "card",
    threshold: 4.5,
    use: "Subjects, dialog copy, table cells",
  },
  {
    pair: "Ink on inset",
    fg: "foreground",
    bg: "muted",
    threshold: 4.5,
    use: "Internal notes, rail rows",
  },
  {
    pair: "Muted on paper",
    fg: "muted-foreground",
    bg: "card",
    threshold: 4.5,
    use: "Supporting copy, placeholders",
  },
  {
    pair: "Muted on canvas",
    fg: "muted-foreground",
    bg: "background",
    threshold: 4.5,
    use: "Captions on the page",
  },
  {
    pair: "Muted on inset",
    fg: "muted-foreground",
    bg: "muted",
    threshold: 4.5,
    use: "Table headings, rail labels",
  },
  {
    pair: "Action label on action",
    fg: "primary-foreground",
    bg: "primary",
    threshold: 4.5,
    use: "Primary button label",
  },
  {
    pair: "Error on paper",
    fg: "destructive",
    bg: "card",
    threshold: 4.5,
    use: "Field errors, destructive text",
  },
  {
    pair: "Focus on paper",
    fg: "ring",
    bg: "card",
    threshold: 3,
    use: "2px focus ring on a panel",
  },
  {
    pair: "Focus on canvas",
    fg: "ring",
    bg: "background",
    threshold: 3,
    use: "2px focus ring on the page",
  },
  {
    pair: "Control line on paper",
    fg: "input",
    bg: "card",
    threshold: 3,
    use: "Input, select and textarea boundary",
  },
  {
    pair: "Control line on canvas",
    fg: "input",
    bg: "background",
    threshold: 3,
    use: "Read-only field boundary",
  },
  {
    pair: "Hairline on paper",
    fg: "border",
    bg: "card",
    threshold: "decorative",
    use: "Dividers only; never a boundary",
  },
  {
    pair: "Status open dot on inset",
    fg: "status-open",
    bg: "muted",
    threshold: 3,
    use: "Open status dot",
  },
  {
    pair: "Status in-progress dot on inset",
    fg: "status-in-progress",
    bg: "muted",
    threshold: 3,
    use: "In-progress status dot",
  },
  {
    pair: "Status waiting dot on inset",
    fg: "status-waiting-for-customer",
    bg: "muted",
    threshold: 3,
    use: "Waiting-for-customer status dot",
  },
  {
    pair: "Status resolved dot on inset",
    fg: "status-resolved",
    bg: "muted",
    threshold: 3,
    use: "Resolved status dot",
  },
  {
    pair: "Status closed dot on inset",
    fg: "status-closed",
    bg: "muted",
    threshold: 3,
    use: "Closed status dot",
  },
  {
    pair: "Priority low on paper",
    fg: "priority-low",
    bg: "card",
    threshold: 4.5,
    use: "Low priority label",
  },
  {
    pair: "Priority urgent on paper",
    fg: "priority-urgent",
    bg: "card",
    threshold: 4.5,
    use: "Urgent priority label and dot",
  },
  {
    pair: "Success on paper",
    fg: "success",
    bg: "card",
    threshold: 4.5,
    use: "Success notice text",
  },
];

const LOWEST_TEXT_DARK = Math.min(
  ...CONTRAST_PAIRS.filter((pair) => pair.threshold === 4.5).map((pair) =>
    ratio(pair.fg, pair.bg),
  ),
);

const LOWEST_TEXT_LIGHT = Math.min(
  ...CONTRAST_PAIRS.filter((pair) => pair.threshold === 4.5).map((pair) =>
    ratioLight(pair.fg, pair.bg),
  ),
);

const LOWEST_NON_TEXT_DARK = Math.min(
  ...CONTRAST_PAIRS.filter((pair) => pair.threshold === 3).map((pair) =>
    ratio(pair.fg, pair.bg),
  ),
);

const LOWEST_NON_TEXT_LIGHT = Math.min(
  ...CONTRAST_PAIRS.filter((pair) => pair.threshold === 3).map((pair) =>
    ratioLight(pair.fg, pair.bg),
  ),
);

const GATES: Array<[string, string, string]> = [
  [
    "Body text",
    "≥ 4.5:1",
    `Lowest enabled text pair is ${formatRatio(LOWEST_TEXT_DARK)} in Slate and ${formatRatio(LOWEST_TEXT_LIGHT)} in Slate Light.`,
  ],
  [
    "Large text",
    "≥ 3:1",
    `Only 36px and 44px; ink on canvas is ${formatRatio(ratio("foreground", "background"))} in Slate and ${formatRatio(ratioLight("foreground", "background"))} in Slate Light.`,
  ],
  [
    "Non-text UI",
    "≥ 3:1",
    `Lowest non-text pair, including status dots, is ${formatRatio(LOWEST_NON_TEXT_DARK)} in Slate and ${formatRatio(LOWEST_NON_TEXT_LIGHT)} in Slate Light.`,
  ],
  [
    "Focus indicator",
    "2px + 3:1",
    "2px solid ring, 2px offset, never removed. Live controls use :focus-visible.",
  ],
  [
    "Hit target",
    "≥ 24 × 24",
    "Smallest real target is 24px; controls and icon buttons run from 28px to 40px.",
  ],
  ["Text resize", "200%", "No fixed-height text containers; controls grow."],
  [
    "Reflow",
    "320px",
    "Columns leave tables, rows stack, and the page never scrolls sideways.",
  ],
  [
    "Disabled text",
    "Exempt",
    "Disabled is exempt under WCAG; labels stay visible, never removed.",
  ],
  [
    "Colour independence",
    "100%",
    "Status and priority carry a label plus a glyph; dots are decorative.",
  ],
];

export function Accessibility() {
  return (
    <Section
      id="accessibility"
      title="Accessibility contract"
      description="Numbers are gates, not aspirations. Every ratio below is computed from the Atlas values on this page, in both polarities, at render time."
    >
      <div className="space-y-10">
        <div>
          <Subhead note="WCAG 2.2 AA plus internal floors">Gates</Subhead>
          <div className={cn(PANEL, "overflow-hidden")}>
            <Table>
              <TableCaption className="sr-only">
                Accessibility gates and how they are held
              </TableCaption>
              <TableHeader className="bg-muted/40">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-3 py-2">Dimension</TableHead>
                  <TableHead className="px-3 py-2">Gate</TableHead>
                  <TableHead className="hidden px-3 py-2 md:table-cell">
                    How it is held
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {GATES.map(([dimension, gate, how]) => (
                  <TableRow
                    key={dimension}
                    className="last:border-b-0 hover:bg-transparent"
                  >
                    <TableHead
                      scope="row"
                      className="px-3 py-2 text-foreground"
                    >
                      {dimension}
                    </TableHead>
                    <TableCell className="whitespace-nowrap px-3 py-2 tabular-nums text-foreground">
                      {gate}
                    </TableCell>
                    <TableCell className="hidden px-3 py-2 text-muted-foreground md:table-cell">
                      {how}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <div>
          <Subhead note="Interactive: pick any two tokens to compute the ratio live">
            Contrast explorer
          </Subhead>
          <ContrastExplorer
            tokenBlocks={{
              dark: TOKEN_BLOCKS.dark,
              light: TOKEN_BLOCKS.light,
            }}
          />
        </div>

        <div>
          <Subhead note="Computed from the values above">
            Measured contrast
          </Subhead>
          <div className={cn(PANEL, "overflow-x-auto")}>
            <Table className="min-w-[560px]">
              <TableCaption className="sr-only">
                Measured contrast for text, boundaries, focus, status and
                priority in Slate and Slate Light
              </TableCaption>
              <TableHeader className="bg-muted/40">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-3 py-2">Pair</TableHead>
                  <TableHead className="px-3 py-2 text-right">Slate</TableHead>
                  <TableHead className="px-3 py-2 text-right">
                    Slate Light
                  </TableHead>
                  <TableHead className="hidden px-3 py-2 sm:table-cell">
                    Used for
                  </TableHead>
                  <TableHead className="px-3 py-2 text-right">
                    Verdict
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {CONTRAST_PAIRS.map((pair) => {
                  const dark = ratio(pair.fg, pair.bg);
                  const light = ratioLight(pair.fg, pair.bg);
                  const pass =
                    pair.threshold === "decorative"
                      ? "Decorative"
                      : dark >= pair.threshold && light >= pair.threshold
                        ? "Pass"
                        : "Fail";

                  return (
                    <TableRow
                      key={pair.pair}
                      className="last:border-b-0 hover:bg-transparent"
                    >
                      <TableHead
                        scope="row"
                        className="px-3 py-2 text-foreground"
                      >
                        {pair.pair}
                      </TableHead>
                      <TableCell className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-foreground">
                        {formatRatio(dark)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-foreground">
                        {formatRatio(light)}
                      </TableCell>
                      <TableCell className="hidden px-3 py-2 text-muted-foreground sm:table-cell">
                        {pair.use}
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-3 py-2 text-right text-muted-foreground">
                        {pass}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <p className={cn(CAP, "mt-3 max-w-[78ch]")}>
            The lowest enabled text pair is {formatRatio(LOWEST_TEXT_DARK)} in
            Slate and {formatRatio(LOWEST_TEXT_LIGHT)} in Slate Light. The
            lowest non-text pair is {formatRatio(LOWEST_NON_TEXT_DARK)} and{" "}
            {formatRatio(LOWEST_NON_TEXT_LIGHT)} respectively. Disabled text is
            exempt under WCAG; it is still rendered rather than hidden.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-muted p-4 sm:p-5">
          <p className={cn(CAP, "font-medium text-foreground")}>
            Status and priority are never colour-only
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <StatusBadge status="waiting_for_customer" />
            <PriorityIndicator priority="urgent" />
            <span className={cn(CAP, "max-w-[58ch]")}>
              The dot is decorative, the glyph is redundant, and the word names
              the state.
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 grayscale">
            <StatusBadge status="waiting_for_customer" />
            <PriorityIndicator priority="urgent" />
            <span className={cn(CAP, "max-w-[58ch]")}>
              Colour removed; the glyph and label still read “Waiting for
              customer” and “Urgent”.
            </span>
          </div>
          <Separator className="my-4" />
          <ul className={cn(CAP, "grid gap-2 sm:grid-cols-2")}>
            <li>
              Focus after a dialog closes returns to the control that opened it.
            </li>
            <li>
              A sent reply moves focus to the new message and announces it
              politely.
            </li>
            <li>Filter results announce a count, not every keystroke.</li>
            <li>
              Field errors sit beside the field; a summary links to each one.
            </li>
            <li>
              The notification bell&apos;s name includes the unread count.
            </li>
            <li>
              Timestamps show relative text and the absolute value on focus.
            </li>
          </ul>
        </div>
      </div>
    </Section>
  );
}
