import type { Metadata } from "next";
import { clsx } from "cn";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleSlash,
  Clock3,
  ListFilter,
  Lock,
  Minus,
  MoreHorizontal,
  Plus,
  Search,
  ShieldOff,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox as UiCheckbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUSES,
  STATUS_LABELS,
  conversation,
  emptyStates,
  people,
  personById,
  tickets,
  type EmptyStateId,
  type Priority,
  type Ticket,
  type TicketStatus,
} from "./_data/content";

import { LogoShowcase } from "./_components/logo-showcase";
import { NewPrimitives } from "./_components/new-primitives";
import { Screens } from "./_components/screens";
import { SectionNav } from "./_components/section-nav";
import { TcktrLogo } from "@/components/shared/tcktr-logo";

export const metadata: Metadata = {
  title: "Tcktr design system — Atlas",
  description:
    "The internal reference for Atlas: Slate by default, Slate Light with the light class, and the product primitives, states, vocabulary and composition used by Tcktr.",
};

/* ---------------------------------------------------------------------------
 * Token values and contrast
 * ------------------------------------------------------------------------- */

/**
 * The token values in app/globals.css. The contrast table and the swatches
 * read from this one object, so a polarity edit cannot leave a stale ratio
 * behind.
 */
const TOKEN_VALUES = {
  dark: {
    background: "#101010",
    card: "#1c1c1c",
    muted: "#262626",
    border: "#3a3a3a",
    input: "#8f8f8f",
    foreground: "#f5f5f5",
    "muted-foreground": "#b0b0b0",
    primary: "#2447e8",
    "primary-foreground": "#ffffff",
    ring: "#8fabff",
    destructive: "#fb7185",
    success: "#4ade80",
    "status-open": "#8fabff",
    "status-in-progress": "#4ade80",
    "status-waiting-for-customer": "#8fabff",
    "status-resolved": "#4ade80",
    "status-closed": "#8f8f8f",
    "priority-low": "#b0b0b0",
    "priority-normal": "#f5f5f5",
    "priority-high": "#f5f5f5",
    "priority-urgent": "#fb7185",
  },
  light: {
    background: "#f7f7f7",
    card: "#ffffff",
    muted: "#ededed",
    border: "#dcdcdc",
    input: "#767676",
    foreground: "#111111",
    "muted-foreground": "#5c5c5c",
    primary: "#2447e8",
    "primary-foreground": "#ffffff",
    ring: "#1d3ac4",
    destructive: "#b91c1c",
    success: "#116b33",
    "status-open": "#1d3ac4",
    "status-in-progress": "#116b33",
    "status-waiting-for-customer": "#1d3ac4",
    "status-resolved": "#116b33",
    "status-closed": "#6e6e6e",
    "priority-low": "#5c5c5c",
    "priority-normal": "#111111",
    "priority-high": "#111111",
    "priority-urgent": "#b91c1c",
  },
} as const;

type TokenKey = keyof typeof TOKEN_VALUES.dark;

const tokenBlock = (values: Record<TokenKey, string>) =>
  Object.entries(values)
    .map(([token, value]) => `  --${token}: ${value};`)
    .join("\n");

const TOKEN_CSS = `:root {\n${tokenBlock(TOKEN_VALUES.dark)}\n}\n\n.light {\n${tokenBlock(TOKEN_VALUES.light)}\n}`;

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((index) =>
    channel(Number.parseInt(clean.slice(index, index + 2), 16)),
  );

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (foreground: string, background: string) => {
  const [high, low] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );

  return (high + 0.05) / (low + 0.05);
};

const ratio = (foreground: TokenKey, background: TokenKey) =>
  contrast(TOKEN_VALUES.dark[foreground], TOKEN_VALUES.dark[background]);

const ratioLight = (foreground: TokenKey, background: TokenKey) =>
  contrast(TOKEN_VALUES.light[foreground], TOKEN_VALUES.light[background]);

const formatRatio = (value: number) => `${value.toFixed(2)}:1`;

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring";

const pinnedFocus =
  "outline-2 outline-solid outline-offset-2 outline-ring border-ring";
const pinnedFocusInset =
  "outline-2 outline-solid -outline-offset-2 outline-ring";

/* ---------------------------------------------------------------------------
 * Content tables
 * ------------------------------------------------------------------------- */

const COLOUR_ROLES: Array<{
  role: string;
  token: TokenKey;
  cssVar: string;
  utility: string;
  use: string;
}> = [
  {
    role: "Canvas",
    token: "background",
    cssVar: "--color-background",
    utility: "bg-background",
    use: "The page and the space between panels",
  },
  {
    role: "Paper",
    token: "card",
    cssVar: "--color-card",
    utility: "bg-card",
    use: "Panels, rows, dialogs, popovers",
  },
  {
    role: "Inset",
    token: "muted",
    cssVar: "--color-muted",
    utility: "bg-muted",
    use: "Rails, chips, notes, table headers",
  },
  {
    role: "Hairline",
    token: "border",
    cssVar: "--color-border",
    utility: "bg-border",
    use: "1px dividers; never a control boundary",
  },
  {
    role: "Control line",
    token: "input",
    cssVar: "--color-input",
    utility: "bg-input",
    use: "The boundary a person must see and target",
  },
  {
    role: "Ink",
    token: "foreground",
    cssVar: "--color-foreground",
    utility: "bg-foreground",
    use: "Body, headings, subjects",
  },
  {
    role: "Muted text",
    token: "muted-foreground",
    cssVar: "--color-muted-foreground",
    utility: "bg-muted-foreground",
    use: "Captions, placeholders, metadata",
  },
  {
    role: "Action",
    token: "primary",
    cssVar: "--color-primary",
    utility: "bg-primary",
    use: "The one heavy fill: the primary button",
  },
  {
    role: "On action",
    token: "primary-foreground",
    cssVar: "--color-primary-foreground",
    utility: "bg-primary-foreground",
    use: "The primary button label",
  },
  {
    role: "Focus",
    token: "ring",
    cssVar: "--color-ring",
    utility: "bg-ring",
    use: "Focus ring, links, active-nav marker",
  },
  {
    role: "Error",
    token: "destructive",
    cssVar: "--color-destructive",
    utility: "bg-destructive",
    use: "Field errors and destructive actions",
  },
];

const TYPE_SCALE = [
  {
    role: "Display",
    className: "text-4xl leading-[44px] font-semibold",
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

const BUTTON_VARIANTS = [
  { variant: "default", label: "Primary" },
  { variant: "outline", label: "Outline" },
  { variant: "secondary", label: "Secondary" },
  { variant: "ghost", label: "Ghost" },
  { variant: "destructive", label: "Destructive" },
  { variant: "link", label: "Link" },
] as const;

const BUTTON_SIZES = ["xs", "sm", "default", "lg"] as const;

type StateId =
  | "default"
  | "hover"
  | "focus"
  | "active"
  | "selected"
  | "disabled"
  | "loading"
  | "invalid"
  | "read-only";

const STATE_LABELS: Record<StateId, string> = {
  default: "Default",
  hover: "Hover",
  focus: "Focus-visible",
  active: "Active",
  selected: "Selected",
  disabled: "Disabled",
  loading: "Loading",
  invalid: "Invalid",
  "read-only": "Read-only",
};

const STATE_IDS = Object.keys(STATE_LABELS) as StateId[];

const STATUS_ICONS: Record<TicketStatus, LucideIcon> = {
  open: CircleDot,
  in_progress: CircleDashed,
  waiting_for_customer: Clock3,
  resolved: CircleCheck,
  closed: CircleSlash,
};

const STATUS_DOTS: Record<TicketStatus, string> = {
  open: "bg-status-open",
  in_progress: "bg-status-in-progress",
  waiting_for_customer:
    "border-[1.5px] border-status-waiting-for-customer bg-transparent",
  resolved: "border-[1.5px] border-status-resolved bg-transparent",
  closed: "border-[1.5px] border-status-closed bg-transparent",
};

const PRIORITY_ICONS: Record<Priority, LucideIcon> = {
  low: ArrowDown,
  normal: Minus,
  high: ArrowUp,
  urgent: TriangleAlert,
};

const PRIORITY_TEXT: Record<Priority, string> = {
  low: "text-priority-low",
  normal: "text-priority-normal",
  high: "text-priority-high",
  urgent: "text-priority-urgent",
};

const STATUS_ITEMS = STATUSES.map((status) => ({
  value: status,
  label: STATUS_LABELS[status],
}));

const STATUS_FILTER_ITEMS = [
  { value: "any", label: "Status: Any" },
  ...STATUSES.map((status) => ({
    value: status,
    label:
      status === "waiting_for_customer"
        ? "Status: Waiting"
        : `Status: ${STATUS_LABELS[status]}`,
  })),
];

const PRIORITY_FILTER_ITEMS = [
  { value: "any", label: "Priority: Any" },
  ...PRIORITIES.map((priority) => ({
    value: priority,
    label: `Priority: ${PRIORITY_LABELS[priority]}`,
  })),
];

const STAFF = people.filter((person) => person.role !== "customer");

const ASSIGNEE_FILTER_ITEMS = [
  { value: "any", label: "Assignee: Anyone" },
  ...STAFF.map((person) => ({
    value: person.id,
    label: `Assignee: ${person.name}`,
  })),
];

const EMPTY_STATE_IDS: EmptyStateId[] = [
  "nothing-yet",
  "no-matches",
  "filtered-to-nothing",
  "permission-denied",
];

const EMPTY_ICONS: Record<EmptyStateId, LucideIcon> = {
  "nothing-yet": Users,
  "no-matches": Search,
  "filtered-to-nothing": ListFilter,
  "permission-denied": Lock,
};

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

const DOS = [
  "Use bg-background for the canvas and bg-surface for paper. If two surfaces share a value, the boundary has failed.",
  "Use border-border for 1px dividers and border-control for anything a person must see and target.",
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

/* ---------------------------------------------------------------------------
 * Shared pieces
 * ------------------------------------------------------------------------- */

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[13px] leading-5 text-foreground">
      {children}
    </code>
  );
}

function Section({
  id,
  number,
  title,
  description,
  children,
}: {
  id: string;
  number: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-36 border-t border-border pt-10 sm:scroll-mt-24"
    >
      <div className="flex items-baseline gap-3">
        <span className="text-[13px] leading-5 tabular-nums text-muted-foreground">
          {number}
        </span>
        <h2
          id={`${id}-title`}
          className="text-[22px] leading-[30px] font-semibold text-foreground"
        >
          {title}
        </h2>
      </div>
      {description ? (
        <p className="mt-2 max-w-[72ch] text-base leading-[1.65] text-muted-foreground">
          {description}
        </p>
      ) : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Subhead({
  children,
  note,
}: {
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-base leading-[1.5] font-semibold text-foreground">
        {children}
      </h3>
      {note ? (
        <p className="text-[13px] leading-5 text-muted-foreground">{note}</p>
      ) : null}
    </div>
  );
}

function Initials({
  initials,
  size = "default",
}: {
  initials: string;
  size?: "sm" | "default" | "lg";
}) {
  return (
    <Avatar size={size} aria-hidden="true">
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  required = false,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <Label
          htmlFor={id}
          className="text-[13px] leading-5 font-medium text-foreground"
        >
          {label}
          {required ? (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          ) : null}
        </Label>
        {hint ? (
          <span className="text-[13px] leading-5 text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </div>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-5 text-destructive"
        >
          <span
            aria-hidden="true"
            className="mt-1 size-1.5 shrink-0 rounded-full bg-destructive"
          />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function Checkbox({
  id,
  label,
  defaultChecked,
  disabled,
}: {
  id: string;
  label: string;
  defaultChecked?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <UiCheckbox
        id={id}
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="mt-0.5"
      />
      <Label htmlFor={id} className="text-base leading-[1.5]">
        {label}
      </Label>
    </div>
  );
}

function SelectControl({
  id,
  label,
  items,
  defaultValue,
}: {
  id: string;
  label: string;
  items: Array<{ value: string; label: string }>;
  defaultValue: string;
}) {
  return (
    <div className="min-w-0">
      <Label
        id={`${id}-label`}
        className="text-[13px] leading-5 font-medium text-foreground"
      >
        {label}
      </Label>
      <div className="mt-1.5">
        <Select items={items} defaultValue={defaultValue}>
          <SelectTrigger
            id={id}
            aria-labelledby={`${id}-label`}
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: TicketStatus }) {
  const Icon = STATUS_ICONS[status];

  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        aria-hidden="true"
        className={clsx(
          "inline-block size-1.5 shrink-0 rounded-full",
          STATUS_DOTS[status],
        )}
      />
      <Icon
        aria-hidden="true"
        strokeWidth={1.5}
        className="size-3.5 shrink-0 text-muted-foreground"
      />
      <span>{STATUS_LABELS[status]}</span>
    </Badge>
  );
}

function PriorityIndicator({ priority }: { priority: Priority }) {
  const Icon = PRIORITY_ICONS[priority];

  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] leading-5",
        PRIORITY_TEXT[priority],
      )}
    >
      {priority === "urgent" ? (
        <span
          aria-hidden="true"
          className="inline-block size-1.5 shrink-0 rounded-full bg-priority-urgent"
        />
      ) : null}
      <Icon
        aria-hidden="true"
        strokeWidth={1.5}
        className="size-3.5 shrink-0"
      />
      <span>{PRIORITY_LABELS[priority]}</span>
    </span>
  );
}

/* ---------------------------------------------------------------------------
 * Page
 * ------------------------------------------------------------------------- */

const SECTIONS = [
  { id: "identity", label: "Identity" },
  { id: "logo", label: "Logo" },
  { id: "colors", label: "Colors" },
  { id: "typography", label: "Typography" },
  { id: "foundations", label: "Foundations" },
  { id: "controls", label: "Controls" },
  { id: "states", label: "States" },
  { id: "extended", label: "Extended" },
  { id: "product", label: "Product" },
  { id: "screens", label: "Screens" },
  { id: "accessibility", label: "Accessibility" },
  { id: "do-dont", label: "Do / Don’t" },
  { id: "tokens", label: "Tokens" },
];

export default function DesignPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#design-content"
        className={clsx(
          "sr-only rounded-md border border-border bg-card px-3 py-2 text-[13px] leading-5 font-medium text-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50",
          focusRing,
        )}
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-50 border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <a
            href="#identity"
            className={clsx(
              "flex shrink-0 items-center gap-2.5 rounded-md",
              focusRing,
            )}
          >
            <TcktrLogo
              arrangement="horizontal"
              treatment="reverse"
              width={120}
            />
            <span className="text-[13px] leading-5 whitespace-nowrap text-muted-foreground">
              Design system
            </span>
          </a>
          <SectionNav sections={SECTIONS} />
          <Badge variant="secondary" className="ml-auto shrink-0">
            Atlas · Slate
          </Badge>
        </div>
      </header>

      <main
        id="design-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1200px] px-4 pb-16 sm:px-6 lg:px-8"
      >
        <section
          id="identity"
          aria-labelledby="identity-title"
          className="scroll-mt-32 pt-12 pb-14 sm:pt-16"
        >
          <p className="text-[13px] leading-5 font-medium text-muted-foreground">
            Tcktr · Atlas
          </p>
          <h1
            id="identity-title"
            className="mt-3 max-w-[22ch] text-4xl leading-[44px] font-semibold text-foreground"
          >
            One queue. One conversation. One calm surface.
          </h1>
          <p className="mt-4 max-w-[70ch] text-base leading-[1.65] text-muted-foreground">
            Slate is the default reading; Slate Light is one class away. This is
            the single reference for Atlas: tokens, primitives, states and the
            rules that hold them together.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <a
              href="#controls"
              className={buttonVariants({ variant: "default", size: "sm" })}
            >
              Meet the components
            </a>
            <a
              href="#logo"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Logo and identity
            </a>
          </div>
        </section>

        <div className="space-y-14">
          <Section
            id="logo"
            number="02"
            title="Logo"
            description="The horizontal lockup is the default, with the symbol and wordmark sharing one baseline. Clear space, minimum size and the reverse treatment follow."
          >
            <LogoShowcase />
          </Section>

          <Colors />
          <Typography />
          <Foundations />
          <Controls />
          <StateMatrix />
          <Section
            id="extended"
            number="08"
            title="Extended primitives"
            description="The second layer of the component kit: tables, overlays, menus, tabs, selection, identity, pagination, segments and scrolling. These are the shipped product primitives, not specimens."
          >
            <NewPrimitives />
          </Section>
          <ProductVocabulary />
          <Section
            id="screens"
            number="10"
            title="Screens"
            description="The product vocabulary assembled into real screens: queue, conversation and settings at app scale, built only from the primitives above."
          >
            <Screens />
          </Section>
          <Accessibility />
          <DoDont />
          <TokenReference />

          <footer className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-6">
            <p className="text-[13px] leading-5 text-muted-foreground">
              Atlas · Northwind Supply · {tickets.length} fixture tickets ·{" "}
              {STATUSES.length} statuses · {PRIORITIES.length} priorities
            </p>
            <p className="text-[13px] leading-5 text-muted-foreground">
              Slate default · Slate Light with class=&quot;light&quot; · no
              shadows · no letter-spacing
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * 02 Logo — rendered by LogoShowcase above.
 * 03 Colors
 * ------------------------------------------------------------------------- */

function Colors() {
  return (
    <Section
      id="colors"
      number="03"
      title="Colors"
      description="Eleven semantic roles, each with a dark and a light value. Contrast is computed from those values rather than copied from a screenshot."
    >
      <div>
        <Subhead note="11 semantic roles · two polarities">
          Colour roles
        </Subhead>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLOUR_ROLES.map((role) => (
            <div
              key={role.token}
              className="rounded-xl border border-border bg-card p-3"
            >
              <div
                aria-hidden="true"
                className={clsx(
                  "h-12 rounded-md border border-border",
                  role.utility,
                )}
              />
              <p className="mt-3 text-[13px] leading-5 font-medium text-foreground">
                {role.role}
              </p>
              <p className="font-mono text-[13px] leading-5 text-muted-foreground">
                {role.cssVar}
              </p>
              <p className="mt-1 text-[13px] leading-5 tabular-nums text-foreground">
                <span className="text-muted-foreground">Dark</span>{" "}
                {TOKEN_VALUES.dark[role.token]} ·{" "}
                <span className="text-muted-foreground">Light</span>{" "}
                {TOKEN_VALUES.light[role.token]}
              </p>
              <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
                {role.use}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 max-w-[78ch] text-[13px] leading-5 text-muted-foreground">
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

/* ---------------------------------------------------------------------------
 * 04 Typography
 * ------------------------------------------------------------------------- */

function Typography() {
  return (
    <Section
      id="typography"
      number="04"
      title="Typography"
      description="One typeface, normal tracking at every size. Four weights exist; a screen uses at most three."
    >
      <div>
        <Subhead note="normal tracking at every size">Type scale</Subhead>
        <div className="rounded-xl border border-border bg-card px-4">
          {TYPE_SCALE.map((type) => (
            <div
              key={type.role}
              className="grid gap-1 border-b border-border py-3 last:border-b-0 sm:grid-cols-[140px_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4"
            >
              <div>
                <p className="text-[13px] leading-5 font-medium text-foreground">
                  {type.role}
                </p>
                <p className="font-mono text-[13px] leading-5 text-muted-foreground">
                  {type.size}
                </p>
              </div>
              <p className={clsx("min-w-0 text-foreground", type.className)}>
                {type.sample}
              </p>
              <code className="text-[13px] leading-5 font-mono text-muted-foreground">
                {type.className}
              </code>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 05 Foundations
 * ------------------------------------------------------------------------- */

function Foundations() {
  return (
    <Section
      id="foundations"
      number="05"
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
                  <code className="w-16 shrink-0 font-mono text-[13px] leading-5 text-muted-foreground">
                    {space.token}
                  </code>
                  <span
                    aria-hidden="true"
                    className={clsx(
                      "h-1.5 shrink-0 rounded-full bg-muted-foreground",
                      space.width,
                    )}
                  />
                  <span className="w-9 shrink-0 text-[13px] leading-5 tabular-nums text-foreground">
                    {space.px}px
                  </span>
                  <span className="min-w-0 text-[13px] leading-5 text-muted-foreground">
                    {space.use}
                  </span>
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
                    className={clsx(
                      "h-14 border border-input bg-muted",
                      radius.className,
                    )}
                  />
                  <p className="mt-3 text-[13px] leading-5 font-medium text-foreground">
                    {radius.name} · {radius.value}
                  </p>
                  <p className="font-mono text-[13px] leading-5 text-muted-foreground">
                    {radius.className}
                  </p>
                  <p className="text-[13px] leading-5 text-muted-foreground">
                    {radius.use}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted p-3">
            <p className="text-[13px] leading-5 font-medium text-foreground">
              No shadow scale.
            </p>
            <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
              Depth is the surface stack: background → card → muted → hairline.
              A dialog is paper on the canvas, never a floating shadow.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-muted p-3">
            <p className="text-[13px] leading-5 font-medium text-foreground">
              Quick, understated motion.
            </p>
            <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
              Colour and border changes land in 150ms on a decelerating curve.
              Panels take 240ms and the spinner turns at 1000ms linear. Under{" "}
              <Code>prefers-reduced-motion</Code> durations collapse to 0.01ms.
            </p>
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 06 Controls
 * ------------------------------------------------------------------------- */

function Controls() {
  return (
    <Section
      id="controls"
      number="06"
      title="Controls"
      description="Composed from the product primitives. Every live control carries a visible :focus-visible outline; nothing here reimplements the base behaviour."
    >
      <div className="space-y-8">
        <div>
          <Subhead note="6 variants × 4 sizes, plus icon sizes">Button</Subhead>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <caption className="sr-only">Button variants and sizes</caption>
              <thead>
                <tr className="border-b border-border">
                  <th
                    scope="col"
                    className="px-3 py-2 text-[13px] leading-5 font-medium text-muted-foreground"
                  >
                    Variant
                  </th>
                  {BUTTON_SIZES.map((size) => (
                    <th
                      key={size}
                      scope="col"
                      className="px-3 py-2 text-[13px] leading-5 font-medium text-muted-foreground"
                    >
                      {size}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {BUTTON_VARIANTS.map((row) => (
                  <tr
                    key={row.variant}
                    className="border-b border-border last:border-b-0"
                  >
                    <th
                      scope="row"
                      className="whitespace-nowrap px-3 py-3 text-[13px] leading-5 font-medium text-foreground"
                    >
                      {row.label}
                    </th>
                    {BUTTON_SIZES.map((size) => (
                      <td key={size} className="px-3 py-3">
                        <Button
                          variant={row.variant}
                          size={size}
                          className={
                            row.variant === "link" ? "text-ring" : undefined
                          }
                        >
                          {row.variant === "link" ? "View ticket" : "Save"}
                        </Button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[13px] leading-5 text-muted-foreground">
              Icon sizes
            </span>
            <Button variant="ghost" size="icon-xs" aria-label="Add a tag">
              <Plus aria-hidden="true" className="size-3" />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Search">
              <Search aria-hidden="true" className="size-3.5" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Notifications">
              <Bell aria-hidden="true" className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label="More ticket actions"
            >
              <MoreHorizontal aria-hidden="true" className="size-4" />
            </Button>
            <span className="text-[13px] leading-5 text-muted-foreground">
              Icon buttons are always labelled.
            </span>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <Subhead note="16px values, 36px high">Fields</Subhead>
            <div className="space-y-4">
              <Field
                id="design-assignee"
                label="Assignee"
                hint="4 eligible staff"
                required
              >
                <Input
                  id="design-assignee"
                  defaultValue="Emma Hartley"
                  className="text-base"
                />
              </Field>
              <Field
                id="design-invite"
                label="Invite by email"
                error="Add a complete email address."
                required
              >
                <Input
                  id="design-invite"
                  defaultValue="nadia@northwindsupply"
                  aria-invalid="true"
                  aria-describedby="design-invite-error"
                  className="text-base"
                />
              </Field>
              <SelectControl
                id="design-status"
                label="Status"
                items={STATUS_ITEMS}
                defaultValue="in_progress"
              />
              <Field id="design-note" label="Internal note" hint="Staff only">
                <Textarea
                  id="design-note"
                  placeholder="Add context for the team…"
                  className="text-base"
                />
              </Field>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <Subhead note="Neutral chips, never tinted surfaces">Chips</Subhead>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Default</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="destructive">Destructive</Badge>
              <Badge variant="ghost">Ghost</Badge>
              <Badge variant="secondary" className="gap-1.5">
                <Lock aria-hidden="true" strokeWidth={1.5} className="size-3" />
                Staff only
              </Badge>
              <Badge variant="outline" className="gap-1 overflow-visible pr-1">
                Priority: Urgent
                <button
                  type="button"
                  aria-label="Remove filter Priority: Urgent"
                  className={clsx(
                    "inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
                    focusRing,
                  )}
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </Badge>
            </div>

            <Separator className="my-5" />

            <p className="text-[13px] leading-5 font-medium text-muted-foreground">
              Avatar · initials only
            </p>
            <div className="mt-2 flex items-center gap-3">
              <Initials initials="MO" size="sm" />
              <Initials initials="EH" size="default" />
              <Initials initials="EF" size="lg" />
              <span className="text-[13px] leading-5 text-muted-foreground">
                A name always sits beside it.
              </span>
            </div>

            <Separator className="my-5" />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-[13px] leading-5 font-medium text-muted-foreground">
                  Skeleton
                </p>
                <div className="mt-2 space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
              <div>
                <p className="text-[13px] leading-5 font-medium text-muted-foreground">
                  Spinner
                </p>
                <div className="mt-2 flex items-center gap-2 text-[13px] leading-5 text-muted-foreground">
                  <Spinner aria-hidden="true" />
                  Loading tickets
                </div>
                <div className="mt-3">
                  <Button size="sm" disabled>
                    <Spinner
                      aria-hidden="true"
                      className="size-3.5 border-primary-foreground/50 border-t-primary-foreground"
                    />
                    Sending
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div>
          <Subhead note="A real input, a real check, a real label">
            Checkbox
          </Subhead>
          <div className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
            <Checkbox
              id="design-check-1"
              label="Email me when a ticket is assigned"
              defaultChecked
            />
            <Checkbox
              id="design-check-2"
              label="Include internal notes in the digest"
            />
            <Checkbox
              id="design-check-3"
              label="Send a copy to the requester"
              disabled
            />
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 07 State matrix
 * ------------------------------------------------------------------------- */

function MatrixPlate({
  state,
  note,
  children,
}: {
  state: StateId;
  note: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-border bg-card p-2.5">
      <p className="min-h-8 text-[13px] leading-5 font-medium text-foreground">
        {STATE_LABELS[state]}
      </p>
      <div className="mt-2 flex min-h-14 items-center">{children}</div>
      <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{note}</p>
    </div>
  );
}

function StateButton({ state }: { state: StateId }) {
  const stateName = STATE_LABELS[state];

  switch (state) {
    case "hover":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className="w-full bg-primary/80"
        >
          Send reply
        </Button>
      );
    case "focus":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className={clsx("w-full", pinnedFocus)}
        >
          Send reply
        </Button>
      );
    case "active":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className="w-full translate-y-px bg-primary/70"
        >
          Send reply
        </Button>
      );
    case "selected":
      return (
        <Button
          aria-label={`Assigned — ${stateName}`}
          aria-pressed="true"
          size="sm"
          variant="secondary"
          className="w-full"
        >
          Assigned
        </Button>
      );
    case "disabled":
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          disabled
          className="w-full"
        >
          Send reply
        </Button>
      );
    case "loading":
      return (
        <Button
          aria-label={`Sending — ${stateName}`}
          size="sm"
          disabled
          aria-busy="true"
          className="w-full"
        >
          <Spinner
            aria-hidden="true"
            className="size-3.5 border-primary-foreground/50 border-t-primary-foreground"
          />
          Sending
        </Button>
      );
    case "invalid":
      return (
        <Button
          aria-label={`Suspend — ${stateName}`}
          size="sm"
          aria-invalid="true"
          className="w-full border-destructive"
        >
          Suspend
        </Button>
      );
    case "read-only":
      return (
        <Button
          aria-label={`Closed — ${stateName}`}
          size="sm"
          variant="outline"
          disabled
          className="w-full"
        >
          <Lock aria-hidden="true" className="size-3" />
          Closed
        </Button>
      );
    default:
      return (
        <Button
          aria-label={`Send reply — ${stateName}`}
          size="sm"
          className="w-full"
        >
          Send reply
        </Button>
      );
  }
}

function StateInput({ state }: { state: StateId }) {
  switch (state) {
    case "hover":
      return (
        <Input
          aria-label="Search tickets — hover, pinned"
          className="border-foreground/60 text-base"
          placeholder="Search tickets"
        />
      );
    case "focus":
      return (
        <Input
          aria-label="Search tickets — focus-visible, pinned"
          className={clsx("text-base", pinnedFocus)}
          defaultValue="TCK-1042"
        />
      );
    case "active":
      return (
        <Input
          aria-label="Search tickets — active"
          className="border-ring text-base"
          defaultValue="TCK-1042"
        />
      );
    case "selected":
      return (
        <Input
          aria-label="Search tickets — text selected"
          className="text-base selection:bg-primary/30 selection:text-foreground"
          defaultValue="TCK-1042"
        />
      );
    case "disabled":
      return (
        <Input
          aria-label="Search tickets — disabled"
          disabled
          defaultValue="Unavailable"
          className="text-base"
        />
      );
    case "loading":
      return (
        <div className="w-full">
          <Skeleton className="h-9 w-full" />
          <span className="sr-only">Loading field</span>
        </div>
      );
    case "invalid":
      return (
        <Input
          aria-label="Search tickets — invalid"
          aria-invalid="true"
          defaultValue="not-an-email"
          className="text-base"
        />
      );
    case "read-only":
      return (
        <Input
          aria-label="Search tickets — read-only"
          readOnly
          defaultValue="TCK-1042"
          className="text-base read-only:bg-muted read-only:text-muted-foreground"
        />
      );
    default:
      return (
        <Input
          aria-label="Search tickets — default"
          placeholder="Search tickets"
          className="text-base"
        />
      );
  }
}

function QueuePreview({ state, ticket }: { state: StateId; ticket: Ticket }) {
  const text = state === "invalid" ? "Retry" : ticket.subject;
  const muted = state === "disabled" || state === "read-only";

  return (
    <div
      aria-hidden="true"
      className={clsx(
        "flex h-14 w-full min-w-0 items-center gap-2 rounded-md px-2",
        state === "hover" && "bg-muted/60",
        state === "focus" && clsx("bg-card", pinnedFocusInset),
        (state === "active" || state === "selected") && "bg-muted",
        state === "invalid" && "border-l-2 border-destructive",
        state !== "hover" &&
          state !== "focus" &&
          state !== "active" &&
          state !== "selected" &&
          state !== "invalid" &&
          "border border-transparent",
      )}
    >
      {state === "loading" ? (
        <div className="flex w-full flex-col gap-1.5">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-3 w-full" />
        </div>
      ) : (
        <>
          {state === "selected" ? (
            <span className="h-9 w-0.5 shrink-0 rounded-full bg-ring" />
          ) : state === "read-only" ? (
            <Lock
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          ) : state === "invalid" ? (
            <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
          ) : (
            <span className="size-1.5 shrink-0 rounded-full bg-ring" />
          )}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] leading-5 text-muted-foreground">
              {ticket.key}
            </span>
            <span
              className={clsx(
                "truncate text-[13px] leading-5",
                state === "invalid"
                  ? "text-destructive"
                  : muted
                    ? "text-muted-foreground"
                    : "text-foreground",
              )}
            >
              {text}
            </span>
          </span>
        </>
      )}
    </div>
  );
}

const BUTTON_STATE_NOTES: Record<StateId, string> = {
  default: "Primary fill, pill, caption label.",
  hover: "Pinned. One step lighter; no shadow.",
  focus: "Pinned. 2px ring, 2px offset.",
  active: "Pressed, darker fill, 1px shift.",
  selected: "Toggle on: secondary, not accent.",
  disabled: "Muted fill, muted label.",
  loading: "Spinner, aria-busy, label stays.",
  invalid: "No native button state; destructive boundary only.",
  "read-only": "Expressed as disabled with a reason.",
};

const INPUT_STATE_NOTES: Record<StateId, string> = {
  default: "1px control line on paper.",
  hover: "Pinned. Boundary darkens.",
  focus: "Pinned. Ring plus ring border.",
  active: "Editing; caret visible.",
  selected: "Text selection, not a container state.",
  disabled: "Muted fill, cursor not allowed.",
  loading: "Skeleton holds the control height.",
  invalid: "Destructive boundary, message below.",
  "read-only": "Muted fill, muted text.",
};

const QUEUE_STATE_NOTES: Record<StateId, string> = {
  default: "56px, hairline, no fill.",
  hover: "Pinned. One surface step only.",
  focus: "Pinned. Ring sits inside the row.",
  active: "Pressed, muted fill.",
  selected: "Muted fill plus 2px action bar.",
  disabled: "Muted text, still legible.",
  loading: "Skeleton keeps the 56px height.",
  invalid: "Conflict text plus retry.",
  "read-only": "Lock glyph plus label.",
};

function StateMatrix() {
  return (
    <Section
      id="states"
      number="07"
      title="State matrix"
      description="Nine states, three components. Hover and focus are pinned with the exact utility classes; every live control elsewhere on this page carries the real focus-visible outline. Where a state does not exist natively, the plate says what is rendered instead."
    >
      <div className="space-y-8">
        {[
          {
            title: "Button",
            description: "Primary unless the state changes the variant.",
            notes: BUTTON_STATE_NOTES,
            render: (state: StateId) => <StateButton state={state} />,
          },
          {
            title: "Input",
            description: "36px control, 16px value, 6px radius.",
            notes: INPUT_STATE_NOTES,
            render: (state: StateId) => <StateInput state={state} />,
          },
          {
            title: "Queue row",
            description: "56px at wide widths; the subject truncates.",
            notes: QUEUE_STATE_NOTES,
            render: (state: StateId) => (
              <QueuePreview state={state} ticket={tickets[0]} />
            ),
          },
        ].map((row) => (
          <div key={row.title}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="text-base leading-[1.5] font-semibold text-foreground">
                {row.title}
              </h3>
              <p className="text-[13px] leading-5 text-muted-foreground">
                {row.description}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 min-[1200px]:grid-cols-9">
              {STATE_IDS.map((state) => (
                <MatrixPlate key={state} state={state} note={row.notes[state]}>
                  {row.render(state)}
                </MatrixPlate>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 09 Product vocabulary
 * ------------------------------------------------------------------------- */

function FilterChip({ label }: { label: string }) {
  return (
    <Badge variant="secondary" className="gap-1 overflow-visible pr-1">
      {label}
      <button
        type="button"
        aria-label={`Remove ${label}`}
        className={clsx(
          "inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
          focusRing,
        )}
      >
        <X aria-hidden="true" className="size-3" />
      </button>
    </Badge>
  );
}

function FilterBar() {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_160px_160px_210px]">
        <div className="relative min-w-0">
          <Search
            aria-hidden="true"
            strokeWidth={1.5}
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            placeholder="Search number or subject"
            aria-label="Search tickets"
            className="pl-8 text-base"
          />
        </div>
        <Select items={STATUS_FILTER_ITEMS} defaultValue="open">
          <SelectTrigger
            aria-label="Filter by status"
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {STATUS_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select items={PRIORITY_FILTER_ITEMS} defaultValue="high">
          <SelectTrigger
            aria-label="Filter by priority"
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {PRIORITY_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select items={ASSIGNEE_FILTER_ITEMS} defaultValue="emma">
          <SelectTrigger
            aria-label="Filter by assignee"
            className="w-full text-base"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {ASSIGNEE_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <Separator className="my-3" />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] leading-5 text-muted-foreground">
          Active
        </span>
        <FilterChip label="Status: Open" />
        <FilterChip label="Priority: High" />
        <FilterChip label="Assignee: Emma Hartley" />
        <button
          type="button"
          className={clsx(
            "ml-auto rounded-md px-1.5 py-0.5 text-[13px] leading-5 font-medium text-ring hover:underline",
            focusRing,
          )}
        >
          Clear all
        </button>
      </div>
    </div>
  );
}

function QueueTable({ rows, caption }: { rows: Ticket[]; caption: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table className="text-left">
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader className="bg-muted/40">
          <TableRow className="h-10 hover:bg-transparent">
            <TableHead scope="col" className="px-3">
              Ticket
            </TableHead>
            <TableHead scope="col" className="hidden px-3 md:table-cell">
              Status
            </TableHead>
            <TableHead scope="col" className="hidden px-3 md:table-cell">
              Priority
            </TableHead>
            <TableHead scope="col" className="hidden px-3 lg:table-cell">
              Assignee
            </TableHead>
            <TableHead scope="col" className="hidden px-3 lg:table-cell">
              Updated
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((ticket) => {
            const assignee = ticket.assigneeId
              ? personById[ticket.assigneeId]
              : null;

            return (
              <TableRow key={ticket.key}>
                <TableCell className="min-w-0 whitespace-normal px-3 py-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <span
                      aria-hidden="true"
                      className={clsx(
                        "mt-2 size-1.5 shrink-0 rounded-full",
                        ticket.unread ? "bg-ring" : "bg-transparent",
                      )}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-[13px] leading-5 text-muted-foreground">
                          {ticket.key}
                        </span>
                        <span className="text-[13px] leading-5 text-muted-foreground">
                          · {ticket.messageCount} messages
                        </span>
                      </div>
                      <a
                        href="#screens"
                        className={clsx(
                          "mt-0.5 line-clamp-1 rounded-md text-base leading-[1.5] text-foreground hover:underline",
                          ticket.unread && "font-semibold",
                          focusRing,
                        )}
                      >
                        {ticket.subject}
                        {ticket.unread ? (
                          <span className="sr-only"> (unread)</span>
                        ) : null}
                      </a>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 md:hidden">
                        <StatusBadge status={ticket.status} />
                        <PriorityIndicator priority={ticket.priority} />
                        <span className="text-[13px] leading-5 text-muted-foreground">
                          {assignee ? assignee.name : "Unassigned"} ·{" "}
                          {ticket.updatedAt}
                        </span>
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden px-3 py-2 md:table-cell">
                  <StatusBadge status={ticket.status} />
                </TableCell>
                <TableCell className="hidden px-3 py-2 md:table-cell">
                  <PriorityIndicator priority={ticket.priority} />
                </TableCell>
                <TableCell className="hidden px-3 py-2 lg:table-cell">
                  {assignee ? (
                    <div className="flex items-center gap-2 text-[13px] leading-5 text-foreground">
                      <Initials initials={assignee.initials} size="sm" />
                      <span className="whitespace-nowrap">{assignee.name}</span>
                    </div>
                  ) : (
                    <span className="text-[13px] leading-5 text-muted-foreground">
                      Unassigned
                    </span>
                  )}
                </TableCell>
                <TableCell className="hidden px-3 py-2 lg:table-cell">
                  <time
                    dateTime={ticket.updatedAtIso}
                    className="whitespace-nowrap text-[13px] leading-5 text-muted-foreground"
                  >
                    {ticket.updatedAt}
                  </time>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function Pagination({
  from,
  to,
  total,
  totalPages,
}: {
  from: number;
  to: number;
  total: number;
  totalPages: number;
}) {
  return (
    <nav
      aria-label="Queue pages"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className="text-[13px] leading-5 text-muted-foreground">
        Showing {from}–{to} of {total} tickets
      </p>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={from === 1}
          aria-label="Previous page"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          Previous
        </Button>
        {Array.from({ length: totalPages }, (_, index) => index + 1).map(
          (page) =>
            page === 1 ? (
              <span
                key={page}
                aria-current="page"
                className="inline-flex size-7 items-center justify-center rounded-full bg-primary text-[13px] leading-5 text-primary-foreground"
              >
                {page}
              </span>
            ) : (
              <button
                key={page}
                type="button"
                className={clsx(
                  "inline-flex size-7 items-center justify-center rounded-full text-[13px] leading-5 text-muted-foreground hover:bg-muted hover:text-foreground",
                  focusRing,
                )}
              >
                {page}
              </button>
            ),
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={totalPages === 1}
          aria-label="Next page"
        >
          Next
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
    </nav>
  );
}

function InternalNote({ message }: { message: (typeof conversation)[number] }) {
  const author = personById[message.authorId];

  return (
    <article className="bg-muted px-4 py-4 sm:px-5">
      <div className="flex gap-3">
        <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
          <Lock aria-hidden="true" strokeWidth={1.5} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-[13px] leading-5 font-medium text-foreground">
              Internal note
            </span>
            <span className="text-[13px] leading-5 text-muted-foreground">
              Only staff can see this
            </span>
            <time
              dateTime={message.atIso}
              className="ml-auto text-[13px] leading-5 text-muted-foreground"
            >
              {author.name} · {message.at}
            </time>
          </div>
          <p className="mt-1.5 max-w-[62ch] text-base leading-[1.65] text-foreground">
            {message.body}
          </p>
        </div>
      </div>
    </article>
  );
}

function ConfirmDialog() {
  return (
    <div className="rounded-xl border border-border bg-background p-4 sm:p-6">
      <div
        role="dialog"
        aria-labelledby="design-confirm-title"
        aria-describedby="design-confirm-body"
        className="mx-auto w-full max-w-[420px] rounded-xl border border-border bg-card p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
            <ShieldOff
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-4"
            />
          </span>
          <Button variant="ghost" size="icon-sm" aria-label="Close dialog">
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <h4
          id="design-confirm-title"
          className="mt-3 text-lg leading-[26px] font-semibold text-foreground"
        >
          Suspend Ruth Adeyemi?
        </h4>
        <p
          id="design-confirm-body"
          className="mt-2 text-base leading-[1.65] text-muted-foreground"
        >
          Access ends immediately. Any tickets assigned to Ruth become
          unassigned. Her messages and history remain in the organisation.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" size="sm">
            Cancel
          </Button>
          <Button variant="destructive" size="sm">
            Suspend member
          </Button>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ id }: { id: EmptyStateId }) {
  const state = emptyStates[id];
  const Icon = EMPTY_ICONS[id];
  const primary = id === "nothing-yet" || id === "permission-denied";

  return (
    <div className="flex h-full flex-col items-center justify-center rounded-xl border border-border bg-card px-5 py-8 text-center">
      <span className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />
      </span>
      <p className="mt-4 text-[13px] leading-5 font-medium text-muted-foreground">
        {state.label}
      </p>
      <h4 className="mt-1 max-w-[28ch] text-lg leading-[26px] text-foreground">
        {state.title}
      </h4>
      <p className="mt-2 max-w-[46ch] text-base leading-[1.65] text-muted-foreground">
        {state.body}
      </p>
      <Button
        variant={primary ? "default" : "outline"}
        size="sm"
        className="mt-4"
      >
        {state.action}
      </Button>
    </div>
  );
}

function ProductVocabulary() {
  return (
    <Section
      id="product"
      number="09"
      title="Product vocabulary"
      description="The fixture rendered as the product renders it: five statuses, four priorities, the filter bar, all fourteen tickets, pagination, an internal note, a destructive confirmation and the four empty states."
    >
      <div className="space-y-10">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-4">
            <Subhead note={`${STATUSES.length} statuses`}>Status</Subhead>
            <ul className="flex flex-wrap gap-2">
              {STATUSES.map((status) => (
                <li key={status}>
                  <StatusBadge status={status} />
                </li>
              ))}
            </ul>
            <p className="mt-3 max-w-[48ch] text-[13px] leading-5 text-muted-foreground">
              The dot and glyph are aria-hidden; the label names the state. The
              chip surface is neutral, never tinted.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <Subhead note={`${PRIORITIES.length} priorities`}>Priority</Subhead>
            <ul className="space-y-2">
              {PRIORITIES.map((priority) => (
                <li
                  key={priority}
                  className="flex items-center justify-between gap-4 border-b border-border pb-2 last:border-b-0 last:pb-0"
                >
                  <PriorityIndicator priority={priority} />
                  <span className="text-[13px] leading-5 text-muted-foreground">
                    {priority === "urgent"
                      ? "Glyph, word and dot"
                      : "Glyph and word only"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <Subhead note="Search, three selects, removable chips">
            Filter bar
          </Subhead>
          <FilterBar />
        </div>

        <div>
          <Subhead note="All fourteen fixture tickets">Queue table</Subhead>
          <QueueTable
            rows={tickets}
            caption="Ticket queue, all fixture tickets"
          />
          <div className="mt-3">
            <Pagination
              from={1}
              to={tickets.length}
              total={tickets.length}
              totalPages={1}
            />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <Subhead note="Lock, label, muted fill">Internal note</Subhead>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <InternalNote message={conversation[3]} />
            </div>
            <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
              Three signals before colour: the words “Internal note”, the lock
              glyph and the muted surface.
            </p>
          </div>
          <div>
            <Subhead note="Cites the consequence">Confirm dialog</Subhead>
            <ConfirmDialog />
            <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
              A dialog is paper on the canvas. In the product it traps focus,
              closes on Escape and returns focus to its trigger.
            </p>
          </div>
        </div>

        <div>
          <Subhead note="Four causes, four exits">Empty states</Subhead>
          <div className="grid gap-4 sm:grid-cols-2">
            {EMPTY_STATE_IDS.map((id) => (
              <EmptyState key={id} id={id} />
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------------------
 * 11 Accessibility contract
 * ------------------------------------------------------------------------- */

function Accessibility() {
  return (
    <Section
      id="accessibility"
      number="11"
      title="Accessibility contract"
      description="Numbers are gates, not aspirations. Every ratio below is computed from the Atlas values on this page, in both polarities, at render time."
    >
      <div className="space-y-10">
        <div>
          <Subhead note="WCAG 2.2 AA plus internal floors">Gates</Subhead>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">
                Accessibility gates and how they are held
              </caption>
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th
                    scope="col"
                    className="px-3 py-2 text-[13px] leading-5 font-medium text-muted-foreground"
                  >
                    Dimension
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-[13px] leading-5 font-medium text-muted-foreground"
                  >
                    Gate
                  </th>
                  <th
                    scope="col"
                    className="hidden px-3 py-2 text-[13px] leading-5 font-medium text-muted-foreground md:table-cell"
                  >
                    How it is held
                  </th>
                </tr>
              </thead>
              <tbody>
                {GATES.map(([dimension, gate, how]) => (
                  <tr
                    key={dimension}
                    className="border-b border-border last:border-b-0"
                  >
                    <th
                      scope="row"
                      className="px-3 py-2 text-[13px] leading-5 font-medium text-foreground"
                    >
                      {dimension}
                    </th>
                    <td className="whitespace-nowrap px-3 py-2 text-[13px] leading-5 tabular-nums text-foreground">
                      {gate}
                    </td>
                    <td className="hidden px-3 py-2 text-[13px] leading-5 text-muted-foreground md:table-cell">
                      {how}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <Subhead note="Computed from the values above">
            Measured contrast
          </Subhead>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <caption className="sr-only">
                Measured contrast for text, boundaries, focus, status and
                priority in Slate and Slate Light
              </caption>
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th
                    scope="col"
                    className="px-3 py-2 text-[13px] leading-5 font-medium text-muted-foreground"
                  >
                    Pair
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right text-[13px] leading-5 font-medium text-muted-foreground"
                  >
                    Slate
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right text-[13px] leading-5 font-medium text-muted-foreground"
                  >
                    Slate Light
                  </th>
                  <th
                    scope="col"
                    className="hidden px-3 py-2 text-[13px] leading-5 font-medium text-muted-foreground sm:table-cell"
                  >
                    Used for
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right text-[13px] leading-5 font-medium text-muted-foreground"
                  >
                    Verdict
                  </th>
                </tr>
              </thead>
              <tbody>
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
                    <tr
                      key={pair.pair}
                      className="border-b border-border last:border-b-0"
                    >
                      <th
                        scope="row"
                        className="px-3 py-2 text-[13px] leading-5 font-medium text-foreground"
                      >
                        {pair.pair}
                      </th>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-[13px] leading-5 tabular-nums text-foreground">
                        {formatRatio(dark)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-[13px] leading-5 tabular-nums text-foreground">
                        {formatRatio(light)}
                      </td>
                      <td className="hidden px-3 py-2 text-[13px] leading-5 text-muted-foreground sm:table-cell">
                        {pair.use}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-[13px] leading-5 text-muted-foreground">
                        {pass}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 max-w-[78ch] text-[13px] leading-5 text-muted-foreground">
            The lowest enabled text pair is {formatRatio(LOWEST_TEXT_DARK)} in
            Slate and {formatRatio(LOWEST_TEXT_LIGHT)} in Slate Light. The
            lowest non-text pair is {formatRatio(LOWEST_NON_TEXT_DARK)} and{" "}
            {formatRatio(LOWEST_NON_TEXT_LIGHT)} respectively. Disabled text is
            exempt under WCAG; it is still rendered rather than hidden.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-muted p-4 sm:p-5">
          <p className="text-[13px] leading-5 font-medium text-foreground">
            Status and priority are never colour-only
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <StatusBadge status="waiting_for_customer" />
            <PriorityIndicator priority="urgent" />
            <span className="max-w-[58ch] text-[13px] leading-5 text-muted-foreground">
              The dot is decorative, the glyph is redundant, and the word names
              the state.
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 grayscale">
            <StatusBadge status="waiting_for_customer" />
            <PriorityIndicator priority="urgent" />
            <span className="max-w-[58ch] text-[13px] leading-5 text-muted-foreground">
              Colour removed; the glyph and label still read “Waiting for
              customer” and “Urgent”.
            </span>
          </div>
          <Separator className="my-4" />
          <ul className="grid gap-2 text-[13px] leading-5 text-muted-foreground sm:grid-cols-2">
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

/* ---------------------------------------------------------------------------
 * 12 Do / Don’t
 * ------------------------------------------------------------------------- */

function DoDont() {
  return (
    <Section
      id="do-dont"
      number="12"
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
            <div
              key={column.title}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <div className="flex items-center gap-2 border-b border-border bg-muted px-4 py-3">
                <Icon
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className={clsx("size-4", column.tone)}
                />
                <h3 className="text-base leading-[1.5] font-semibold text-foreground">
                  {column.title}
                </h3>
              </div>
              <ol className="divide-y divide-border">
                {column.items.map((item, index) => (
                  <li key={item} className="flex gap-3 px-4 py-3">
                    <span className="text-[13px] leading-5 tabular-nums text-muted-foreground">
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

/* ---------------------------------------------------------------------------
 * 13 Token reference
 * ------------------------------------------------------------------------- */

function TokenReference() {
  return (
    <Section
      id="tokens"
      number="13"
      title="Token reference"
      description="The exact custom properties behind every swatch and ratio above. Dark is the default; add the light class to the html element to remap every value."
    >
      <div>
        <Subhead note="generated from the token values above">
          CSS custom properties
        </Subhead>
        <div className="overflow-x-auto rounded-xl border border-border bg-card p-4">
          <pre className="font-mono text-[13px] leading-5 text-foreground">
            <code>{TOKEN_CSS}</code>
          </pre>
        </div>
        <p className="mt-3 max-w-[78ch] text-[13px] leading-5 text-muted-foreground">
          Copy the block into <Code>globals.css</Code>, or read it as the
          contract: every primitive consumes these variables, and{" "}
          <Code>{'<html class="light">'}</Code> is the only switch between
          readings.
        </p>
      </div>
    </Section>
  );
}
